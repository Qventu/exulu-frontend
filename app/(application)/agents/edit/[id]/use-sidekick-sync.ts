"use client";

/**
 * The agent editor's side of the Sidekick:
 *
 * - tells the Sidekick which agent is on screen (`useSidekickPage`) and
 *   whether it has unsaved edits (`useSidekickDirty`), handing over the
 *   editor's own Save and Discard so the panel's change card can offer them;
 * - when the Sidekick changes this agent (`onChanged`), reloads it with the
 *   editor's own query — at once when the form is clean; when it is dirty
 *   (the user typed after approving), it keeps their edits and reports
 *   `changedInBackground`, and `reload()` loads the new version on request.
 *   The form is checked again when the automatic reload returns, so edits
 *   typed while it was in flight turn it into the notice instead. A failed
 *   automatic reload reports `loadFailed` (retry with `reload()`).
 *
 * `onLoaded` receives the fresh agent; the editor remounts its form from it,
 * since the form state is seeded from the agent only once.
 */

import { useApolloClient } from "@apollo/client";
import * as React from "react";

import { useSidekick, useSidekickDirty, useSidekickPage } from "@/components/sidekick/sidekick-provider";
import type { Agent } from "@/types/models/agent";

import { GET_AGENT_EDITOR } from "./queries";

export function useSidekickEditorSync({
  agent,
  dirty,
  save,
  discard,
  onLoaded,
}: {
  agent: Agent;
  dirty: boolean;
  save: () => unknown;
  discard: () => void;
  onLoaded: (agent: Agent) => void;
}): {
  changedInBackground: boolean;
  loadFailed: boolean;
  reloading: boolean;
  reload: () => Promise<void>;
} {
  const client = useApolloClient();
  const { onChanged } = useSidekick();

  useSidekickPage({ type: "agent", id: agent.id, label: agent.name });
  useSidekickDirty({ type: "agent", id: agent.id }, dirty, { save, discard });

  const [changedInBackground, setChangedInBackground] = React.useState(false);
  // An automatic reload that failed: the form is clean, so there is nothing
  // to lose, only a newer version to fetch again.
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [reloading, setReloading] = React.useState(false);

  const onLoadedRef = React.useRef(onLoaded);
  const dirtyRef = React.useRef(dirty);
  React.useEffect(() => {
    onLoadedRef.current = onLoaded;
    dirtyRef.current = dirty;
  });

  const fetchLatest = React.useCallback(async (): Promise<Agent | null> => {
    const result = await client.query({
      query: GET_AGENT_EDITOR,
      variables: { id: agent.id },
      fetchPolicy: "network-only",
    });
    return (result.data?.agentById as Agent | null | undefined) ?? null;
  }, [client, agent.id]);

  // The user asked for it (the notice's Reload): applies whatever the form holds.
  const reload = React.useCallback(async () => {
    setReloading(true);
    try {
      const fresh = await fetchLatest();
      if (fresh) {
        setChangedInBackground(false);
        setLoadFailed(false);
        onLoadedRef.current(fresh);
      }
    } catch (error) {
      // The notice stays, so the user can try again.
      console.error("[sidekick] agent reload failed", error);
    } finally {
      setReloading(false);
    }
  }, [fetchLatest]);

  // On a change event with a clean form. The user may start typing while
  // the query is in flight, so the form is checked again before applying:
  // edits made meanwhile are never dropped, the notice appears instead.
  const autoReload = React.useCallback(async () => {
    try {
      const fresh = await fetchLatest();
      if (!fresh) return;
      if (dirtyRef.current) {
        setChangedInBackground(true);
        return;
      }
      setLoadFailed(false);
      onLoadedRef.current(fresh);
    } catch (error) {
      console.error("[sidekick] agent reload failed", error);
      if (dirtyRef.current) setChangedInBackground(true);
      else setLoadFailed(true);
    }
  }, [fetchLatest]);

  React.useEffect(
    () =>
      onChanged((ref) => {
        if (ref.type !== "agent" || ref.id !== agent.id) return;
        if (dirtyRef.current) setChangedInBackground(true);
        else void autoReload();
      }),
    [onChanged, agent.id, autoReload],
  );

  return { changedInBackground, loadFailed, reloading, reload };
}
