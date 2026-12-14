import * as React from "react";
import { listPollIntervalMs } from "@/lib/session-activity";
import { subscribeToSessionActivity } from "@/lib/session-activity-signal";
import type { AgentSession } from "@/types/models/agent-session";

export function useHistoryRefresh(
  sessions: AgentSession[],
  { refetch, startPolling, stopPolling }: {
    refetch: () => Promise<unknown>;
    startPolling: (ms: number) => void;
    stopPolling: () => void;
  },
) {
  // Keeping a row's activity marker honest takes two things, and the poll
  // alone is NOT enough — it only runs once the list already sees a working
  // row, so on its own it could never notice a turn starting, nor a session
  // being read. That was the original bug: the stamps were written correctly
  // and the list simply never looked again.
  //
  //  1. Re-read on the events that change activity: the chat screen says so
  //     when a turn starts, ends, or is marked read, and the tab coming back
  //     into view covers anything that happened elsewhere.
  //  2. Poll while something IS working, because that state ends on the server
  //     with nothing to announce it.

  React.useEffect(() => {
    const reread = () => {
      void Promise.resolve(refetch()).catch(() => {});
    };
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") reread();
    };
    const unsubscribe = subscribeToSessionActivity(reread);
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () => {
      unsubscribe();
      document.removeEventListener("visibilitychange", onVisibilityChange);
    };
  }, [refetch]);

  const pollMs = listPollIntervalMs(sessions);
  React.useEffect(() => {
    if (pollMs > 0) {
      startPolling(pollMs);
      return () => stopPolling();
    }
    stopPolling();
  }, [pollMs, startPolling, stopPolling]);
}
