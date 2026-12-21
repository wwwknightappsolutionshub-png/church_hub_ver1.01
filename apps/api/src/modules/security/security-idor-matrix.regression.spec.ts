import { existsSync } from 'fs';
import { resolve } from 'path';

/**
 * CI guardrail: cross-tenant IDOR contract specs must stay present for high-risk modules.
 * Add a row when shipping a new tenant-data surface.
 */
const IDOR_CONTRACT_SPECS = [
  'membership/membership-delete.security.spec.ts',
  'membership/membership-member-lookup.security.spec.ts',
  'membership/membership-stats-idor.security.spec.ts',
  'business/business-idor.security.spec.ts',
  'ministry-cells/ministry-cells-idor.security.spec.ts',
  'ministry-cells/ministry-cells-map.security.spec.ts',
  'ministry-cells/ministry-cells-org-ministers.idor.spec.ts',
  'ministry-cells/ministry-cells-mutations.security.spec.ts',
  'ministry-cells/cell-minister-role.util.security.spec.ts',
  'backups/backups-idor.security.spec.ts',
  'youth/gamification/gamification-tenant.security.spec.ts',
  'outreach/outreach-intelligence-tenant.security.spec.ts',
  'outreach/outreach-public-contact.security.spec.ts',
  '../common/interceptors/tenant-context.interceptor.security.spec.ts',
  '../common/html/sanitize-html.spec.ts',
];

const modulesRoot = resolve(__dirname, '..');

describe('Security IDOR matrix (contract files)', () => {
  it.each(IDOR_CONTRACT_SPECS)('includes %s', (rel) => {
    expect(existsSync(resolve(modulesRoot, rel))).toBe(true);
  });
});