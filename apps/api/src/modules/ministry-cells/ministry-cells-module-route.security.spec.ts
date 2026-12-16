import { resolveModuleKeyForApiPath } from '../access/module-grant.catalog';

describe('Ministry Cells API module gate', () => {
  it('maps report package routes to ministry-cells dashboard module', async () => {
    const routes = [
      '/api/v1/ministry-cells/report-packages',
      '/api/v1/ministry-cells/report-packages/11111111-1111-4111-8111-111111111111/return',
      '/api/v1/ministry-cells/report-packages/zone-weekly/compose',
    ];
    for (const path of routes) {
      const key = await resolveModuleKeyForApiPath(path);
      expect(key).toBe('/dashboard/ministry-cells');
    }
  });
});