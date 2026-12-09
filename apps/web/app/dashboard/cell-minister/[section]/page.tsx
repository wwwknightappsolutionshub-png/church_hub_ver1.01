'use client';

import { notFound } from 'next/navigation';
import { CellMinisterSection } from '@/components/oversight/CellMinisterSection';
import {
  CELL_MINISTER_PAGE_COPY,
  type CellMinisterSection as Section,
} from '@/lib/oversight-nav';

const SECTIONS = new Set(Object.keys(CELL_MINISTER_PAGE_COPY));

export default function CellMinisterMenuPage({ params }: { params: { section: string } }) {
  if (!SECTIONS.has(params.section) || params.section === 'overview') notFound();
  return <CellMinisterSection section={params.section as Section} />;
}