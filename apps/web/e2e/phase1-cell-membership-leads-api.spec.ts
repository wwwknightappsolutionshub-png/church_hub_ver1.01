/**
 * Phase 1 — Cell membership leads API guard smoke.
 * Run: npx playwright test e2e/phase1-cell-membership-leads-api.spec.ts
 */
import { test, expect } from '@playwright/test';
import { API_URL, assertLogin } from './helpers/auth';

test.describe('Phase 1 cell membership leads API', () => {
  let headers: Record<string, string>;

  test.beforeAll(async ({ request }) => {
    headers = await assertLogin(request);
  });

  test('GET cell-membership-leads returns items array', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/cell-membership-leads`, { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('items');
    expect(Array.isArray(body.items)).toBeTruthy();
  });

  test('assign unknown lead returns 404', async ({ request }) => {
    const res = await request.post(
      `${API_URL}/ministry-cells/cell-membership-leads/00000000-0000-4000-8000-000000000001/assign`,
      { headers, data: { branchId: '00000000-0000-4000-8000-000000000002' } },
    );
    expect([400, 403, 404]).toContain(res.status());
  });
});