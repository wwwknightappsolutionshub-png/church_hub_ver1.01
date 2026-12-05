import { ForbiddenException } from '@nestjs/common';
import { WorkforceOversightService } from './workforce-oversight.service';

describe('WorkforceOversightService tenant gate', () => {
  const prisma = {
    serviceUnit: { findMany: jest.fn().mockResolvedValue([]) },
    attendanceRecord: { findMany: jest.fn().mockResolvedValue([]) },
  };
  const moduleAccess = {
    resolveContext: jest.fn(),
    resolveOversightUnitIds: jest.fn(),
  };
  const service = new WorkforceOversightService(
    prisma as never,
    moduleAccess as never,
    { listTemplates: jest.fn() } as never,
    { resolveForChurch: jest.fn() } as never,
  );

  it('rejects a member who does not lead Elders Team', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ churchId: 'church-a', memberId: 'member-a' });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: [] });
    await expect(service.assertLeader('user-a', 'church-a')).rejects.toBeInstanceOf(ForbiddenException);
    expect(prisma.attendanceRecord.findMany).not.toHaveBeenCalled();
  });

  it('reads attendance only for the caller church', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ churchId: 'church-a', memberId: 'member-a' });
    moduleAccess.resolveOversightUnitIds.mockResolvedValue({ workforceLeaderUnitIds: ['elders'] });
    await service.assertLeader('user-a', 'church-a');
    await service.attendance('church-a', new Date('2026-08-01T00:00:00.000Z'), new Date('2026-08-09T00:00:00.000Z'));
    expect(prisma.serviceUnit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ where: { churchId: 'church-a', isActive: true } }),
    );
    expect(prisma.attendanceRecord.findMany).toHaveBeenCalledWith(
      expect.objectContaining({
        where: expect.objectContaining({ churchId: 'church-a', scope: 'DEPARTMENT' }),
      }),
    );
  });
});
