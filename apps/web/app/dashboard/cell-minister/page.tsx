'use client';

import { CellMinisterSection } from '@/components/oversight/CellMinisterSection';

export default function CellMinisterOverviewPage() {
  return (
    <div data-testid="cell-minister-overview">
      <CellMinisterSection section="overview" />
    </div>
  );
}