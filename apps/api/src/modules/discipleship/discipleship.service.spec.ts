import { NotFoundException } from '@nestjs/common';
import { DiscipleshipService } from './discipleship.service';

describe('DiscipleshipService tenant scope', () => {
  const prisma = {
    user: { findFirst: jest.fn() },
    discipleshipClass: { findFirst: jest.fn() },
    discipleshipEnrollment: { findFirst: jest.fn() },
    discipleshipTeacher: { findFirst: jest.fn() },
    serviceUnit: { findMany: jest.fn() },
    member: { findMany: jest.fn() },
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
});