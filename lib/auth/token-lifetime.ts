/**
 * Signing lifetime of the personal token (the JWT shown on /token).
 * A whole number of days between 1 and 3650; anything else (unset, empty,
 * not a number, below 1, above 3650, non-finite) falls back to 90. The
 * variable is optional and read when called, never at import time.
 */
export const DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS = 90;
export const MAX_PERSONAL_TOKEN_MAX_AGE_DAYS = 3650;

export function personalTokenMaxAgeDays(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = env.PERSONAL_TOKEN_MAX_AGE_DAYS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS;
  const days = Math.floor(Number(raw));
  if (!Number.isFinite(days) || days < 1 || days > MAX_PERSONAL_TOKEN_MAX_AGE_DAYS) {
    return DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS;
  }
  return days;
}
