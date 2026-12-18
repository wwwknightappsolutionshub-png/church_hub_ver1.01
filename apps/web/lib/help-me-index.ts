import { MODULE_TOUR_IDS, type ModuleTourId } from '@church-hub/shared-types';
import { MODULE_TOUR_STEPS } from '@/lib/module-tour-steps';

export type HelpMeResult = {
  id: string;
  title: string;
  description: string;
  href: string;
  tourId?: ModuleTourId;
  keywords: string;
};

const TOUR_ROUTES: Record<ModuleTourId, string> = {
  establishment: '/dashboard/establishment',
  outreach: '/dashboard/outreach',
  ministryCells: '/dashboard/ministry-cells',
  analytics: '/dashboard/analytics',
  serviceUnitReporting: '/dashboard/service-unit-reporting',
  membership: '/dashboard/membership/members',
  settings: '/dashboard/settings',
};

const EXTRA_GUIDES: HelpMeResult[] = [
  {
    id: 'lounge',
    title: 'Member lounge',
    description: 'Your home for devotionals, events, and member tools.',
    href: '/dashboard/lounge',
    keywords: 'home member lounge dashboard',
  },
];

function buildIndex(): HelpMeResult[] {
  const fromTours: HelpMeResult[] = [];
  for (const tourId of MODULE_TOUR_IDS) {
    const href = TOUR_ROUTES[tourId];
    const steps = MODULE_TOUR_STEPS[tourId];
    for (const step of steps) {
      fromTours.push({
        id: `${tourId}-${step.title}`,
        title: step.title,
        description: step.description,
        href,
        tourId,
        keywords: `${tourId} ${step.title} ${step.description}`.toLowerCase(),
      });
    }
  }
  return [...fromTours, ...EXTRA_GUIDES];
}

const INDEX = buildIndex();

export function searchHelpMe(query: string, limit = 8): HelpMeResult[] {
  const q = query.trim().toLowerCase();
  if (!q) return INDEX.slice(0, limit);
  const tokens = q.split(/\s+/).filter(Boolean);
  const scored = INDEX.map((item) => {
    const hay = `${item.title} ${item.description} ${item.keywords}`.toLowerCase();
    let score = 0;
    for (const t of tokens) {
      if (item.title.toLowerCase().includes(t)) score += 4;
      if (hay.includes(t)) score += 2;
    }
    return { item, score };
  })
    .filter((x) => x.score > 0)
    .sort((a, b) => b.score - a.score);
  return scored.slice(0, limit).map((x) => x.item);
}