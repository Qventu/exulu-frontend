"use client";

/**
 * What the Sidekick's eval and routine card (the op card) looks up to say a
 * call in plain words:
 * - names for the ids it refers to: the agent, read with the query the agent
 *   change card uses; the test set and the routine, read with their screens'
 *   own by-id queries;
 * - a test run's cases, read with the run dialog's own query (the set's
 *   cases): how many run, and the names of the selected ones;
 * - an e-mail trigger call: the routine's current e-mail trigger, so the
 *   card can say who may send afterwards (a new trigger starts open to
 *   anyone), and that switching off a routine without one changes nothing;
 * - a routine's settings that decide what a run does unattended (whether it
 *   approves tools automatically) and the queue an update keeps, read with a
 *   Sidekick-only query (the shared routine query does not select them).
 *
 * A name that is loading or cannot be read stays undefined and the card
 * shows the raw id; a name never blocks Allow (the ids are on the card).
 * The trigger and the routine settings change what is approved: the card
 * decides whether Allow waits for them.
 *
 * Lives here, not beside the card: chat/ may not import the agents or
 * workflows features (eslint feature isolation). Every query is skipped
 * unless the card is awaiting a decision and the call needs it.
 */

import { gql, useQuery } from "@apollo/client";
import * as React from "react";

import { GET_AGENT_EDITOR } from "@/app/(application)/agents/edit/[id]/queries";
import { GET_WORKFLOW_TEMPLATE_BY_ID } from "@/app/(application)/workflows/queries";
import { GET_EVAL_SET_BY_ID, GET_TEST_CASES } from "@/queries/queries";

/**
 * The routine's triggers, for the senders only. Unlike the routine screen's
 * GetWorkflowTriggers it selects no webhook address and no secret field: the
 * card never needs them.
 */
export const GET_SIDEKICK_ROUTINE_TRIGGERS = gql`
  query SidekickRoutineTriggers($workflow: ID!) {
    workflowTriggers(workflow: $workflow) {
      id
      type
      config
    }
  }
`;

/**
 * What a run of the routine may do unattended, and its queue. Unlike the
 * shared routine query this selects auto_approve_tools and queue (columns
 * of workflow_templates, selectable on the routine type).
 */
export const GET_SIDEKICK_ROUTINE_SETTINGS = gql`
  query SidekickRoutineSettings($id: ID!) {
    workflow_templateById(id: $id) {
      id
      queue
      auto_approve_tools
    }
  }
`;

export type OpRefIds = {
  agentId?: string;
  evalSetId?: string;
  routineId?: string;
  /** A test run: the set whose cases to read. */
  casesOfSet?: string;
  /** An e-mail trigger call: the routine whose trigger to read. */
  triggerOf?: string;
  /** The routine whose automatic approval and queue to read. */
  settingsOf?: string;
};

export type EmailTriggerRef =
  | { status: "loading" }
  | { status: "failed" }
  /** The routine has no e-mail trigger yet: a new one starts open to anyone. */
  | { status: "none" }
  | { status: "found"; senders: string[] };

export type RoutineSettingsRef =
  | { status: "loading" }
  /** The query failed, or the routine came back empty (no access, or gone). */
  | { status: "failed" }
  | { status: "found"; autoApprove: boolean; queue: string | null };

export type OpRefNames = {
  agent?: string;
  evalSet?: string;
  routine?: string;
  /** How many cases the set has (all of them run when none are selected). */
  caseCount?: number;
  caseNames?: Map<string, string>;
  emailTrigger?: EmailTriggerRef;
  routineSettings?: RoutineSettingsRef;
};

export type OpRefs = OpRefNames & {
  /** Reads the routine's settings again after a failed read. */
  retryRoutineSettings: () => void;
};

const nameOf = (item: unknown): string | undefined => {
  const name = (item as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" && name ? name : undefined;
};

/** The senders a trigger's config allows, as the routine screen reads them. */
export function configSenders(config: unknown): string[] {
  let value = config;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return [];
    }
  }
  const raw = (value as { allowed_senders?: unknown } | null)?.allowed_senders;
  return Array.isArray(raw) ? raw.filter((s): s is string => typeof s === "string" && s.trim() !== "") : [];
}

