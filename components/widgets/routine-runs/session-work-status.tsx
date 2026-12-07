"use client";

/**
 * SessionWorkStatus — the work status of the routine run a chat session
 * belongs to, changeable in place.
 *
 * People open a run from the runs list to read the conversation, and that is
 * where they decide what the run's status should be; going back to the list
 * to set it was an extra trip. This is the list's own WorkStatusBadge, fed by
 * a lookup from the session to its run.
 *
 * Renders nothing when the session is not a routine run, the routine defines
 * no statuses, the caller may not read the routine, or the backend predates
 * the lookup.
 */

import { useQuery } from "@apollo/client";
import * as React from "react";

import { ROUTINE_RUN_WORK_STATUS_FOR_SESSION } from "@/lib/routine-runs/queries";
import type { RoutineRun } from "@/lib/routine-runs/types";
import { parseWorkStatusConfig } from "@/lib/routine-runs/work-status";

import { WorkStatusBadge } from "./work-status-badge";

export interface SessionWorkStatusProps {
  sessionId: string;
  /**
   * Changes whenever the status may have changed outside this control — the
   * agent can set it during a turn. Each change reloads the run.
   */
  refreshSignal?: unknown;
  className?: string;
}

export function SessionWorkStatus({ sessionId, refreshSignal, className }: SessionWorkStatusProps) {
  const { data, refetch } = useQuery<{
    routineRunForSession: { run: RoutineRun; work_statuses: unknown } | null;
  }>(ROUTINE_RUN_WORK_STATUS_FOR_SESSION, {
    variables: { session: sessionId },
    fetchPolicy: "network-only",
    // A backend without the lookup answers with a validation error; the
    // header then simply has no status control.
    errorPolicy: "ignore",
  });

  // The run as last changed here. The app's Apollo cache does not normalise,
  // so the mutation result has to be kept by hand until the next reload.
  const [changed, setChanged] = React.useState<RoutineRun | null>(null);

  const firstSignal = React.useRef(true);
  React.useEffect(() => {
    if (firstSignal.current) {
      firstSignal.current = false;
      return;
    }
    // undefined = a turn is under way; the reload follows when it has ended.
    if (refreshSignal === undefined) return;
    void refetch()
      .then(() => setChanged(null))
      .catch(() => {});
  }, [refreshSignal, refetch]);

  const found = data?.routineRunForSession;
  const config = React.useMemo(() => parseWorkStatusConfig(found?.work_statuses), [found?.work_statuses]);
  if (!found || config.statuses.length === 0) return null;

  const run = changed && changed.id === found.run.id ? changed : found.run;
  return <WorkStatusBadge run={run} config={config} onChanged={setChanged} className={className} />;
}
