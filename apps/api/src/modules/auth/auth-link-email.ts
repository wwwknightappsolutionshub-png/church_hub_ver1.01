import {
  MARKETING_ACCENT,
  MARKETING_BRAND,
  marketingCta,
  marketingEmailShell,
} from '../platform/platform-marketing-email-shell';

export function buildAuthLinkEmail(params: {
  firstName: string;
  purpose: 'PASSWORD_RESET' | 'MAGIC_LOGIN';
  actionUrl: string;
  expiresMinutes: number;
}): { subject: string; text: string; html: string } {
  const isReset = params.purpose === 'PASSWORD_RESET';
  const subject = isReset
    ? 'Reset your Church_Hub password'
    : 'Your Church_Hub sign-in link';
  const headline = isReset ? 'Reset your password' : 'Sign in to Church_Hub';
  const ctaLabel = isReset ? 'Reset password' : 'Sign in now';
  const intro = isReset
    ? `Hi ${params.firstName}, we received a request to reset the password for your Church_Hub account.`
    : `Hi ${params.firstName}, use the secure link below to sign in to Church_Hub — no password needed.`;
  const expiryNote = `This link expires in ${params.expiresMinutes} minutes and can only be used once.`;

  const bodyHtml = `
    <p style="margin:0 0 16px;">${intro}</p>
    ${marketingCta(params.actionUrl, ctaLabel, MARKETING_BRAND)}
    <p style="margin:0 0 12px;font-size:13px;color:#64748b;">${expiryNote}</p>
    <p style="margin:0;font-size:13px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>
    <p style="margin:20px 0 0;font-size:12px;color:#94a3b8;word-break:break-all;">Or copy this link:<br/>${params.actionUrl}</p>
  `;

  const html = marketingEmailShell({
    eyebrow: 'Church_Hub',
    headline,
    subhead: expiryNote,
    bodyHtml,
    accentColor: MARKETING_ACCENT,
  }).replace('{{churchName}}', 'Account security');

  const text = [
    subject,
    '',
    intro,
    '',
    `${ctaLabel}: ${params.actionUrl}`,
    '',
    expiryNote,
    '',
    'If you did not request this, you can safely ignore this email.',
  ].join('\n');

  return { subject, text, html };
}

export function buildMultiMagicLinkEmail(params: {
  firstName: string;
  options: Array<{ label: string; actionUrl: string }>;
  expiresMinutes: number;
}): { subject: string; text: string; html: string } {
  const subject = 'Your Church_Hub sign-in options';
  const headline = 'Sign in to Church_Hub';
  const expiryNote = `Each link expires in ${params.expiresMinutes} minutes and can only be used once.`;
  const intro = `Hi ${params.firstName}, use one of the secure sign-in links below. Only choose the option that applies to you.`;

  const linkBlocksHtml = params.options
    .map(
      (opt) => `
    <div style="margin:0 0 16px;">
      <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#0f172a;">${opt.label}</p>
      ${marketingCta(opt.actionUrl, 'Sign in', MARKETING_BRAND)}
    </div>`,
    )
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 16px;">${intro}</p>
    ${linkBlocksHtml}
    <p style="margin:0 0 12px;font-size:13px;color:#64748b;">${expiryNote}</p>
    <p style="margin:0;font-size:13px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>
  `;

  const html = marketingEmailShell({
    eyebrow: 'Church_Hub',
    headline,
    subhead: expiryNote,
    bodyHtml,
    accentColor: MARKETING_ACCENT,
  }).replace('{{churchName}}', 'Account security');

  const textLines = [
    subject,
    '',
    intro,
    '',
    ...params.options.flatMap((opt) => [opt.label, opt.actionUrl, '']),
    expiryNote,
    '',
    'If you did not request this, you can safely ignore this email.',
  ];

  return { subject, text: textLines.join('\n'), html };
}
