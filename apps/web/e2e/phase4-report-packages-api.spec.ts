/**
 * Phase 4 — Report packages API smoke.
 * Run: npx playwright test e2e/phase4-report-packages-api.spec.ts
 */
import { test, expect } from '@playwright/test';
import { API_URL, assertLogin } from './helpers/auth';

test.describe('Phase 4 report packages API', () => {
  let headers: Record<string, string>;

  test.beforeAll(async ({ request }) => {
    headers = await assertLogin(request);
  });

  test('GET context exposes report package flags', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/context`, { headers });
    expect(res.status()).toBe(200);
    const body = await res.json();
    expect(body).toHaveProperty('canViewReportPackages');
    expect(body).toHaveProperty('canComposeReportPackages');
  });

  test('GET report-packages returns list shape', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/report-packages`, { headers });
    expect([200, 400, 403]).toContain(res.status());
    if (res.status() === 200) {
      const body = await res.json();
      expect(body).toHaveProperty('orgHierarchyEnabled');
      expect(Array.isArray(body.packages)).toBeTruthy();
    }
  });

  test('unauthenticated report-packages is rejected', async ({ request }) => {
    const res = await request.get(`${API_URL}/ministry-cells/report-packages`);
    expect(res.status()).toBe(401);
  });

  test('POST return validates body', async ({ request }) => {
    const packageId = '11111111-1111-4111-8111-111111111111';
    const res = await request.post(`${API_URL}/ministry-cells/report-packages/${packageId}/return`, {
      headers,
      data: { reason: 'x' },
    });
    expect([400, 403, 404]).toContain(res.status());
  });

  test('POST email-digest requires auth and valid package', async ({ request }) => {
    const packageId = '11111111-1111-4111-8111-111111111111';
    const anon = await request.post(
      `${API_URL}/ministry-cells/report-packages/${packageId}/email-digest`,
      { data: {} },
    );
    expect(anon.status()).toBe(401);
    const res = await request.post(
      `${API_URL}/ministry-cells/report-packages/${packageId}/email-digest`,
      { headers, data: {} },
    );
    expect([400, 403, 404]).toContain(res.status());
  });
});