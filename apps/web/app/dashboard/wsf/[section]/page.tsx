'use client';

import { redirect } from 'next/navigation';

const MAP: Record<string, string> = {
  dashboard: '/dashboard/cell-minister',
  connect: '/dashboard/cell-minister/connect',
  calendar: '/dashboard/wsf/calendar',
  invite: '/dashboard/cell-minister/invite',
};

export default function WsfLegacySectionRedirect({ params }: { params: { section: string } }) {
  redirect(MAP[params.section] ?? '/dashboard/cell-minister');
}