import {
  sanitizeCmsLegalHtml,
  sanitizeJournalHtml,
  sanitizeMarketingEmailHtml,
} from '@church-hub/shared-types';

describe('shared sanitize-html', () => {
  it('sanitizeJournalHtml removes scripts and handlers', () => {
    const dirty = '<p>ok</p><script>x</script><img onerror=alert(1)>';
    const clean = sanitizeJournalHtml(dirty);
    expect(clean).not.toMatch(/script/i);
    expect(clean).not.toMatch(/onerror/i);
    expect(clean).toContain('ok');
  });

  it('sanitizeMarketingEmailHtml keeps style blocks', () => {
    const html = '<style>.x{color:red}</style><p>Hi</p><script>bad()</script>';
    const clean = sanitizeMarketingEmailHtml(html);
    expect(clean).toContain('<style>');
    expect(clean).not.toMatch(/script/i);
  });

  it('sanitizeCmsLegalHtml drops unknown tags and unsafe links', () => {
    const clean = sanitizeCmsLegalHtml(
      '<h1>Legal</h1><iframe src=x></iframe><a href="javascript:alert(1)">x</a>',
    );
    expect(clean).toContain('<h1>');
    expect(clean).not.toMatch(/iframe/i);
    expect(clean).not.toMatch(/javascript:/i);
  });
});