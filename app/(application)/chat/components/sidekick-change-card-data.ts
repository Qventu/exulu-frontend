/**
 * Pure helpers for the Sidekick change card (sidekick-change-card.tsx): which
 * parts it owns, what the tool input asks for, what the tool returned, and
 * the plain-language lines the approval card shows. The shapes mirror the
 * backend (ee/sidekick/agent-changes.ts `AgentChanges`, agent-tools.ts
 * `SidekickChangeOutput`); no React, no fetch.
 */
import type { SidekickChangeOutput } from "@/lib/sidekick/types";

export const SIDEKICK_CHANGE_PART_TYPES = {
  create: "tool-sidekick_agent_create",
  update: "tool-sidekick_agent_update",
} as const;

export type SidekickChangeKind = keyof typeof SIDEKICK_CHANGE_PART_TYPES;

type Grant = { id: string; rights: "read" | "write" };

/** AgentChanges, as the model sent it (validated by the backend, not here). */
export type AgentChanges = {
  name?: string;
  description?: string;
  category?: string;
  instructions?: string;
  welcomemessage?: string;
  model?: string;
  sandbox_enabled?: boolean;
  max_tool_steps?: number;
  tools?: { enable?: string[]; disable?: string[] };
  skills?: { attach?: string[]; detach?: string[] };
  knowledge?: {
    contexts?: string[];
    glossary?: Array<{ term: string; meaning: string }>;
    settings?: Record<string, unknown>;
  };
  memory?: { context: string | null; config?: Record<string, unknown> };
  access?: { rights_mode: "private" | "users" | "roles" | "public"; users?: Grant[]; roles?: Grant[] };
  guest_access?: { enabled: boolean; mode?: "public" | "email" };
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

export function sidekickChangeKind(part: { type?: string } | null | undefined): SidekickChangeKind | null {
  if (part?.type === SIDEKICK_CHANGE_PART_TYPES.create) return "create";
  if (part?.type === SIDEKICK_CHANGE_PART_TYPES.update) return "update";
  return null;
}

export const isSidekickChangePart = (part: { type?: string } | null | undefined): boolean =>
  sidekickChangeKind(part) !== null;

export type SidekickChangeRequest = {
  kind: SidekickChangeKind;
  /** update only; "" while the input streams. */
  agentId: string;
  changes: AgentChanges;
};

export function readChangeRequest(part: { type?: string; input?: unknown }): SidekickChangeRequest | null {
  const kind = sidekickChangeKind(part);
  if (!kind) return null;
  const input = isRecord(part.input) ? part.input : {};
  return {
    kind,
    agentId: kind === "update" && typeof input.agentId === "string" ? input.agentId : "",
    changes: (isRecord(input.changes) ? input.changes : {}) as AgentChanges,
  };
}

/** Mirrors the backend's touchesAccess: access changes always ask again. */
export const touchesAccess = (changes: AgentChanges): boolean =>
  changes.access !== undefined || changes.guest_access !== undefined;

/** "Allow for this chat" exists only for an update that leaves access alone. */
export const offersAllowForChat = (request: SidekickChangeRequest): boolean =>
  request.kind === "update" && !!request.agentId && !touchesAccess(request.changes);

/** The tool's output, or null when there is none yet or it is not ours. */
export function readChangeOutput(output: unknown): SidekickChangeOutput | null {
  let value = output;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (!isRecord(value) || typeof value.type !== "string") return null;
  switch (value.type) {
    case "sidekick_changed": {
      const resource = isRecord(value.resource) ? value.resource : {};
      return {
        type: "sidekick_changed",
        action: value.action === "created" ? "created" : "updated",
        resource: { type: "agent", id: String(resource.id ?? ""), label: String(resource.label ?? "") },
        changed: Array.isArray(value.changed) ? value.changed.map(String) : [],
        result: String(value.result ?? ""),
      };
    }
    case "sidekick_blocked_unsaved": {
      const resource = isRecord(value.resource) ? value.resource : {};
      return {
        type: "sidekick_blocked_unsaved",
        resource: { type: String(resource.type ?? ""), id: String(resource.id ?? "") },
        result: String(value.result ?? ""),
      };
    }
    case "sidekick_no_access":
    case "sidekick_error":
      return { type: value.type, result: String(value.result ?? "") };
    default:
      return null;
  }
}

/* ---------------------------------------------------------------------------
 * Plain-language lines
 * ------------------------------------------------------------------------- */

/** The agent as the editor's fields query returns it (only what we read). */
export type AgentBefore = {
  name?: string | null;
  description?: string | null;
  category?: string | null;
  instructions?: string | null;
  welcomemessage?: string | null;
  model?: string | null;
  sandbox_enabled?: boolean | null;
  max_tool_steps?: number | null;
  memory?: string | null;
  rights_mode?: string | null;
  RBAC?: { users?: unknown[] | null; roles?: unknown[] | null } | null;
  guest_access?: boolean | null;
  guest_auth_mode?: string | null;
};

/** Display names for ids the change refers to; a missing id shows as itself. */
export type ChangeNames = {
  tools?: Map<string, string>;
  skills?: Map<string, string>;
  contexts?: Map<string, string>;
};

/** A translator bound to a namespace (next-intl's `t`, loosely typed). */
export type Tr = (key: string, values?: Record<string, string | number>) => string;

export type ChangeLine = {
  /** The AgentChanges key (sub-keyed for tools/skills/knowledge). */
  id: string;
  label: string;
  after: string;
  /** Known only for an update, once the current agent has loaded. */
  before?: string;
  /** Instructions and the welcome message: shown as text blocks. */
  long?: boolean;
};

/** The editor's label for each top-level change key (agents namespace). */
export const CHANGE_LABEL_KEYS: Record<string, string> = {
  name: "editor.basics.nameLabel",
  description: "editor.basics.descriptionLabel",
  category: "editor.basics.categoryLabel",
  instructions: "editor.instructions.customLabel",
  welcomemessage: "editor.chatExperience.welcomeLabel",
  model: "editor.basics.modelLabel",
  sandbox_enabled: "editor.chatExperience.sandboxLabel",
  max_tool_steps: "editor.chatExperience.maxToolStepsLabel",
  tools: "editor.tools.tools",
  skills: "editor.tools.skills",
  knowledge: "editor.sections.knowledge",
  memory: "editor.knowledge.memoryTitle",
  access: "editor.sections.access",
  guest_access: "editor.sections.guestAccess",
};

/** The `changed` list of a finished change, in the editor's words. */
export const changedLabels = (changed: string[], agents: Tr): string[] =>
  changed.map((key) => (CHANGE_LABEL_KEYS[key] ? agents(CHANGE_LABEL_KEYS[key]) : key));

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

const nameList = (ids: string[], names: Map<string, string> | undefined): string =>
  ids.map((id) => names?.get(id) || id).join(", ");

function accessSummary(
  mode: string | null | undefined,
  usersCount: number | null,
  rolesCount: number | null,
  agents: Tr,
  sidekick: Tr,
): string {
  switch (mode) {
    case "private":
      return agents("editor.access.summaryPrivate");
    case "public":
      return agents("editor.access.summaryPublic");
    case "users":
      return usersCount === null
        ? sidekick("change.sharedWithUsers")
        : agents("editor.access.summaryUsers", { count: usersCount });
    case "roles":
      return rolesCount === null
        ? sidekick("change.sharedWithRoles")
        : agents("editor.access.summaryRoles", { count: rolesCount });
    default:
      return str(mode);
  }
}

/** The editor's guest modes: the tool's "email" is the editor's "regular" (Login). */
function guestSummary(enabled: boolean, mode: string | null | undefined, agents: Tr, sidekick: Tr): string {
  if (!enabled) return sidekick("change.off");
  const label =
    mode === "public"
      ? agents("editor.guestAccess.modePublic")
      : mode === "email" || mode === "regular"
        ? agents("editor.guestAccess.modeLogin")
        : mode === "password"
          ? agents("editor.guestAccess.modePassword")
          : "";
  return label ? sidekick("change.onWithMode", { mode: label }) : sidekick("change.on");
}

/**
 * One line per changed setting, in the order the editor shows them. `before`
 * is the current agent for an update (undefined for a create or until it
 * loads).
 */
export function describeChanges(
  changes: AgentChanges,
  tr: { agents: Tr; sidekick: Tr },
  before?: AgentBefore | null,
  names: ChangeNames = {},
): ChangeLine[] {
  const { agents, sidekick } = tr;
  const lines: ChangeLine[] = [];
  const label = (key: string) => agents(CHANGE_LABEL_KEYS[key]);
  const onOff = (v: unknown) => sidekick(v ? "change.on" : "change.off");
  const push = (line: ChangeLine) => lines.push(line);

  for (const key of ["name", "description", "category", "model"] as const) {
    if (changes[key] === undefined) continue;
    push({ id: key, label: label(key), after: str(changes[key]) || sidekick("change.empty"), ...(before ? { before: str(before[key]) || sidekick("change.empty") } : {}) });
  }
  for (const key of ["instructions", "welcomemessage"] as const) {
    if (changes[key] === undefined) continue;
    push({ id: key, label: label(key), long: true, after: str(changes[key]), ...(before ? { before: str(before[key]) } : {}) });
  }
  if (changes.sandbox_enabled !== undefined) {
    push({ id: "sandbox_enabled", label: label("sandbox_enabled"), after: onOff(changes.sandbox_enabled), ...(before ? { before: onOff(before.sandbox_enabled) } : {}) });
  }
  if (changes.max_tool_steps !== undefined) {
    push({ id: "max_tool_steps", label: label("max_tool_steps"), after: str(changes.max_tool_steps), ...(before ? { before: str(before.max_tool_steps ?? 0) } : {}) });
  }

  const tools = changes.tools ?? {};
  if (tools.enable?.length) push({ id: "tools.enable", label: sidekick("change.toolsOn"), after: nameList(tools.enable, names.tools) });
  if (tools.disable?.length) push({ id: "tools.disable", label: sidekick("change.toolsOff"), after: nameList(tools.disable, names.tools) });

  const skills = changes.skills ?? {};
  if (skills.attach?.length) push({ id: "skills.attach", label: sidekick("change.skillsAttach"), after: nameList(skills.attach, names.skills) });
  if (skills.detach?.length) push({ id: "skills.detach", label: sidekick("change.skillsDetach"), after: nameList(skills.detach, names.skills) });

  const knowledge = changes.knowledge ?? {};
  if (knowledge.contexts) push({ id: "knowledge.contexts", label: agents("editor.knowledge.summary.editSources"), after: nameList(knowledge.contexts, names.contexts) });
  if (knowledge.glossary) {
    push({
      id: "knowledge.glossary",
      label: agents("editor.knowledge.wizard.vocabulary.glossaryTitle"),
      after: knowledge.glossary.length
        ? sidekick("change.glossary", { count: knowledge.glossary.length, terms: knowledge.glossary.map((g) => g.term).join(", ") })
        : sidekick("change.glossaryEmpty"),
    });
  }
  if (knowledge.settings && Object.keys(knowledge.settings).length) {
    push({
      id: "knowledge.settings",
      label: sidekick("change.searchSettings"),
      after: Object.entries(knowledge.settings).map(([k, v]) => `${k}: ${str(v)}`).join(", "),
    });
  }

  if (changes.memory) {
    const memoryName = (id: string | null | undefined) =>
      id ? names.contexts?.get(id) || id : sidekick("change.off");
    push({
      id: "memory",
      label: label("memory"),
      after: changes.memory.config && Object.keys(changes.memory.config).length
        ? sidekick("change.memoryWithSettings", { memory: memoryName(changes.memory.context) })
        : memoryName(changes.memory.context),
      ...(before ? { before: memoryName(before.memory) } : {}),
    });
  }

  if (changes.access) {
    const a = changes.access;
    const beforeUsers = before?.RBAC?.users?.length ?? null;
    const beforeRoles = before?.RBAC?.roles?.length ?? null;
    push({
      id: "access",
      label: label("access"),
      after: accessSummary(a.rights_mode, a.users ? a.users.length : beforeUsers, a.roles ? a.roles.length : beforeRoles, agents, sidekick),
      ...(before ? { before: accessSummary(before.rights_mode, beforeUsers, beforeRoles, agents, sidekick) } : {}),
    });
  }

  if (changes.guest_access) {
    const g = changes.guest_access;
    push({
      id: "guest_access",
      label: label("guest_access"),
      after: guestSummary(g.enabled, g.mode, agents, sidekick),
      ...(before ? { before: guestSummary(!!before.guest_access, before.guest_auth_mode, agents, sidekick) } : {}),
    });
  }

  return lines;
}
