import { describe, expect, it } from 'vitest';
import { sanitizeJournalHtml } from '@church-hub/shared-types';

describe('sanitizeJournalHtml', () => {
  it('removes script tags and inline handlers', () => {
    const dirty = '<p>Hi</p><script>alert(1)</script><img src=x onerror=alert(1)>';
    const clean = sanitizeJournalHtml(dirty);
    expect(clean).not.toMatch(/script/i);
    expect(clean).not.toMatch(/onerror/i);
    expect(clean).toContain('<p>Hi</p>');
  });
});