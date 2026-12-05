/**
 * Hooks for the companion admin endpoints. Same REST-hook pattern as
 * lib/credentials.ts (no react-query in this repo). Client-side only.
 */
import * as React from "react";

import {
  companionApi,
  type CompanionStatus,
  type ReleasedArtifact,
} from "@/lib/api/companion";

const toError = (err: unknown) => (err instanceof Error ? err : new Error(String(err)));

export function useCompanionStatus(enabled: boolean): {
  status: CompanionStatus | null;
  loading: boolean;
  error: Error | null;
  check: () => void;
} {
  const [status, setStatus] = React.useState<CompanionStatus | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);
  const [tick, setTick] = React.useState(0);
  // Only a manual check() skips the backend's 30 s cache.
  const refresh = React.useRef(false);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    const skipCache = refresh.current;
    refresh.current = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const next = await companionApi.status(skipCache);
        if (!cancelled) setStatus(next);
      } catch (err) {
        if (cancelled) return;
        setError(toError(err));
        setStatus(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  const check = React.useCallback(() => {
    refresh.current = true;
    setTick((n) => n + 1);
  }, []);

  return { status, loading, error, check };
}

export function useReleasedArtifacts(enabled: boolean): {
  items: ReleasedArtifact[] | null;
  loading: boolean;
  error: Error | null;
  refetch: () => void;
} {
  const [items, setItems] = React.useState<ReleasedArtifact[] | null>(null);
  const [loading, setLoading] = React.useState(false);
  const [error, setError] = React.useState<Error | null>(null);
  const [tick, setTick] = React.useState(0);

  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    setLoading(true);
    setError(null);
    (async () => {
      try {
        const next = await companionApi.released();
        if (!cancelled) setItems(next);
      } catch (err) {
        if (cancelled) return;
        setError(toError(err));
        setItems(null);
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [enabled, tick]);

  const refetch = React.useCallback(() => setTick((n) => n + 1), []);

  return { items, loading, error, refetch };
}
