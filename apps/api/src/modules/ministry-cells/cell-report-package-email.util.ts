import { escapeHtml } from '../notifications/report-digest.util';

export function buildReportPackageDigestHtml(input: {
  churchName: string;
  orgUnitName: string;
  levelKey: string;
  periodLabel: string;
  status: string;
  itemCount: number;
  onBehalf: boolean;
  summary: Record<string, unknown>;
}): { subject: string; html: string } {
  const subject = `${input.churchName} — ${input.orgUnitName} report package (${input.periodLabel})`;
  const rows = Object.entries(input.summary)
    .map(([k, v]) => `<tr><td>${escapeHtml(k)}</td><td>${escapeHtml(String(v))}</td></tr>`)
    .join('');
  const html = `
    <p>A Ministry/Cells <strong>${escapeHtml(input.levelKey)}</strong> report package was submitted for
    <strong>${escapeHtml(input.orgUnitName)}</strong> (${escapeHtml(input.periodLabel)}).</p>
    <p>Status: ${escapeHtml(input.status)} · Items: ${input.itemCount}
    ${input.onBehalf ? ' · Submitted on behalf' : ''}</p>
    ${rows ? `<table border="1" cellpadding="6" cellspacing="0"><tbody>${rows}</tbody></table>` : ''}
  `;
  return { subject, html };
}