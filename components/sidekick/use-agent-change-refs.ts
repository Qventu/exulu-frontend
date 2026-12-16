"use client";

/**
 * What a Sidekick change card needs to say a proposed change in plain words:
 * the agent as it is now (for "before"), read with the agent editor's own
 * fields query, and display names for the tools, skills and knowledge bases
 * the change refers to, read with the editor's own list queries.
 *
 * Lives here, not beside the card: chat/ may not import the agents feature
 * (eslint feature isolation), and components/sidekick is where the Sidekick
 * reaches into both. Every query is skipped unless the card is awaiting a
 * decision and the change needs it.
 */

import { useQuery } from "@apollo/client";
import * as React from "react";

import {
  GET_AGENT_EDITOR,
  GET_CONTEXTS_EDITOR,
  GET_SKILLS_EDITOR,
  GET_TOOLS_EDITOR,
} from "@/app/(application)/agents/edit/[id]/queries";

type Named = { id: string; name?: string | null };

type AgentChangeShape = {
  tools?: { enable?: string[]; disable?: string[] };
  skills?: { attach?: string[]; detach?: string[] };
  knowledge?: { contexts?: string[] };
  memory?: { context: string | null };
};

export type AgentChangeRefs = {
  /** The agent as it is now; null for a create, or until it loads. */
  before: Record<string, unknown> | null;
  loading: boolean;
  names: {
    tools: Map<string, string>;
    skills: Map<string, string>;
    contexts: Map<string, string>;
  };
};

/** The agent's tools / skills columns: JSON, possibly stringified. */
function namedList(raw: unknown): Named[] {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return [];
    }
  }
  return Array.isArray(list)
    ? list.filter((x): x is Named => !!x && typeof x === "object" && typeof (x as Named).id === "string")
    : [];
}

function addNames(map: Map<string, string>, items: Named[] | null | undefined) {
  for (const item of items ?? []) if (item.name && !map.has(item.id)) map.set(item.id, item.name);
}

export function useAgentChangeRefs({
  agentId,
  changes,
  active,
}: {
  /** "" for a create. */
  agentId: string;
  changes: AgentChangeShape;
  /** Only a card awaiting a decision fetches anything. */
  active: boolean;
}): AgentChangeRefs {
  const needsTools = !!changes.tools?.enable?.length;
  const needsSkills = !!changes.skills?.attach?.length;
  const needsContexts = !!changes.knowledge?.contexts?.length || !!changes.memory?.context;

  const agentQuery = useQuery(GET_AGENT_EDITOR, {
    variables: { id: agentId },
    skip: !active || !agentId,
    // "Before" must be the agent as it is, not as this browser last saw it.
    fetchPolicy: "network-only",
  });
  const toolsQuery = useQuery(GET_TOOLS_EDITOR, {
    variables: { limit: 500, page: 0 },
    skip: !active || !needsTools,
  });
  const skillsQuery = useQuery(GET_SKILLS_EDITOR, {
    variables: { page: 1, limit: 100 },
    skip: !active || !needsSkills,
  });
  const contextsQuery = useQuery(GET_CONTEXTS_EDITOR, {
    skip: !active || !needsContexts,
  });

  const before = (agentQuery.data?.agentById ?? null) as Record<string, unknown> | null;
  const toolItems = toolsQuery.data?.tools?.items as Named[] | undefined;
  const skillItems = skillsQuery.data?.skillsPagination?.items as Named[] | undefined;
  const contextItems = contextsQuery.data?.contexts?.items as Named[] | undefined;

  const names = React.useMemo(() => {
    const tools = new Map<string, string>();
    const skills = new Map<string, string>();
    const contexts = new Map<string, string>();
    // The agent's own entries name what is switched off or detached.
    addNames(tools, namedList(before?.tools));
    addNames(skills, namedList(before?.skills));
    addNames(tools, toolItems);
    addNames(skills, skillItems);
    addNames(contexts, contextItems);
    return { tools, skills, contexts };
  }, [before, toolItems, skillItems, contextItems]);

  return { before, loading: agentQuery.loading, names };
}
