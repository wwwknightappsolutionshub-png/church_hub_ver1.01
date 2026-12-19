/** React Query keys for tenant map surfaces (cell, family, outreach). */
export const mapQueryKeys = {
  cellRevision: () => ['map', 'cell', 'revision'] as const,
  cellData: (revision: string) => ['map', 'cell', 'data', revision] as const,
  familyRevision: () => ['map', 'family', 'revision'] as const,
  familyData: (revision: string) => ['map', 'family', 'data', revision] as const,
  outreachRevision: (from: string, to: string, campaignId: string) =>
    ['map', 'outreach', 'revision', from, to, campaignId] as const,
  outreachData: (from: string, to: string, campaignId: string, revision: string) =>
    ['map', 'outreach', 'data', from, to, campaignId, revision] as const,
};

export function invalidateCellMapQueries(
  invalidate: (filters: { queryKey: readonly string[] }) => void,
) {
  invalidate({ queryKey: ['map', 'cell'] });
}

export function invalidateFamilyMapQueries(
  invalidate: (filters: { queryKey: readonly string[] }) => void,
) {
  invalidate({ queryKey: ['map', 'family'] });
}

export function invalidateOutreachMapQueries(
  invalidate: (filters: { queryKey: readonly string[] }) => void,
) {
  invalidate({ queryKey: ['map', 'outreach'] });
}