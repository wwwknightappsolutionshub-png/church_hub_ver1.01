import { CellReportPackageSlaService } from './cell-report-package-sla.service';

describe('CellReportPackageSlaService', () => {
  it('skips churches without org hierarchy enabled', async () => {
    const prisma = {
      cellOrgUnit: {
        findMany: jest.fn().mockResolvedValue([]),
      },
    };
    const cache = { setIfAbsent: jest.fn() };
    const email = { send: jest.fn() };
    const service = new CellReportPackageSlaService(prisma as never, email as never, cache as never);
    const result = await service.runDueReminders();
    expect(result.reminders).toBe(0);
    expect(prisma.cellOrgUnit.findMany).toHaveBeenCalledWith(
      expect.objectContaining({ distinct: ['churchId'], where: expect.objectContaining({ levelKey: 'ZONE' }) }),
    );
  });
});