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
}): { changedInBackground: boolean; reloading: boolean; reload: () => Promise<void> } {
  const client = useApolloClient();
  const { onChanged } = useSidekick();

  useSidekickPage({ type: "agent", id: agent.id, label: agent.name });
  useSidekickDirty({ type: "agent", id: agent.id }, dirty, { save, discard });

  const [changedInBackground, setChangedInBackground] = React.useState(false);
  const [reloading, setReloading] = React.useState(false);

  const onLoadedRef = React.useRef(onLoaded);
  const dirtyRef = React.useRef(dirty);
  React.useEffect(() => {
    onLoadedRef.current = onLoaded;
    dirtyRef.current = dirty;
  });

  const reload = React.useCallback(async () => {
    setReloading(true);
    try {
      const result = await client.query({
        query: GET_AGENT_EDITOR,
        variables: { id: agent.id },
        fetchPolicy: "network-only",
      });
      const fresh = result.data?.agentById as Agent | null | undefined;
      if (fresh) {
        setChangedInBackground(false);
        onLoadedRef.current(fresh);
      }
    } catch (error) {
      // The notice stays, so the user can try again.
      console.error("[sidekick] agent reload failed", error);
      if (!dirtyRef.current) setChangedInBackground(true);
    } finally {
      setReloading(false);
    }
  }, [client, agent.id]);

  React.useEffect(
    () =>
      onChanged((ref) => {
        if (ref.type !== "agent" || ref.id !== agent.id) return;
        if (dirtyRef.current) setChangedInBackground(true);
        else void reload();
      }),
    [onChanged, agent.id, reload],
  );

  return { changedInBackground, reloading, reload };
}
