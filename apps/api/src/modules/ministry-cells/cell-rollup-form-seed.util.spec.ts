import { ensureRollupCellFormKinds } from './cell-rollup-form-seed.util';

describe('ensureRollupCellFormKinds', () => {
  it('creates only missing rollup kinds when church already has forms', async () => {
    const prisma = {
      cellFormDefinition: {
        count: jest
          .fn()
          .mockResolvedValueOnce(2)
          .mockResolvedValueOnce(0)
          .mockResolvedValueOnce(1),
        create: jest.fn().mockResolvedValue({}),
      },
    };
    await ensureRollupCellFormKinds(prisma as never, 'church-1');
    expect(prisma.cellFormDefinition.create).toHaveBeenCalledTimes(1);
    expect(prisma.cellFormDefinition.create).toHaveBeenCalledWith(
      expect.objectContaining({
        data: expect.objectContaining({ kind: 'MONTHLY_CELL_REPORT', churchId: 'church-1' }),
      }),
    );
  });

  it('no-op when church has zero forms', async () => {
    const prisma = {
      cellFormDefinition: {
        count: jest.fn().mockResolvedValue(0),
        create: jest.fn(),
      },
    };
    await ensureRollupCellFormKinds(prisma as never, 'church-1');
    expect(prisma.cellFormDefinition.create).not.toHaveBeenCalled();
  });
});