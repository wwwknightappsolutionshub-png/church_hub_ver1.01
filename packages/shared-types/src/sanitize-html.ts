const RELATIVE_HREF = /^\/[a-zA-Z0-9/_?-]+$/;
const HTTPS_HREF = /^https:\/\/[a-z0-9.-]{1,253}(?:\/[a-zA-Z0-9._~%-]*)*\/?$/;

function safeHref(raw: string): string | null {
  const href = raw.trim();
  if (href.length > 300) return null;
  if (/[\u0000-\u001f\u007f\\&<>"'`]/.test(href)) return null;
  if (href.includes('//') && !href.startsWith('https://')) return null;
  if (/^javascript:/i.test(href) || /^data:/i.test(href)) return null;
  if (RELATIVE_HREF.test(href)) return href;
  if (HTTPS_HREF.test(href)) return href;
  return null;
}

/** Remove scripts, comments, and inline event handlers. Strips embedded styles (journal/CMS body). */
export function stripActiveHtmlContent(input: string): string {
  return input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '')
    .replace(/\s(on\w+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\sformaction\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\shref\s*=\s*("javascript:[^"]*"|'javascript:[^']*'|"data:[^"]*"|'data:[^']*')/gi, '');
}

/** Tenant journal entries and comments (rich text, no inline styles). */
export function sanitizeJournalHtml(input: string): string {
  return stripActiveHtmlContent(input);
}

/**
 * Platform marketing / transactional email templates: keep layout `<style>` but drop active content.
 */
export function sanitizeMarketingEmailHtml(input: string): string {
  return input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/\s(on\w+)\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/\sformaction\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/\shref\s*=\s*("javascript:[^"]*"|'javascript:[^']*'|"data:[^"]*"|'data:[^']*')/gi, '');
}

function rebuildWithAllowlist(input: string, allowed: ReadonlySet<string>): string {
  const stripped = input
    .replace(/<!--[\s\S]*?-->/g, '')
    .replace(/<script[\s\S]*?<\/script>/gi, '')
    .replace(/<style[\s\S]*?<\/style>/gi, '');

  const allowedPattern = [...allowed].join('|');
  const rebuilt = stripped.replace(
    /<\/?([a-z0-9]+)([^>]*)>/gi,
    (full, rawTag: string, attrs: string) => {
      const tag = rawTag.toLowerCase();
      if (!allowed.has(tag)) return '';
      if (full.startsWith('</')) return tag === 'br' || tag === 'hr' ? '' : `</${tag}>`;
      if (tag === 'br' || tag === 'hr') return `<${tag}>`;
      if (tag === 'a') {
        const match = /href\s*=\s*("([^"]*)"|'([^']*)')/i.exec(attrs);
        const href = safeHref(match?.[2] ?? match?.[3] ?? '');
        if (!href) return '<a>';
        const external = href.startsWith('https://') ? ' rel="noopener noreferrer"' : '';
        return `<a href="${href}"${external}>`;
      }
      return `<${tag}>`;
    },
  );
  return rebuilt.replace(new RegExp(`<(?!\/?(?:${allowedPattern})(?:\\s|>))`, 'gi'), '&lt;');
}

const CMS_LEGAL_TAGS = new Set([
  'p',
  'h1',
  'h2',
  'h3',
  'h4',
  'ul',
  'ol',
  'li',
  'a',
  'strong',
  'em',
  'br',
  'code',
  'blockquote',
  'hr',
  'table',
  'thead',
  'tbody',
  'tr',
  'th',
  'td',
]);

/** Platform CMS / legal pages (published HTML). */
export function sanitizeCmsLegalHtml(input: string): string {
  return rebuildWithAllowlist(input, CMS_LEGAL_TAGS);
}