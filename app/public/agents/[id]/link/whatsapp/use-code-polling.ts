"use client";

import * as React from "react";

import { type CustomerLink, whatsappChannelApi } from "@/lib/api/whatsapp-channel";

export const POLL_INTERVAL_MS = 5_000;

/**
 * While a code is shown (`expiresAt` set), re-reads the customer's links every
 * five seconds while the tab is visible, once when it becomes visible again,
 * and on focus. `onLinks` gets every answer and the first newly linked one:
 * a link whose id was not among `known` (the links returned with the code),
 * or whose `expires_at` changed (the backend keeps the row id when a number
 * is linked again). `onError` gets every failure. Stops when `expiresAt`
 * becomes null and on unmount; answers that arrive after that are dropped.
 */
export function useCodePolling(
  agentId: string,
  expiresAt: number | null,
  known: CustomerLink[],
  onLinks: (links: CustomerLink[], added: CustomerLink | undefined) => void,
  onError: (error: unknown) => void,
) {
  const handlers = React.useRef({ onLinks, onError });
  React.useEffect(() => {
    handlers.current = { onLinks, onError };
  });
  // A stable dependency: id -> expires_at of the links known at issue time.
  const knownKey = JSON.stringify(known.map((l) => [l.id, l.expires_at]));

  React.useEffect(() => {
    if (expiresAt === null) return;
    const knownExpiry = new Map<string, string>(JSON.parse(knownKey));
    const isNew = (l: CustomerLink) =>
      !knownExpiry.has(l.id) || knownExpiry.get(l.id) !== l.expires_at;
    let cancelled = false;
    let inFlight = false;
    const poll = () => {
      if (inFlight) return;
      inFlight = true;
      whatsappChannelApi
        .customerLinks(agentId)
        .then((res) => {
          if (cancelled) return;
          handlers.current.onLinks(res.links, res.links.find(isNew));
        })
        .catch((error) => {
          if (!cancelled) handlers.current.onError(error);
        })
        .finally(() => {
          inFlight = false;
        });
    };
    // Nothing is polled in a hidden tab; becoming visible polls once.
    const pollIfVisible = () => {
      if (!document.hidden) poll();
    };
    const id = setInterval(pollIfVisible, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", pollIfVisible);
    window.addEventListener("focus", poll);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", pollIfVisible);
      window.removeEventListener("focus", poll);
    };
  }, [agentId, expiresAt, knownKey]);
}
