/**
 * Server side of the companion integration. This is the ONLY module that reads
 * the companion key; it must never be imported from a client module, and the
 * key never leaves it except in the request header to the backend.
 */
type Env = Record<string, string | undefined>;

export const COMPANION_HEADER = "x-exulu-companion";

const RELEASE_TIMEOUT_MS = 5000;
const BARE_HOST = /^[a-z0-9]([a-z0-9.-]*[a-z0-9])?(:\d+)?$/;

/** `https://` + the companion host (port kept), or null when unset or not a bare host. */
export function companionOrigin(env: Env = process.env): string | null {
  const host = env.EXULU_COMPANION_HOST?.trim().toLowerCase();
  if (!host || !BARE_HOST.test(host)) return null;
  return `https://${host}`;
}

/**
 * Asks the backend whether the share is released to external users. Only HTTP
 * 204 counts. Any other status, a redirect, a timeout, a thrown error or missing
 * configuration answers false: this fails closed. Not cached, so a revoked
 * release closes at once.
 */
export async function isReleasedExternally(
  name: string,
  deps: { env?: Env; fetch?: typeof fetch } = {},
): Promise<boolean> {
  const env = deps.env ?? process.env;
  const doFetch = deps.fetch ?? fetch;
  const backend = env.BACKEND;
  const key = env.EXULU_COMPANION_KEY;
  if (!backend || !key) return false;
  try {
    const response = await doFetch(
      `${backend.replace(/\/+$/, "")}/shared-artifacts/${encodeURIComponent(name)}/external`,
      {
        method: "GET",
        headers: { [COMPANION_HEADER]: key },
        cache: "no-store",
        redirect: "manual",
        signal: AbortSignal.timeout(RELEASE_TIMEOUT_MS),
      },
    );
    return response.status === 204;
  } catch {
    return false;
  }
}
