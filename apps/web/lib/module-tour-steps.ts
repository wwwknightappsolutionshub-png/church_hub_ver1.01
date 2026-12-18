import type { ModuleTourId } from '@church-hub/shared-types';

export type ModuleTourStepDef = {
  element: string;
  title: string;
  description: string;
};

export const MODULE_TOUR_STEPS: Record<ModuleTourId, ModuleTourStepDef[]> = {
  establishment: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Establishment',
      description:
        'Track every new contact from first touch through baptism, cells, and service units. This is your church’s discipleship pipeline.',
    },
    {
      element: '[data-tour="pipeline-stage-tabs"]',
      title: 'Pipeline stages',
      description:
        'Use these tabs to filter by stage. Counts show how many people are in each step of the journey.',
    },
    {
      element: '[data-tour="establishment-main"]',
      title: 'People in this stage',
      description:
        'Open a contact to log calls, advance stages, or assign workers. Add contacts manually or from Outreach.',
    },
  ],
  outreach: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Outreach',
      description:
        'Capture contacts in the field and keep your team aligned. New captures flow into Establishment automatically.',
    },
    {
      element: '[data-tour="outreach-capture"]',
      title: 'Capture form',
      description:
        'Enter name, phone, and consent. Works offline — submissions sync when connection returns.',
    },
  ],
  ministryCells: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Ministry & cells',
      description:
        'Organise provinces, branches, and weekly cell attendance. Leaders report up; oversight sees the whole picture.',
    },
    {
      element: '[data-tour="ministry-cells-directory"]',
      title: 'Cell directory',
      description: 'Browse branches, open a cell, and manage members and deputies from one place.',
    },
    {
      element: '[data-tour="cells-map-tab"]',
      title: 'Cell map',
      description:
        'See every cell with a UK postcode on a map. Great for coverage planning and province alignment.',
    },
  ],
  analytics: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Analytics',
      description:
        'Membership trends, establishment funnel health, and attendance — use filters to focus on a date range or unit.',
    },
    {
      element: '[data-tour="analytics-kpis"]',
      title: 'Key numbers',
      description: 'Scan headline metrics first, then drill into charts below.',
    },
    {
      element: '[data-tour="analytics-filters"]',
      title: 'Filters & export',
      description: 'Narrow by period or unit. Export CSV or PDF for leadership meetings when you need a snapshot.',
    },
  ],
  serviceUnitReporting: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Service unit reporting',
      description:
        'Sunday attendance, monthly unit reports, growth, and aggregate roll call — scoped to your workforce units.',
    },
  ],
  membership: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Membership',
      description: 'Your congregant directory: families, visitors, celebrations, and import tools.',
    },
    {
      element: '[data-tour="membership-nav"]',
      title: 'Sections',
      description: 'Switch between members, families, import, and analytics without leaving the module.',
    },
    {
      element: '[data-tour="membership-main"]',
      title: 'Records',
      description: 'Search, open a profile, and update status or household links. Sensitive fields respect your church’s privacy rules.',
    },
  ],
  settings: [
    {
      element: '[data-tour="module-hero"]',
      title: 'Settings',
      description: 'Church branding, modules, privacy, pipeline, and security — admin tools for how Church Hub behaves for your tenant.',
    },
    {
      element: '[data-tour="settings-main"]',
      title: 'Your options',
      description:
        'Personal settings (password, notifications) appear here for every user; church-wide controls appear when you have admin access.',
    },
  ],
};