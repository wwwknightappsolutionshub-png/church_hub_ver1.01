import {
  BadRequestException,
  ConflictException,
  ForbiddenException,
  NotFoundException,
} from '@nestjs/common';
import { ChurchChopAttendanceService } from './church-chop-attendance.service';

describe('ChurchChopAttendanceService security', () => {
  const churchId = '11111111-1111-4111-8111-111111111111';
  const memberId = 'aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa';
  const pastorId = 'bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb';
  const recordId = 'cccccccc-cccc-4ccc-8ccc-cccccccccccc';

  const prisma = {
    church: { findUnique: jest.fn().mockResolvedValue({ timezone: 'UTC' }) },
    churchChopAttendance: {
      findFirst: jest.fn(),
      findMany: jest.fn().mockResolvedValue([]),
      create: jest.fn(),
      updateMany: jest.fn(),
    },
    user: { findFirst: jest.fn() },
    member: { findFirst: jest.fn() },
    workforceReportingAssignment: { count: jest.fn() },
    serviceUnitLeader: { count: jest.fn() },
  };
  const securityAudit = { append: jest.fn() };
  const authzDenial = { recordDenial: jest.fn() };

  const service = new ChurchChopAttendanceService(
    prisma as never,
    securityAudit as never,
    authzDenial as never,
  );

  beforeEach(() => {
    jest.clearAllMocks();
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

  it('cross-tenant lookup uses churchId in where (IDOR contract)', async () => {
    prisma.churchChopAttendance.findFirst.mockResolvedValue(null);
    await expect(service.update(churchId, pastorId, recordId, { maleCount: 1 })).rejects.toBeInstanceOf(
      NotFoundException,
    );
    expect(prisma.churchChopAttendance.findFirst).toHaveBeenCalledWith({
      where: { id: recordId, churchId },
    });
  });

  it('member cannot patch CHOP attendance', async () => {
    prisma.churchChopAttendance.findFirst.mockResolvedValue({
      id: recordId,
      churchId,
      meetingDate: new Date('2026-03-08T12:00:00.000Z'),
      maleCount: 1,
      femaleCount: 1,
      childrenCount: 0,
      testifiersCount: 0,
      firstTimersCount: 0,
    });
    await expect(service.update(churchId, memberId, recordId, { maleCount: 2 })).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(authzDenial.recordDenial).toHaveBeenCalled();
  });

  it('maps unique violation to conflict on create', async () => {
    const { Prisma } = await import('@prisma/client');
    prisma.churchChopAttendance.create.mockRejectedValue(
      new Prisma.PrismaClientKnownRequestError('dup', { code: 'P2002', clientVersion: '0' }),
    );
    await expect(
      service.create(churchId, memberId, {
        meetingDate: new Date().toISOString().slice(0, 10),
        maleCount: 1,
        femaleCount: 1,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
      }),
    ).rejects.toBeInstanceOf(ConflictException);
  });

  it('hides existingId from members on defaults', async () => {
    prisma.churchChopAttendance.findFirst.mockResolvedValue({ id: recordId });
    prisma.user.findFirst.mockImplementation(({ where }: { where: { id: string } }) => {
      if (where.id === memberId) {
        return Promise.resolve({ id: memberId, roles: [{ role: { name: 'MEMBER' } }] });
      }
      return Promise.resolve(null);
    });
    const result = await service.getSubmitDefaults(churchId, memberId, '2026-03-08');
    expect(result.alreadyRecorded).toBe(true);
    expect(result.existingId).toBeNull();
  });

  it('rejects all-zero headcounts on create', async () => {
    await expect(
      service.create(churchId, memberId, {
        meetingDate: '2030-01-15',
        maleCount: 0,
        femaleCount: 0,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects far-future dates for members', async () => {
    await expect(
      service.create(churchId, memberId, {
        meetingDate: '2099-01-01',
        maleCount: 10,
        femaleCount: 5,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('rejects far-future dates for staff backfill', async () => {
    await expect(
      service.create(churchId, pastorId, {
        meetingDate: '2099-01-01',
        maleCount: 10,
        femaleCount: 5,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
      }),
    ).rejects.toBeInstanceOf(BadRequestException);
  });

  it('logs AUTHZ_DENIED pathway when analytics access denied', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: memberId,
      roles: [{ role: { name: 'MEMBER' } }],
    });
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(
      service.assertCanViewAnalytics(memberId, churchId, { route: 'test' }),
    ).rejects.toBeInstanceOf(ForbiddenException);
    expect(authzDenial.recordDenial).toHaveBeenCalledWith(
      expect.objectContaining({ gate: 'chop_attendance', churchId }),
    );
  });

  it('update uses updateMany scoped by churchId', async () => {
    prisma.churchChopAttendance.findFirst
      .mockResolvedValueOnce({
        id: recordId,
        churchId,
        meetingDate: new Date('2026-03-08T12:00:00.000Z'),
        maleCount: 1,
        femaleCount: 1,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
      })
      .mockResolvedValueOnce({
        id: recordId,
        meetingDate: new Date('2026-03-08T12:00:00.000Z'),
        maleCount: 2,
        femaleCount: 1,
        childrenCount: 0,
        testifiersCount: 0,
        firstTimersCount: 0,
        createdAt: new Date(),
        updatedAt: new Date(),
        recordedBy: { id: pastorId, firstName: 'P', lastName: 'A' },
      });
    prisma.churchChopAttendance.updateMany.mockResolvedValue({ count: 1 });
    await service.update(churchId, pastorId, recordId, { maleCount: 2 });
    expect(prisma.churchChopAttendance.updateMany).toHaveBeenCalledWith({
      where: { id: recordId, churchId },
      data: expect.objectContaining({ maleCount: 2 }),
    });
  });
});