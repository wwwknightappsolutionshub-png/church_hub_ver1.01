/** Human labels for analytics `totals` keys (API still uses `branches` internally). */
export function formatAnalyticsTotalLabel(key: string): string {
  const labels: Record<string, string> = {
    branches: 'Cells',
    members: 'Members',
    reports: 'Reports',
    incidents: 'Incidents',
    prayers: 'Prayers',
    messages: 'Messages',
  };
  if (labels[key]) return labels[key];
  return key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase());
}