'use client';

import { notFound } from 'next/navigation';
import { WsfSection } from '@/components/oversight/OversightSection';
import { WSF_PAGE_COPY, type WsfSection as Section } from '@/lib/oversight-nav';

export default function WsfMenuPage({ params }: { params: { section: string } }) {
  if (params.section === 'dashboard' || !(params.section in WSF_PAGE_COPY)) notFound();
  return <WsfSection section={params.section as Section} />;
}
