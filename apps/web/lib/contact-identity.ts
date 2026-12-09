import axios from 'axios';
import { CONTACT_IDENTITY_EXISTS_MESSAGE } from '@church-hub/shared-types';
import { api } from '@/lib/api';
import { publicChurchApi } from '@/lib/public-church-api';

export { CONTACT_IDENTITY_EXISTS_MESSAGE };

export type ContactIdentityCheckResult = {
  available: boolean;
  message: string | null;
};

export async function checkContactIdentity(input: {
  email?: string;
  emails?: string[];
  phone?: string;
  excludeMemberId?: string;
  excludeUserId?: string;
}): Promise<ContactIdentityCheckResult> {
  const params = new URLSearchParams();
  const emails = input.emails?.length
    ? input.emails
    : input.email?.trim()
      ? [input.email.trim().toLowerCase()]
      : [];
  for (const e of emails) {
    if (e?.trim()) params.append('email', e.trim().toLowerCase());
  }
  if (input.phone?.trim()) params.set('phone', input.phone.trim());
  if (input.excludeMemberId) params.set('excludeMemberId', input.excludeMemberId);
  if (input.excludeUserId) params.set('excludeUserId', input.excludeUserId);
  if (!params.toString()) {
    return { available: true, message: null };
  }
  const res = await api.get<{
    available: boolean;
    message: string | null;
  }>(`/membership/contact-identity/check?${params.toString()}`);
  return {
    available: res.data.available,
    message: res.data.available ? null : (res.data.message ?? CONTACT_IDENTITY_EXISTS_MESSAGE),
  };
}

function publicApiBaseUrl() {
  if (typeof window !== 'undefined' && window.location?.origin) {
    return `${window.location.origin}/api/v1`;
  }
  return `${process.env.NEXT_PUBLIC_API_URL ?? 'http://localhost:4000'}/api/v1`;
}

const publicApi = axios.create({
  headers: { 'Content-Type': 'application/json' },
  timeout: 30_000,
});

export async function checkOutreachPublicContact(
  code: string,
  input: { email?: string; phone?: string },
): Promise<ContactIdentityCheckResult> {
  const params = new URLSearchParams();
  if (input.email?.trim()) params.set('email', input.email.trim().toLowerCase());
  if (input.phone?.trim()) params.set('phone', input.phone.trim());
  if (!params.toString()) return { available: true, message: null };
  const res = await publicApi.get<{
    available: boolean;
    exists: boolean;
    message: string | null;
  }>(`${publicApiBaseUrl()}/outreach/register/${encodeURIComponent(code)}/check-contact?${params}`);
  const exists = res.data.exists || !res.data.available;
  return {
    available: !exists,
    message: exists ? (res.data.message ?? CONTACT_IDENTITY_EXISTS_MESSAGE) : null,
  };
}

export async function checkLandingPublicContact(
  churchSlug: string,
  input: { email?: string; phone?: string },
): Promise<ContactIdentityCheckResult> {
  const params = new URLSearchParams();
  if (input.email?.trim()) params.set('email', input.email.trim().toLowerCase());
  if (input.phone?.trim()) params.set('phone', input.phone.trim());
  if (!params.toString()) return { available: true, message: null };
  const res = await publicChurchApi.get<{
    available: boolean;
    message: string | null;
  }>(`/church-landing/${encodeURIComponent(churchSlug)}/membership/check-contact`, {
    params: Object.fromEntries(params),
  });
  return {
    available: res.data.available,
    message: res.data.available ? null : (res.data.message ?? CONTACT_IDENTITY_EXISTS_MESSAGE),
  };
}