export function useOpRefs({
  agentId,
  evalSetId,
  routineId,
  casesOfSet,
  triggerOf,
  settingsOf,
  active,
}: OpRefIds & { active: boolean }): OpRefs {
  const agentQuery = useQuery(GET_AGENT_EDITOR, {
    variables: { id: agentId },
    skip: !active || !agentId,
  });
  const evalSetQuery = useQuery(GET_EVAL_SET_BY_ID, {
    variables: { id: evalSetId },
    skip: !active || !evalSetId,
  });
  const routineQuery = useQuery(GET_WORKFLOW_TEMPLATE_BY_ID, {
    variables: { id: routineId },
    skip: !active || !routineId,
  });
  const casesQuery = useQuery(GET_TEST_CASES, {
    variables: { page: 1, limit: 500, filters: [{ eval_set_id: { eq: casesOfSet } }] },
    skip: !active || !casesOfSet,
  });
  const triggersQuery = useQuery(GET_SIDEKICK_ROUTINE_TRIGGERS, {
    variables: { workflow: triggerOf },
    skip: !active || !triggerOf,
    // Who may send must be the trigger as it is now.
    fetchPolicy: "network-only",
  });
  const settingsQuery = useQuery(GET_SIDEKICK_ROUTINE_SETTINGS, {
    variables: { id: settingsOf },
    skip: !active || !settingsOf,
    // What a run may do unattended must be the routine as it is now.
    fetchPolicy: "network-only",
    // A retry shows as loading again, not as the old failure.
    notifyOnNetworkStatusChange: true,
  });
  const refetchSettings = settingsQuery.refetch;
  const retryRoutineSettings = React.useCallback(() => {
    void refetchSettings?.().catch(() => {
      // The failure shows through the query's own error state.
    });
  }, [refetchSettings]);

  const caseItems = casesQuery.data?.test_casesPagination?.items as Array<{ id: string; name?: string | null }> | undefined;
  const caseTotal = casesQuery.data?.test_casesPagination?.pageInfo?.itemCount as number | undefined;
  const caseNames = React.useMemo(() => {
    const map = new Map<string, string>();
    for (const item of caseItems ?? []) if (item?.name) map.set(String(item.id), item.name);
    return map;
  }, [caseItems]);

  let emailTrigger: EmailTriggerRef | undefined;
  if (triggerOf) {
    const rows = triggersQuery.data?.workflowTriggers as Array<{ type?: string; config?: unknown }> | null | undefined;
    if (triggersQuery.error) emailTrigger = { status: "failed" };
    else if (triggersQuery.loading || !triggersQuery.data) emailTrigger = { status: "loading" };
    else if (!Array.isArray(rows)) emailTrigger = { status: "failed" };
    else {
      const row = rows.find((r) => r?.type === "email");
      emailTrigger = row ? { status: "found", senders: configSenders(row.config) } : { status: "none" };
    }
  }

  let routineSettings: RoutineSettingsRef | undefined;
  if (settingsOf) {
    const row = settingsQuery.data?.workflow_templateById as { queue?: unknown; auto_approve_tools?: unknown } | null | undefined;
    if (settingsQuery.loading) routineSettings = { status: "loading" };
    else if (settingsQuery.error || !row) routineSettings = { status: "failed" };
    else {
      routineSettings = {
        status: "found",
        autoApprove: row.auto_approve_tools === true,
        queue: typeof row.queue === "string" && row.queue ? row.queue : null,
      };
    }
  }

  return {
    agent: agentId ? nameOf(agentQuery.data?.agentById) : undefined,
    evalSet: evalSetId ? nameOf(evalSetQuery.data?.eval_setById) : undefined,
    routine: routineId ? nameOf(routineQuery.data?.workflow_templateById) : undefined,
    ...(casesOfSet && caseItems
      ? { caseCount: typeof caseTotal === "number" ? caseTotal : caseItems.length, caseNames }
      : {}),
    ...(emailTrigger ? { emailTrigger } : {}),
    ...(routineSettings ? { routineSettings } : {}),
    retryRoutineSettings,
  };
}
