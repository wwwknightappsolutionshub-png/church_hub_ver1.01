import { ForbiddenException } from '@nestjs/common';
import { ServiceUnitsController } from './service-units.controller';

describe('Service unit switcher scope', () => {
  const serviceUnits = { listSwitcherUnits: jest.fn().mockResolvedValue([{ id: 'unit-a', name: 'Music' }]) };
  const moduleAccess = {
    resolveContext: jest.fn(),
    canUseDashboardUnitSwitcher: jest.fn(),
    resolveDashboardSwitcherUnitIds: jest.fn(),
  };
  const controller = new ServiceUnitsController(
    serviceUnits as never,
    {} as never,
    moduleAccess as never,
  );

  it('denies switcher when dashboard switcher access is missing', async () => {
    moduleAccess.resolveContext.mockResolvedValue({ userId: 'u1', churchId: 'c1' });
    moduleAccess.canUseDashboardUnitSwitcher.mockResolvedValue(false);
    await expect(controller.listSwitcher('c1', { userId: 'u1' } as never)).rejects.toBeInstanceOf(
      ForbiddenException,
    );
    expect(serviceUnits.listSwitcherUnits).not.toHaveBeenCalled();
  });

  it('passes volunteer-scoped unit ids to the service layer', async () => {
    const ctx = { userId: 'u1', churchId: 'c1' };
    moduleAccess.resolveContext.mockResolvedValue(ctx);
    moduleAccess.canUseDashboardUnitSwitcher.mockResolvedValue(true);
    moduleAccess.resolveDashboardSwitcherUnitIds.mockResolvedValue(['unit-a']);
    await controller.listSwitcher('c1', { userId: 'u1' } as never);
    expect(serviceUnits.listSwitcherUnits).toHaveBeenCalledWith('c1', { allowedUnitIds: ['unit-a'] });
  });
});