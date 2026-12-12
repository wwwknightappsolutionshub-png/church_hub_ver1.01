import type { ChurchTenantModuleId } from './tenant-modules';

/** Dashboard routes platform owners and church leaders may show or hide per member/unit/role. */
export type DelegableDashboardModule = {
  key: string;
  label: string;
  description?: string;
  /** When set, tenant module must be enabled for the church before grants apply. */
  tenantModuleId?: ChurchTenantModuleId;
};

export const DELEGABLE_DASHBOARD_MODULES: DelegableDashboardModule[] = [
  { key: '/dashboard/lounge', label: 'Lounge', tenantModuleId: 'lounge' },
  { key: '/dashboard/prayer-hub', label: 'Prayer Hub', tenantModuleId: 'prayerHub' },
  { key: '/dashboard/testimony-hub', label: 'Testimony Hub', tenantModuleId: 'testimonyHub' },
  { key: '/dashboard/devotional-hub', label: 'Devotional Hub', tenantModuleId: 'devotionalHub' },
  { key: '/dashboard/wisdom365', label: 'Wisdom365+', tenantModuleId: 'wisdom365Plus' },
  { key: '/dashboard/outreach', label: 'Outreach', tenantModuleId: 'outreach' },
  { key: '/dashboard/youth', label: 'Youth Hub', tenantModuleId: 'youthHub' },
  { key: '/dashboard/business', label: 'Kingdom Konnect', tenantModuleId: 'kingdomKonnect' },
  { key: '/dashboard/spirify', label: 'Spirify', tenantModuleId: 'spirify' },
  { key: '/dashboard/establishment', label: 'Establishment', tenantModuleId: 'followUp' },
  { key: '/dashboard/follow-up', label: 'Follow-up (legacy route)', tenantModuleId: 'followUp' },
  { key: '/dashboard/pastoral-care', label: 'Pastoral care', tenantModuleId: 'followUp' },
  { key: '/dashboard/discipleship', label: 'Discipleship journeys', tenantModuleId: 'followUp' },
  { key: '/dashboard/service-units', label: 'Service Unit Hub', tenantModuleId: 'serviceUnitHub' },
  { key: '/dashboard/departments', label: 'Department modules', tenantModuleId: 'serviceUnitHub' },
  { key: '/dashboard/workforce', label: 'Workforce reporting', tenantModuleId: 'serviceUnitHub' },
  { key: '/dashboard/profile', label: 'My profile', tenantModuleId: 'myProfile' },
  { key: '/dashboard/church-landing', label: 'Church landing editor', tenantModuleId: 'churchLanding' },
  { key: '/dashboard/community-support', label: 'Community job requests', tenantModuleId: 'communitySupport' },
  { key: '/dashboard/mentors', label: 'Mentors', tenantModuleId: 'mentors' },
  { key: '/dashboard/membership', label: 'Membership registry', tenantModuleId: 'membership' },
  { key: '/dashboard/analytics', label: 'Membership analytics', tenantModuleId: 'membership' },
  { key: '/dashboard/automation', label: 'Membership automation', tenantModuleId: 'membership' },
  { key: '/dashboard/chop-attendance', label: 'Morning Prayer (CHOP)', tenantModuleId: 'membership' },
  { key: '/dashboard/bus', label: 'Bus ministry', tenantModuleId: 'busMinistry' },
  { key: '/dashboard/communications', label: 'Communication Hub', tenantModuleId: 'communicationsHub' },
  { key: '/dashboard/pastor-reports', label: 'Pastor reports', tenantModuleId: 'communicationsHub' },
  { key: '/dashboard/admin-reports', label: 'Admin reports', tenantModuleId: 'communicationsHub' },
  { key: '/dashboard/sermon-notes', label: 'Sermon Note', tenantModuleId: 'sermonNote' },
  { key: '/dashboard/ministry-cells', label: 'Ministry / Cells', tenantModuleId: 'ministryCells' },
  { key: '/dashboard/cell-minister', label: 'Cell minister workspace', tenantModuleId: 'ministryCells' },
  { key: '/dashboard/suggestions', label: 'Suggestions', tenantModuleId: 'suggestions' },
];

export const DELEGABLE_MODULE_KEYS = DELEGABLE_DASHBOARD_MODULES.map((m) => m.key) as readonly string[];

export const DELEGABLE_MODULE_LABELS: Record<string, string> = Object.fromEntries(
  DELEGABLE_DASHBOARD_MODULES.map((m) => [m.key, m.label]),
);