import { describe, expect, it } from 'vitest';
import { ESTABLISHMENT_ACCESS_NONE } from '@/lib/establishment-access';
import { hasOutreachManagerMobileView } from './outreach-mobile-access';

describe('hasOutreachManagerMobileView', () => {
  it('grants pastors and admins', () => {
    expect(hasOutreachManagerMobileView({ userRoles: ['PASTOR'] })).toBe(true);
    expect(hasOutreachManagerMobileView({ userRoles: ['ADMIN'] })).toBe(true);
  });

  it('grants evangelists and establishment workers', () => {
    expect(hasOutreachManagerMobileView({ memberRoles: ['EVANGELIST'] })).toBe(true);
    expect(
      hasOutreachManagerMobileView({
        establishmentAccess: { ...ESTABLISHMENT_ACCESS_NONE, mode: 'worker', canMutate: true },
      }),
    ).toBe(true);
  });

  it('denies generic members', () => {
    expect(
      hasOutreachManagerMobileView({
        userRoles: ['MEMBER'],
        memberRoles: ['ADULT'],
        establishmentAccess: ESTABLISHMENT_ACCESS_NONE,
      }),
    ).toBe(false);
  });
});