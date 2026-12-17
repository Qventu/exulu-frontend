"use client";

/**
 * Names for the ids an eval or routine tool call refers to (the Sidekick's op
 * card): the agent, read with the query the agent change card uses; the test
 * set and the routine, read with their screens' own by-id queries. A name
 * that is loading or cannot be read stays undefined and the card shows the
 * raw id; nothing waits on these lookups (the ids are on the card).
 *
 * Lives here, not beside the card: chat/ may not import the agents or
 * workflows features (eslint feature isolation). Every query is skipped
 * unless the card is awaiting a decision and the call names that id.
 */

import { useQuery } from "@apollo/client";

import { GET_AGENT_EDITOR } from "@/app/(application)/agents/edit/[id]/queries";
import { GET_WORKFLOW_TEMPLATE_BY_ID } from "@/app/(application)/workflows/queries";
import { GET_EVAL_SET_BY_ID } from "@/queries/queries";

export type OpRefIds = { agentId?: string; evalSetId?: string; routineId?: string };
export type OpRefNames = { agent?: string; evalSet?: string; routine?: string };

const nameOf = (item: unknown): string | undefined => {
  const name = (item as { name?: unknown } | null | undefined)?.name;
  return typeof name === "string" && name ? name : undefined;
};

export function useOpRefs({ agentId, evalSetId, routineId, active }: OpRefIds & { active: boolean }): OpRefNames {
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
  return {
    agent: agentId ? nameOf(agentQuery.data?.agentById) : undefined,
    evalSet: evalSetId ? nameOf(evalSetQuery.data?.eval_setById) : undefined,
    routine: routineId ? nameOf(routineQuery.data?.workflow_templateById) : undefined,
  };
}
