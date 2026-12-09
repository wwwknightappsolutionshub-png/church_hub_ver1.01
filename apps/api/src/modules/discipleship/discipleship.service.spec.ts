import { NotFoundException } from '@nestjs/common';
import { DiscipleshipService } from './discipleship.service';

describe('DiscipleshipService tenant scope', () => {
  const prisma = {
    user: { findFirst: jest.fn(), findMany: jest.fn() },
    discipleshipClass: { findFirst: jest.fn(), count: jest.fn() },
    discipleshipEnrollment: { findFirst: jest.fn(), updateMany: jest.fn(), count: jest.fn() },
    discipleshipTeacher: { findFirst: jest.fn() },
    serviceUnit: { findMany: jest.fn() },
    member: { findMany: jest.fn(), findFirst: jest.fn() },
    userRole: { findMany: jest.fn() },
  };
  const moduleAccess = {
    resolveOversightUnitIds: jest.fn().mockResolvedValue({ workforceLeaderUnitIds: [], otherServiceUnitIds: [] }),
    resolveEstablishmentLeaderUnitIds: jest.fn().mockResolvedValue([]),
  };
  const audit = { append: jest.fn() };
  const authzDenial = { recordDenial: jest.fn() };
  const service = new DiscipleshipService(prisma as never, moduleAccess as never, audit as never, authzDenial as never);

  beforeEach(() => {
    jest.clearAllMocks();
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-a',
      churchId: 'church-a',
      roles: [{ role: { name: 'DISCIPLESHIP_LEADER' } }],
      member: { id: 'member-a' },
    });
    prisma.discipleshipClass.findFirst.mockResolvedValue({ id: 'class-a', churchId: 'church-a', code: 'BAPTISM', status: 'OPEN' });
    prisma.discipleshipEnrollment.findFirst.mockResolvedValue(null);
  });

  it('rejects advancing an enrollment that belongs to another church', async () => {
    await expect(service.advanceStudent('church-a', 'user-a', 'BAPTISM', 'enroll-b')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.discipleshipEnrollment.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: 'church-a' }),
      }),
    );
  });

  it('rejects enrolling a congregant from another church', async () => {
    prisma.member.findFirst.mockResolvedValue(null);
    await expect(service.enroll('church-a', 'user-a', 'BAPTISM', 'member-b')).rejects.toBeInstanceOf(NotFoundException);
    expect(prisma.member.findFirst).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: 'church-a', id: 'member-b' }),
      }),
    );
  });

  it('hides student rolls from workforce viewers who are not class teachers', async () => {
    prisma.user.findFirst.mockResolvedValue({
      id: 'user-a',
      churchId: 'church-a',
      isActive: true,
      roles: [{ role: { name: 'MEMBER' } }],
      member: { id: 'member-a' },
    });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: ['unit-1'], otherServiceUnitIds: [] });
    prisma.discipleshipTeacher.findFirst.mockResolvedValue(null);
    prisma.discipleshipClass.findFirst.mockResolvedValue({
      id: 'class-a',
      churchId: 'church-a',
      code: 'BAPTISM',
      status: 'OPEN',
      enrollments: [{ id: 'en-1', memberId: 'mem-1', status: 'OPEN' }],
      teachers: [],
      lessons: [],
    });
    prisma.member.findMany.mockResolvedValue([{ id: 'mem-1', firstName: 'Jane', lastName: 'Doe' }]);
    prisma.discipleshipClass.count.mockResolvedValue(1);
    const result = await service.getClass('church-a', 'user-a', 'BAPTISM');
    expect(result.roll).toEqual([]);
    expect(result.registered).toEqual([]);
  });
});