/**
 * Signing lifetime of the personal token (the JWT shown on /token).
 * Same rules as the backend: 90 days unless PERSONAL_TOKEN_MAX_AGE_DAYS is a
 * positive number. The variable is optional and read when called, never at
 * import time.
 */
export const DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS = 90;

export function personalTokenMaxAgeDays(
  env: Record<string, string | undefined> = process.env,
): number {
  const raw = env.PERSONAL_TOKEN_MAX_AGE_DAYS;
  if (raw === undefined || raw.trim() === "") return DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS;
  const parsed = Number(raw);
  if (!Number.isFinite(parsed) || parsed <= 0) return DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS;
  return parsed;
}
