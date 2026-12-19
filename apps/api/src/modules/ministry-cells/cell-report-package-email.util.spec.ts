import { buildReportPackageDigestHtml } from './cell-report-package-email.util';

describe('buildReportPackageDigestHtml', () => {
  it('escapes user-controlled org and summary values', () => {
    const { subject, html } = buildReportPackageDigestHtml({
      churchName: 'Test Church',
      orgUnitName: '<script>x</script>',
      levelKey: 'ZONE',
      periodLabel: 'WEEKLY 2026-01-01',
      status: 'SUBMITTED',
      itemCount: 2,
      onBehalf: false,
      summary: { note: '<b>bold</b>' },
    });
    expect(subject).toContain('Test Church');
    expect(html).not.toContain('<script>');
    expect(html).toContain('&lt;script&gt;');
    expect(html).toContain('&lt;b&gt;bold&lt;/b&gt;');
  });
});