"use client";

/**
 * Data hook for /token — token acquisition is unchanged (keys-token.md ladder
 * row 24: next-auth session JWT via lib/api/client#getToken), plus the
 * client-side `exp` decode that powers the expiry chip (fixes U12).
 */

import { useTranslations } from "next-intl";
import { useSession } from "next-auth/react";
import * as React from "react";

import { toast } from "sonner";

import { getToken, request } from "@/lib/api/client";

function decodeJwtClaims(token: string): Record<string, unknown> | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    return JSON.parse(atob(normalized));
  } catch {
    return null;
  }
}

/** Minimal base64url JWT payload decode — no jwt lib needed. */
export function decodeJwtExpiry(token: string): Date | null {
  const exp = decodeJwtClaims(token)?.exp;
  return typeof exp === "number" ? new Date(exp * 1000) : null;
}

/** `iat` claim of a token, in seconds. */
export function tokenIssuedAt(token: string): number | null {
  const iat = decodeJwtClaims(token)?.iat;
  return typeof iat === "number" ? iat : null;
}

/** The bearer token carried by a next-auth session (see lib/api/client#getToken). */
export function tokenFromSession(session: unknown): string | null {
  const jwt = (session as { user?: { jwt?: unknown } } | null | undefined)?.user?.jwt;
  return typeof jwt === "string" && jwt ? jwt : null;
}

/**
 * Fetch tokens until one has `iat >= validAfter`. `iat` has one-second
 * resolution and this server's clock can trail the backend's, so the first
 * token after a renewal may be one second too old and would be refused.
 */
export async function fetchTokenIssuedAtOrAfter(
  validAfter: number,
  fetchToken: () => Promise<string | null | undefined>,
  opts: { attempts?: number; delayMs?: number } = {},
): Promise<string> {
  const attempts = opts.attempts ?? 10;
  const delayMs = opts.delayMs ?? 500;
  for (let attempt = 0; attempt < attempts; attempt++) {
    const token = await fetchToken();
    if (token) {
      const iat = tokenIssuedAt(token);
      if (iat !== null && iat >= validAfter) return token;
    }
    if (attempt < attempts - 1 && delayMs > 0) {
      await new Promise((resolve) => setTimeout(resolve, delayMs));
    }
  }
  throw new Error("Could not get a token issued after the renewal.");
}

export type RenewDeps = {
  post: () => Promise<{ valid_after?: number } | null>;
  fetchToken: () => Promise<string | null | undefined>;
  /** Set the displayed token; null clears it. */
  setToken: (token: string | null) => void;
  notify: (kind: "renewed" | "renewFailed" | "renewedNoToken") => void;
  delayMs?: number;
};

/**
 * Renewal orchestration. Rejects on failure so ConfirmDialog stays open.
 * Once the POST has succeeded the old token is revoked, so if the new one
 * cannot be loaded the displayed token is cleared rather than left usable.
 */
export async function renewPersonalToken(deps: RenewDeps): Promise<void> {
  let validAfter: number;
  try {
    const res = await deps.post();
    if (typeof res?.valid_after !== "number") {
      throw new Error("Missing valid_after in the renewal response.");
    }
    validAfter = res.valid_after;
  } catch (error) {
    console.error("Failed to renew token:", error);
    deps.notify("renewFailed");
    throw error;
  }
  try {
    const fresh = await fetchTokenIssuedAtOrAfter(validAfter, deps.fetchToken, {
      delayMs: deps.delayMs,
    });
    deps.setToken(fresh);
    deps.notify("renewed");
  } catch (error) {
    console.error("Renewed, but loading the new token failed:", error);
    deps.setToken(null);
    deps.notify("renewedNoToken");
    throw error;
  }
}

/**
 * Expiry of an EXISTING token only. The no-token case ("Unavailable",
 * keys-token.md ladder row 27) is deliberately not a chip state: when there
 * is no token the whole card is replaced by the EmptyState error variant
 * (token-view), which carries that red signal — a chip for it could never
 * render and would be dead code.
 */
export type TokenExpiryState =
  | { kind: "noExpiry" }
  | { kind: "expired" }
  | { kind: "soon"; minutes: number }
  | { kind: "ok"; hours: number }
  | { kind: "days"; days: number };

export function computeExpiryState(expiresAt: Date | null, now: number): TokenExpiryState {
  if (!expiresAt) return { kind: "noExpiry" };
  const remainingMs = expiresAt.getTime() - now;
  if (remainingMs <= 0) return { kind: "expired" };
  if (remainingMs < 60 * 60 * 1000) {
    return { kind: "soon", minutes: Math.max(1, Math.ceil(remainingMs / 60_000)) };
  }
  if (remainingMs >= 48 * 3_600_000) {
    return { kind: "days", days: Math.floor(remainingMs / 86_400_000) };
  }
  return { kind: "ok", hours: Math.round(remainingMs / 3_600_000) };
}

export function usePersonalToken() {
  const { status, update } = useSession();
  const t = useTranslations("token");
  const [token, setToken] = React.useState<string | null>(null);
  const [loading, setLoading] = React.useState(true);

  React.useEffect(() => {
    let cancelled = false;
    const fetchToken = async () => {
      if (status === "authenticated") {
        try {
          const currentToken = await getToken();
          if (!cancelled) setToken(currentToken ?? null);
        } catch (error) {
          console.error("Failed to get token:", error);
          if (!cancelled) setToken(null);
        }
      }
      if (status !== "loading" && !cancelled) setLoading(false);
    };
    fetchToken();
    return () => {
      cancelled = true;
    };
  }, [status]);

  // Re-evaluate the expiry once a minute so the chip stays honest without a
  // visibly ticking countdown (keys-token.md §3 motion: the chip is static).
  const [now, setNow] = React.useState(() => Date.now());
  React.useEffect(() => {
    const id = setInterval(() => setNow(Date.now()), 60_000);
    return () => clearInterval(id);
  }, []);

  const expiresAt = React.useMemo(
    () => (token ? decodeJwtExpiry(token) : null),
    [token],
  );

  const expiry = React.useMemo<TokenExpiryState>(
    () => computeExpiryState(expiresAt, now),
    [expiresAt, now],
  );

  const [renewing, setRenewing] = React.useState(false);
  const renew = React.useCallback(async () => {
    setRenewing(true);
    try {
      await renewPersonalToken({
        post: () => request("/me/tokens/invalidate", "POST"),
        // The session callback mints a new token on every read. update() runs
        // that callback and returns the session it produced, so one call per
        // attempt yields a freshly minted token.
        fetchToken: async () => tokenFromSession(await update()),
        setToken,
        notify: (kind) =>
          kind === "renewed" ? toast.success(t(kind)) : toast.error(t(kind)),
      });
    } finally {
      setRenewing(false);
    }
  }, [update, t]);

  return { status, token, loading, expiry, renew, renewing };
}
