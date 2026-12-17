"use client";

/**
 * What a Sidekick change card needs to say a proposed change in plain words:
 * the agent as it is now (for "before"), read with the agent editor's own
 * fields query; display names for the tools (sub-agents included), skills
 * and knowledge bases the change refers to, read with the editor's own list
 * queries; and names for the users and roles of an access change, read with
 * the documents the editor's access control (components/rbac.tsx) uses.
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
// The access control's own documents (components/rbac.tsx imports the same).
import { GET_USER_ROLES, GET_USERS_BY_IDS } from "@/queries/queries";

type Named = { id: string; name?: string | null };

type AgentChangeShape = {
  tools?: { enable?: string[]; disable?: string[] };
  skills?: { attach?: string[]; detach?: string[] };
  knowledge?: { contexts?: string[] };
  memory?: { context: string | null };
  knowledge_editor?: unknown;
  access?: { users?: Array<{ id: string | number }>; roles?: unknown };
};

export type AgentChangeRefs = {
  /** The agent as it is now; null for a create, or until it loads. */
  before: Record<string, unknown> | null;
  loading: boolean;
  /**
   * An update's agent could not be read: the query failed, or came back
   * empty (gone, or not readable by this user). Never set for a create.
   */
  failed: boolean;
  /** Reads the agent again after a failure. */
  retry: () => void;
  /**
   * The knowledge bases are still loading for a knowledge base editor change:
   * which stored grants the user can see (and so loses) is known only then.
   */
  contextsLoading: boolean;
  /**
   * The knowledge bases could not be read for a knowledge base editor change:
   * the card cannot tell which current write grants the change removes.
   */
  contextsFailed: boolean;
  /** Reads the knowledge bases again after a failure. */
  retryContexts: () => void;
  names: {
    tools: Map<string, string>;
    skills: Map<string, string>;
    contexts: Map<string, string>;
    users: Map<string, string>;
    roles: Map<string, string>;
  };
};

type Person = { id: string | number; name?: string | null; firstname?: string | null; lastname?: string | null; email?: string | null };

const personName = (u: Person): string =>
  u.name || [u.firstname, u.lastname].filter(Boolean).join(" ") || u.email || "";

/** User ids of a grants list (change or current RBAC), as strings. */
const grantIds = (raw: unknown): string[] =>
  Array.isArray(raw)
    ? raw
        .map((g) => (g && typeof g === "object" ? (g as { id?: unknown }).id : undefined))
        .filter((id) => id != null && id !== "")
        .map(String)
    : [];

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
  const needsContexts =
    !!changes.knowledge?.contexts?.length || !!changes.memory?.context || changes.knowledge_editor !== undefined;
  const needsAccess = changes.access !== undefined;

  const agentQuery = useQuery(GET_AGENT_EDITOR, {
    variables: { id: agentId },
    skip: !active || !agentId,
    // "Before" must be the agent as it is, not as this browser last saw it.
    fetchPolicy: "network-only",
    // A retry shows as loading again, not as the old failure.
    notifyOnNetworkStatusChange: true,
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
    // A retry shows as loading again, not as the old failure.
    notifyOnNetworkStatusChange: true,
  });

  const before = (agentQuery.data?.agentById ?? null) as Record<string, unknown> | null;

  // Everyone the card will name: the change's grants and the current ones.
  const rbac = before?.RBAC as { users?: unknown } | undefined;
  const changeUsers = changes.access?.users;
  const beforeUsers = rbac?.users;
  const userIds = React.useMemo(
    () => [...new Set([...grantIds(changeUsers), ...grantIds(beforeUsers)])].sort(),
    [changeUsers, beforeUsers],
  );
  const usersQuery = useQuery(GET_USERS_BY_IDS, {
    variables: { ids: userIds },
    skip: !active || !needsAccess || userIds.length === 0,
  });
  const rolesQuery = useQuery(GET_USER_ROLES, {
    variables: { page: 1, limit: 100 },
    skip: !active || !needsAccess,
  });
  const userItems = usersQuery.data?.userByIds as Person[] | undefined;
  const roleItems = rolesQuery.data?.rolesPagination?.items as Named[] | undefined;
  const toolItems = toolsQuery.data?.tools?.items as Named[] | undefined;
  const skillItems = skillsQuery.data?.skillsPagination?.items as Named[] | undefined;
  const contextItems = contextsQuery.data?.contexts?.items as Named[] | undefined;

  const names = React.useMemo(() => {
    const tools = new Map<string, string>();
    const skills = new Map<string, string>();
    const contexts = new Map<string, string>();
    const users = new Map<string, string>();
    const roles = new Map<string, string>();
    for (const user of userItems ?? []) {
      const name = personName(user);
      if (name) users.set(String(user.id), name);
    }
    addNames(roles, roleItems);
    // The agent's own entries name what is switched off or detached.
    addNames(tools, namedList(before?.tools));
    addNames(skills, namedList(before?.skills));
    addNames(tools, toolItems);
    addNames(skills, skillItems);
    addNames(contexts, contextItems);
    return { tools, skills, contexts, users, roles };
  }, [before, toolItems, skillItems, contextItems, userItems, roleItems]);

  const asked = active && !!agentId;
  const failed = asked && !agentQuery.loading && (!!agentQuery.error || !before);
  const refetchAgent = agentQuery.refetch;
  const retry = React.useCallback(() => {
    void refetchAgent().catch(() => {
      // The failure shows through the query's own error state.
    });
  }, [refetchAgent]);

  const editorChange = active && changes.knowledge_editor !== undefined;
  const contextsLoading = editorChange && contextsQuery.loading;
  const contextsFailed = editorChange && !contextsQuery.loading && (!!contextsQuery.error || !contextsQuery.data);
  const refetchContexts = contextsQuery.refetch;
  const retryContexts = React.useCallback(() => {
    void refetchContexts().catch(() => {
      // The failure shows through the query's own error state.
    });
  }, [refetchContexts]);

  return { before, loading: agentQuery.loading, failed, retry, contextsLoading, contextsFailed, retryContexts, names };
}
