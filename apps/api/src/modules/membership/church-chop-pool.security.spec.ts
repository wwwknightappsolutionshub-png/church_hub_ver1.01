import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ChurchChopPoolSubmissionStatus } from '@prisma/client';
import { todayDateOnlyInTimeZone } from '../../common/church-chop-date';
import { ChurchChopPoolService } from './church-chop-pool.service';

describe('ChurchChopPoolService security', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const memberId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const pastorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const submissionId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  const prisma = {
    church: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    user: { findFirst: jest.fn() },
    churchChopAttendancePoolSubmission: {
      count: jest.fn().mockResolvedValue(0),
      findFirst: jest.fn(),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    churchChopAttendance: {
      findFirst: jest.fn(),
      create: jest.fn(),
      update: jest.fn(),
      updateMany: jest.fn(),
    },
    notification: { create: jest.fn() },
  };
  const securityAudit = { append: jest.fn() };
  const authzDenial = { recordDenial: jest.fn() };
  const chopSubmitAccess = {
    assertCanUseChopModule: jest.fn().mockResolvedValue(undefined),
    isChurchStaff: jest.fn().mockImplementation(async (uid: string) => uid === pastorId),
  };
  const email = { send: jest.fn() };

  const service = new ChurchChopPoolService(
    prisma as never,
    securityAudit as never,
    authzDenial as never,
    chopSubmitAccess as never,
    email as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.church.findUnique.mockResolvedValue({ timezone: 'UTC' });
    prisma.user.findFirst.mockImplementation(({ where }: { where: { id: string } }) => {
      if (where.id === memberId) {
        return Promise.resolve({
          id: memberId,
          roles: [{ role: { name: 'MEMBER' } }],
        });
      }
      if (where.id === pastorId) {
        return Promise.resolve({
          id: pastorId,
          roles: [{ role: { name: 'PASTOR' } }],
        });
      }
      return Promise.resolve(null);
    });
  });

  it('decline uses churchId scope (IDOR contract)', async () => {
    prisma.churchChopAttendancePoolSubmission.findFirst.mockResolvedValue(null);
    await expect(
      service.decline(churchId, pastorId, submissionId, {}, undefined),
    ).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.churchChopAttendancePoolSubmission.findFirst).toHaveBeenCalledWith({
      where: { id: submissionId, churchId },
    });
  });

  it('member cannot list pool inbox', async () => {
    await expect(service.list(churchId, memberId, {}, undefined)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
  });

  it('accept rejects non-pending submissions (no replay overwrite)', async () => {
    const inWindowMeetingDate = new Date(`${todayDateOnlyInTimeZone('UTC')}T12:00:00.000Z`);
    prisma.churchChopAttendancePoolSubmission.findFirst.mockResolvedValue({
      id: submissionId,
      churchId,
      status: ChurchChopPoolSubmissionStatus.ACCEPTED,
      meetingDate: inWindowMeetingDate,
      maleCount: 1,
      femaleCount: 1,
      childrenCount: 0,
      testifiersCount: 0,
      firstTimersCount: 0,
    });
    prisma.churchChopAttendancePoolSubmission.updateMany.mockResolvedValue({ count: 0 });
    await expect(
      service.accept(churchId, pastorId, submissionId, {}, undefined),
    ).rejects.toBeInstanceOf(ConflictException);
    expect(prisma.churchChopAttendance.updateMany).not.toHaveBeenCalled();
  });

  it('blocks church staff from submitting to the pool', async () => {
    await expect(
      service.submit(
        churchId,
        pastorId,
        {
          meetingDate: '2030-01-10',
          maleCount: 1,
          femaleCount: 1,
          childrenCount: 0,
          testifiersCount: 0,
          firstTimersCount: 0,
          deviceKey: 'device-key-1234567890',
        },
        undefined,
      ),
    ).rejects.toBeInstanceOf(ForbiddenException);
  });
});