import {
  DELEGABLE_DASHBOARD_MODULES,
  defaultTenantModules,
  parseTenantModulesFromSettings,
} from '@church-hub/shared-types';
import { moduleKeyForApiPath, resolveModuleKeyForApiPath } from './module-grant.catalog';

describe('moduleKeyForApiPath', () => {
  it('maps the longest real prefix', () => {
    expect(moduleKeyForApiPath('/api/v1/membership/chop-attendance/pool')).toBe(
      '/dashboard/chop-attendance',
    );
    expect(moduleKeyForApiPath('/api/v1/membership/members')).toBe('/dashboard/membership');
  });

  it('ignores traversal and encoded dots so a prefix cannot cover another route', () => {
    expect(moduleKeyForApiPath('/api/v1/youth/../platform/churches')).toBeNull();
    expect(moduleKeyForApiPath('/api/v1/youth/%2e%2e/platform/churches')).toBeNull();
    expect(moduleKeyForApiPath('/api/v1/platform/churches')).toBeNull();
  });

  it('gates admin landing and mentors without catching the public landing page', () => {
    expect(moduleKeyForApiPath('/api/v1/church-landing/admin/pages')).toBe(
      '/dashboard/church-landing',
    );
    expect(moduleKeyForApiPath('/api/v1/church-landing/winners-chapel')).toBeNull();
    expect(moduleKeyForApiPath('/api/v1/business/mentors')).toBe('/dashboard/mentors');
    expect(moduleKeyForApiPath('/api/v1/business/jobs')).toBe('/dashboard/business');
    expect(moduleKeyForApiPath('/api/v1/automation/email-templates')).toBe(
      '/dashboard/automation',
    );
  });

  it('keeps prayer and testimony on separate switches', () => {
    expect(moduleKeyForApiPath('/api/v1/community-hub/prayer')).toBe('/dashboard/prayer-hub');
    expect(moduleKeyForApiPath('/api/v1/community-hub/pastor/prayer')).toBe('/dashboard/prayer-hub');
    expect(moduleKeyForApiPath('/api/v1/community-hub/praise')).toBe('/dashboard/testimony-hub');
    expect(moduleKeyForApiPath('/api/v1/community-hub/pastor/praise')).toBe(
      '/dashboard/testimony-hub',
    );
    expect(moduleKeyForApiPath('/api/v1/church-landing/winners-chapel')).toBeNull();
  });

  it('binds child screens to their own API prefix', () => {
    expect(moduleKeyForApiPath('/api/v1/membership/members')).toBe('/dashboard/membership');
    expect(moduleKeyForApiPath('/api/v1/membership/analytics')).toBe('/dashboard/analytics');
    expect(moduleKeyForApiPath('/api/v1/membership/analytics/export')).toBe('/dashboard/analytics');
    expect(moduleKeyForApiPath('/api/v1/membership/chop-attendance/pool')).toBe(
      '/dashboard/chop-attendance',
    );
    expect(moduleKeyForApiPath('/api/v1/communications/church-reports')).toBe(
      '/dashboard/church-reports',
    );
    expect(moduleKeyForApiPath('/api/v1/communications/church-reports/reply')).toBe(
      '/dashboard/church-reports',
    );
    expect(moduleKeyForApiPath('/api/v1/communications/announcements')).toBe(
      '/dashboard/communications',
    );
    expect(moduleKeyForApiPath('/api/v1/ministry-cells/ministers')).toBe('/dashboard/cell-minister');
    expect(moduleKeyForApiPath('/api/v1/ministry-cells/cell-minister-candidates')).toBe(
      '/dashboard/ministry-cells',
    );
    expect(moduleKeyForApiPath('/api/v1/service-units/unit-1/dept-tools')).toBe(
      '/dashboard/departments',
    );
    expect(moduleKeyForApiPath('/api/v1/service-units/unit-1')).toBe('/dashboard/service-units');
  });

  it('keeps suggestions on for a church until the flag is turned off', () => {
    expect(
      DELEGABLE_DASHBOARD_MODULES.find((row) => row.key === '/dashboard/suggestions')?.tenantModuleId,
    ).toBe('suggestions');
    expect(defaultTenantModules().suggestions).toBe(true);
    expect(parseTenantModulesFromSettings({}).suggestions).toBe(true);
    expect(
      parseTenantModulesFromSettings({ tenantModules: { suggestions: false } }).suggestions,
    ).toBe(false);
  });

  it('treats CHOP Attendance and Discipleship as their own church modules', () => {
    expect(
      DELEGABLE_DASHBOARD_MODULES.find((row) => row.key === '/dashboard/chop-attendance')?.tenantModuleId,
    ).toBe('chopAttendance');
    expect(
      DELEGABLE_DASHBOARD_MODULES.find((row) => row.key === '/dashboard/discipleship')?.tenantModuleId,
    ).toBe('discipleship');
    const inherited = parseTenantModulesFromSettings({
      tenantModules: { membership: false, followUp: false },
    });
    expect(inherited.chopAttendance).toBe(false);
    expect(inherited.discipleship).toBe(false);
    const explicit = parseTenantModulesFromSettings({
      tenantModules: { membership: false, followUp: false, chopAttendance: true, discipleship: true },
    });
    expect(explicit.chopAttendance).toBe(true);
    expect(explicit.discipleship).toBe(true);
  });

  it('follows the community-hub post type on shared routes', async () => {
    await expect(
      resolveModuleKeyForApiPath('/api/v1/community-hub/posts/post-9/comments', async () => 'PRAISE'),
    ).resolves.toBe('/dashboard/testimony-hub');
    await expect(
      resolveModuleKeyForApiPath('/api/v1/community-hub/post-9/approve', async () => 'PRAYER'),
    ).resolves.toBe('/dashboard/prayer-hub');
    await expect(
      resolveModuleKeyForApiPath('/api/v1/community-hub/missing', async () => null),
    ).resolves.toBeNull();
    await expect(
      resolveModuleKeyForApiPath('/api/v1/community-hub/posts/post-9', async () => 'OTHER'),
    ).resolves.toBe('deny');
  });
});
