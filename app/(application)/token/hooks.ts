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

/** Minimal base64url JWT payload decode — no jwt lib needed. */
export function decodeJwtExpiry(token: string): Date | null {
  try {
    const payload = token.split(".")[1];
    if (!payload) return null;
    const normalized = payload.replace(/-/g, "+").replace(/_/g, "/");
    const claims = JSON.parse(atob(normalized));
    return typeof claims.exp === "number" ? new Date(claims.exp * 1000) : null;
  } catch {
    return null;
  }
}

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

/** `iat` claim of a token, in seconds. */
export function tokenIssuedAt(token: string): number | null {
  const iat = decodeJwtClaims(token)?.iat;
  return typeof iat === "number" ? iat : null;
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
  // Rejects on failure (after the toast) so ConfirmDialog stays open.
  const renew = React.useCallback(async () => {
    setRenewing(true);
    try {
      const res = (await request("/me/tokens/invalidate", "POST")) as {
        valid_after?: number;
      } | null;
      if (typeof res?.valid_after !== "number") {
        throw new Error("Missing valid_after in the renewal response.");
      }
      // The session callback mints a new token on every read; make sure the
      // session is re-read, then retry until its iat reaches the cutoff.
      const fresh = await fetchTokenIssuedAtOrAfter(res.valid_after, async () => {
        await update();
        return getToken();
      });
      setToken(fresh);
      toast.success(t("renewed"));
    } catch (error) {
      console.error("Failed to renew token:", error);
      toast.error(t("renewFailed"));
      throw error;
    } finally {
      setRenewing(false);
    }
  }, [update, t]);

  return { status, token, loading, expiry, renew, renewing };
}
