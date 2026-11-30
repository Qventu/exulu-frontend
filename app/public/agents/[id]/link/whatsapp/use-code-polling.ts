"use client";

import * as React from "react";

import { type CustomerLink, whatsappChannelApi } from "@/lib/api/whatsapp-channel";

export const POLL_INTERVAL_MS = 5_000;

/**
 * While a code is shown (`expiresAt` set), re-reads the customer's links every
 * five seconds and when the page becomes visible or gets focus. `onLinks`
 * gets every answer and the first link that was not in `knownIds` (the links
 * at the time the code was issued); `onError` gets every failure. Stops when
 * `expiresAt` becomes null and on unmount; answers that arrive after that are
 * dropped.
 */
export function useCodePolling(
  agentId: string,
  expiresAt: number | null,
  knownIds: string[],
  onLinks: (links: CustomerLink[], added: CustomerLink | undefined) => void,
  onError: (error: unknown) => void,
) {
  const handlers = React.useRef({ onLinks, onError });
  React.useEffect(() => {
    handlers.current = { onLinks, onError };
  });
  const known = knownIds.join("\n");

  React.useEffect(() => {
    if (expiresAt === null) return;
    const knownSet = new Set(known.split("\n"));
    let cancelled = false;
    let inFlight = false;
    const poll = () => {
      if (inFlight) return;
      inFlight = true;
      whatsappChannelApi
        .customerLinks(agentId)
        .then((res) => {
          if (cancelled) return;
          handlers.current.onLinks(
            res.links,
            res.links.find((l) => !knownSet.has(l.id)),
          );
        })
        .catch((error) => {
          if (!cancelled) handlers.current.onError(error);
        })
        .finally(() => {
          inFlight = false;
        });
    };
    const id = setInterval(poll, POLL_INTERVAL_MS);
    document.addEventListener("visibilitychange", poll);
    window.addEventListener("focus", poll);
    return () => {
      cancelled = true;
      clearInterval(id);
      document.removeEventListener("visibilitychange", poll);
      window.removeEventListener("focus", poll);
    };
  }, [agentId, expiresAt, known]);
}
