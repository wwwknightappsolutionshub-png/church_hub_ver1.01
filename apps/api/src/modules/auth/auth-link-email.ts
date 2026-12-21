import {
  MARKETING_ACCENT,
  MARKETING_BRAND,
  marketingCta,
  marketingEmailShell,
} from '../platform/platform-marketing-email-shell';
import { escapeMailHtml } from '../communications/operational-email';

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
  const firstNamePlain = params.firstName.slice(0, 80);
  const firstNameHtml = escapeMailHtml(firstNamePlain);
  const actionUrlHtml = escapeMailHtml(params.actionUrl);
  const intro = isReset
    ? `Hi ${firstNamePlain}, we received a request to reset the password for your Church_Hub account.`
    : `Hi ${firstNamePlain}, use the secure link below to sign in to Church_Hub — no password needed.`;
  const introHtml = isReset
    ? `Hi ${firstNameHtml}, we received a request to reset the password for your Church_Hub account.`
    : `Hi ${firstNameHtml}, use the secure link below to sign in to Church_Hub — no password needed.`;
  const expiryNote = `This link expires in ${params.expiresMinutes} minutes and can only be used once.`;

  const bodyHtml = `
    <p style="margin:0 0 16px;">${introHtml}</p>
    ${marketingCta(params.actionUrl, ctaLabel, MARKETING_BRAND)}
    <p style="margin:0 0 12px;font-size:13px;color:#64748b;">${expiryNote}</p>
    <p style="margin:0;font-size:13px;color:#64748b;">If you did not request this, you can safely ignore this email.</p>
    <p style="margin:20px 0 0;font-size:12px;color:#94a3b8;word-break:break-all;">Or copy this link:<br/>${actionUrlHtml}</p>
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
  const firstNamePlain = params.firstName.slice(0, 80);
  const firstNameHtml = escapeMailHtml(firstNamePlain);
  const intro = `Hi ${firstNamePlain}, use one of the secure sign-in links below. Only choose the option that applies to you.`;

  const linkBlocksHtml = params.options
    .map(
      (opt) => `
    <div style="margin:0 0 16px;">
      <p style="margin:0 0 8px;font-size:14px;font-weight:600;color:#0f172a;">${escapeMailHtml(opt.label.slice(0, 120))}</p>
      ${marketingCta(opt.actionUrl, 'Sign in', MARKETING_BRAND)}
    </div>`,
    )
    .join('');

  const bodyHtml = `
    <p style="margin:0 0 16px;">Hi ${firstNameHtml}, use one of the secure sign-in links below. Only choose the option that applies to you.</p>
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

export function buildLogin2faEmail(params: {
  firstName: string;
  otp: string;
  expiresMinutes: number;
}): { subject: string; text: string; html: string } {
  const subject = 'Your Church_Hub sign-in code';
  const firstName = escapeMailHtml(params.firstName.slice(0, 80));
  const otp = params.otp.replace(/\D/g, '').slice(0, 8);
  const intro = `Hi ${params.firstName.slice(0, 80)}, your sign-in verification code is ${otp}.`;
  const expiryNote = `It expires in ${params.expiresMinutes} minutes.`;
  const bodyHtml = `
    <p style="margin:0 0 16px;">Hi ${firstName},</p>
    <p style="margin:0 0 16px;font-size:22px;letter-spacing:0.12em;font-weight:600;">${otp}</p>
    <p style="margin:0 0 12px;font-size:13px;color:#64748b;">${expiryNote}</p>
    <p style="margin:0;font-size:13px;color:#64748b;">If you did not try to sign in, ignore this email.</p>
  `;
  const html = marketingEmailShell({
    eyebrow: 'Church_Hub',
    headline: 'Sign-in verification',
    subhead: expiryNote,
    bodyHtml,
    accentColor: MARKETING_ACCENT,
  }).replace('{{churchName}}', 'Account security');
  const text = [intro, expiryNote, '', 'If you did not try to sign in, ignore this message.', '— Church_Hub'].join(
    '\n',
  );
  return { subject, text, html };
}
