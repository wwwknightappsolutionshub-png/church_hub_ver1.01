'use client';

import { notFound } from 'next/navigation';
import { WorkforceSection } from '@/components/oversight/OversightSection';
import { WORKFORCE_PAGE_COPY, type WorkforceSection as Section } from '@/lib/oversight-nav';

export default function WorkforceMenuPage({ params }: { params: { section: string } }) {
  if (!(params.section in WORKFORCE_PAGE_COPY)) notFound();
  return <WorkforceSection section={params.section as Section} />;
}
