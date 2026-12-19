/**
 * Phase 3 — Org rollups + scoped leads API smoke.
 * Run: npx playwright test e2e/phase3-org-rollups-api.spec.ts
 */
import { test, expect } from '@playwright/test';
import { API_URL, assertLogin } from './helpers/auth';

test.describe('Phase 3 org rollups API', () => {
  let headers: Record<string, string>;

  test.beforeAll(async ({ request }) => {
    headers = await assertLogin(request);
  });

  test('GET context exposes canViewLeads and canViewOrgRollups flags', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/context`, { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('canViewLeads');
    expect(body).toHaveProperty('canViewOrgRollups');
  });

  test('GET org-rollups returns rollups shape', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/org-rollups`, { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('orgHierarchyEnabled');
    expect(body).toHaveProperty('from');
    expect(body).toHaveProperty('to');
    expect(Array.isArray(body.units)).toBeTruthy();
  });

  test('GET cell-membership-leads remains authenticated', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/cell-membership-leads`, { headers });
    expect([200, 403]).toContain(res.status());
    if (res.status() === 200) {
      const body = await res.json();
      expect(Array.isArray(body.items)).toBeTruthy();
    }
  });
});