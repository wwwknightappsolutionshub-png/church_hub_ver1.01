import { test, expect } from '@playwright/test';
import { seedAuth, skipBrowser } from './helpers/auth';
import path from 'path';
import fs from 'fs';

/** Sample of module + non-hero routes — top nav must be global shell chrome. */
const ROUTES: Array<{ path: string; label: string; heading?: RegExp }> = [
  { path: '/dashboard/establishment', label: 'establishment', heading: /^Establishment$/i },
  { path: '/dashboard/membership', label: 'membership' },
  { path: '/dashboard/communications', label: 'communications' },
  { path: '/dashboard/youth', label: 'youth' },
  { path: '/dashboard/service-units', label: 'service-units' },
  { path: '/dashboard/settings', label: 'settings' },
  { path: '/dashboard', label: 'home' },
];

test.describe('Top nav bar (all dashboard modules)', () => {
  test.skip(skipBrowser, 'Set SKIP_PLAYWRIGHT=true to skip');

  test('grey top nav is present and separated on every sampled route @ preview', async ({
    page,
    request,
  }) => {
    test.skip(!process.env.E2E_PREVIEW_TOP_NAV, 'Set E2E_PREVIEW_TOP_NAV=1 to run');
    test.setTimeout(120_000);

    await page.setViewportSize({ width: 1440, height: 900 });
    await seedAuth(page, request);

    const outDir = path.join(__dirname, '..', '.playwright-preview');
    fs.mkdirSync(outDir, { recursive: true });

    for (const route of ROUTES) {
      await page.goto(route.path, { waitUntil: 'domcontentloaded', timeout: 45_000 });
      await page.waitForTimeout(500);

      const topNav = page.locator('header.app-top-nav');
      await expect(topNav, `missing top nav on ${route.path}`).toBeVisible({ timeout: 25_000 });

      const navMeta = await topNav.evaluate((el) => {
        const cs = getComputedStyle(el);
        const rect = el.getBoundingClientRect();
        return {
          bg: cs.backgroundColor,
          position: cs.position,
          top: rect.top,
          height: rect.height,
        };
      });
      expect(navMeta.bg, `wrong top-nav bg on ${route.path}`).toBe('rgb(218, 219, 222)');
      expect(navMeta.position, `top nav must stay in flow on ${route.path}`).toBe('sticky');
      expect(navMeta.top, `top nav must stick at viewport top on ${route.path}`).toBeLessThanOrEqual(1);
      expect(navMeta.height, `top nav collapsed on ${route.path}`).toBeGreaterThan(40);

      const hero = page.locator('[data-module-hero]');
      if ((await hero.count()) > 0) {
        const separated = await page.evaluate(() => {
          const nav = document.querySelector('header.app-top-nav');
          const heroEl = document.querySelector('[data-module-hero]');
          if (!nav || !heroEl) return true;
          const n = nav.getBoundingClientRect();
          const h = heroEl.getBoundingClientRect();
          return h.top >= n.bottom - 2;
        });
        expect(separated, `hero overlaps top nav on ${route.path}`).toBe(true);
      }

      if (route.heading) {
        await expect(page.getByRole('heading', { name: route.heading })).toBeVisible({
          timeout: 25_000,
        });
      }

      await topNav.screenshot({
        path: path.join(outDir, `top-nav-${route.label}.png`),
      });
    }
  });
});
