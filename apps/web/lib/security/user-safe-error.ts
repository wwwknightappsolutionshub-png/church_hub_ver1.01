/** Avoid surfacing stack traces or internal paths in production UI. */
export function userSafeErrorMessage(error: Error | null | undefined, fallback: string): string {
  if (!error?.message) return fallback;
  if (process.env.NODE_ENV === 'production') return fallback;
  return error.message;
}