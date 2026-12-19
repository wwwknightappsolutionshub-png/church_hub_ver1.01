const RELEASED_EMAIL_DOMAIN = '@churchhub.invalid';
const RELEASED_EMAIL_PREFIX = 'released.';

/** Internal-only email so church-scoped user.email unique can be reused after soft-delete (Option C). */
export function releasedUserEmail(userId: string): string {
  return `${RELEASED_EMAIL_PREFIX}${userId}${RELEASED_EMAIL_DOMAIN}`;
}

export function isReleasedUserEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  const lower = email.toLowerCase().trim();
  return lower.startsWith(RELEASED_EMAIL_PREFIX) && lower.endsWith(RELEASED_EMAIL_DOMAIN);
}