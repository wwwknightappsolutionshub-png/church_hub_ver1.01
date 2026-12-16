/**
 * Phase 2 — Org hierarchy API smoke + tenant guard.
 * Run: npx playwright test e2e/phase2-org-hierarchy-api.spec.ts
 */
import { test, expect } from '@playwright/test';
import { API_URL, assertLogin } from './helpers/auth';

test.describe('Phase 2 org hierarchy API', () => {
  let headers: Record<string, string>;

  test.beforeAll(async ({ request }) => {
    headers = await assertLogin(request);
  });

  test('GET org-hierarchy returns ladder shape', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/org-hierarchy`, { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('enabled');
    expect(body).toHaveProperty('ladder');
    expect(Array.isArray(body.ladder?.levels)).toBeTruthy();
    expect(body).toHaveProperty('units');
  });

  test('PATCH org unit with random id returns 404 not 500', async ({ request }) => {
    const res = await request.patch(
      `${API_URL}/ministry-cells/org-hierarchy/units/00000000-0000-4000-8000-000000000001`,
      {
        headers,
        data: { name: 'Should not apply' },
      },
    );
    expect([400, 403, 404]).toContain(res.status());
  });
});