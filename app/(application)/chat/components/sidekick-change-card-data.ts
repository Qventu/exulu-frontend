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
  RBAC?: { users?: Grant[] | null; roles?: Grant[] | null } | null;
  guest_access?: boolean | null;
  guest_auth_mode?: string | null;
};

/**
 * Display names for ids the change refers to; a missing id shows as itself.
 * `tools` also holds sub-agents (the tools catalogue lists them, category
 * "agents").
 */
export type ChangeNames = {
  tools?: Map<string, string>;
  skills?: Map<string, string>;
  contexts?: Map<string, string>;
  users?: Map<string, string>;
  roles?: Map<string, string>;
};

/** A translator bound to a namespace (next-intl's `t`, loosely typed). */
export type Tr = (key: string, values?: Record<string, string | number>) => string;

export type ChangeLine = {
  /** The AgentChanges key (sub-keyed, e.g. "tools.enable"). */
  id: string;
  label: string;
  after: string;
  /** Known only for an update, once the current agent has loaded. */
  before?: string;
  /** Instructions and the welcome message: shown as text blocks. */
  long?: boolean;
  /** Set when `after` was shortened: the whole value, shown on request. */
  full?: string;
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

/** Any value as text: strings as they are, everything else as compact JSON. */
export const formatValue = (v: unknown): string => {
  if (typeof v === "string") return v;
  if (v === undefined) return "";
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/** Longer raw values are shortened in the row; the whole value stays reachable. */
export const MAX_RAW_VALUE = 160;

const rawLine = (id: string, value: unknown): ChangeLine => {
  const full = formatValue(value);
  return full.length > MAX_RAW_VALUE
    ? { id, label: id, after: `${full.slice(0, MAX_RAW_VALUE)}…`, full }
    : { id, label: id, after: full };
};

const entries = (record: Record<string, unknown>): string =>
  Object.entries(record).map(([k, v]) => `${k}: ${formatValue(v)}`).join(", ");

const nameList = (ids: string[], names: Map<string, string> | undefined): string =>
  ids.map((id) => names?.get(id) || id).join(", ");

const grantList = (grants: Grant[], names: Map<string, string> | undefined, sidekick: Tr, emptyKey: string): string =>
  grants.length === 0
    ? sidekick(emptyKey)
    : grants
        .map((g) => sidekick("change.grant", { name: names?.get(String(g.id)) || String(g.id), right: sidekick(g.rights === "write" ? "change.rightWrite" : "change.rightRead") }))
        .join(", ");

function modeSummary(mode: string | null | undefined, agents: Tr, sidekick: Tr): string {
  switch (mode) {
    case "private":
      return agents("editor.access.summaryPrivate");
    case "public":
      return agents("editor.access.summaryPublic");
    case "users":
      return sidekick("change.modeUsers");
    case "roles":
      return sidekick("change.modeRoles");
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
 * One line per changed setting, in the order the editor shows them, then a
 * raw line for every key the card does not know. `before` is the current
 * agent for an update (undefined for a create or until it loads).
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
  // Every path a line below speaks for. Whatever is left (a key the card does
  // not know, or a value of an unexpected shape) gets a raw line at the end:
  // nothing in a change may be approved unseen.
  const covered = new Set<string>();
  const cover = (...paths: string[]) => paths.forEach((path) => covered.add(path));
  const list = (v: unknown): string[] | null =>
    Array.isArray(v) && v.every((x) => typeof x === "string") ? v : null;

  for (const key of ["name", "description", "category", "model"] as const) {
    if (typeof changes[key] !== "string") continue;
    cover(key);
    push({ id: key, label: label(key), after: str(changes[key]) || sidekick("change.empty"), ...(before ? { before: str(before[key]) || sidekick("change.empty") } : {}) });
  }
  for (const key of ["instructions", "welcomemessage"] as const) {
    if (typeof changes[key] !== "string") continue;
    cover(key);
    push({ id: key, label: label(key), long: true, after: str(changes[key]), ...(before ? { before: str(before[key]) } : {}) });
  }
  if (typeof changes.sandbox_enabled === "boolean") {
    cover("sandbox_enabled");
    push({ id: "sandbox_enabled", label: label("sandbox_enabled"), after: onOff(changes.sandbox_enabled), ...(before ? { before: onOff(before.sandbox_enabled) } : {}) });
  }
  if (typeof changes.max_tool_steps === "number") {
    cover("max_tool_steps");
    push({ id: "max_tool_steps", label: label("max_tool_steps"), after: str(changes.max_tool_steps), ...(before ? { before: str(before.max_tool_steps ?? 0) } : {}) });
  }

  // A known group of the wrong shape is left whole to the raw lines below.
  const group = (key: "tools" | "skills" | "knowledge" | "memory" | "access" | "guest_access") => {
    const value: unknown = changes[key];
    if (!isRecord(value)) return null;
    cover(key);
    return value;
  };
  const idLines = (
    key: "tools" | "skills",
    subs: Array<[string, string, Map<string, string> | undefined]>,
  ) => {
    const value = group(key);
    if (!value) return;
    for (const [sub, labelKey, map] of subs) {
      const ids = list(value[sub]);
      if (!ids) continue;
      cover(`${key}.${sub}`);
      if (ids.length) push({ id: `${key}.${sub}`, label: sidekick(labelKey), after: nameList(ids, map) });
    }
  };
  idLines("tools", [["enable", "change.toolsOn", names.tools], ["disable", "change.toolsOff", names.tools]]);
  idLines("skills", [["attach", "change.skillsAttach", names.skills], ["detach", "change.skillsDetach", names.skills]]);

  const knowledge = (group("knowledge") ?? {}) as NonNullable<AgentChanges["knowledge"]>;
  const contexts = list(knowledge.contexts);
  if (contexts) {
    cover("knowledge.contexts");
    push({ id: "knowledge.contexts", label: agents("editor.knowledge.summary.editSources"), after: nameList(contexts, names.contexts) });
  }
  if (Array.isArray(knowledge.glossary) && knowledge.glossary.every(isRecord)) {
    cover("knowledge.glossary");
    push({
      id: "knowledge.glossary",
      label: agents("editor.knowledge.wizard.vocabulary.glossaryTitle"),
      after: knowledge.glossary.length
        ? sidekick("change.glossary", { count: knowledge.glossary.length, terms: knowledge.glossary.map((g) => str(g.term)).join(", ") })
        : sidekick("change.glossaryEmpty"),
    });
  }
  if (isRecord(knowledge.settings)) {
    cover("knowledge.settings");
    if (Object.keys(knowledge.settings).length) push({ id: "knowledge.settings", label: sidekick("change.searchSettings"), after: entries(knowledge.settings) });
  }

  const memory = group("memory") as AgentChanges["memory"] | null;
  if (memory) {
    const memoryName = (id: string | null | undefined) =>
      id ? names.contexts?.get(id) || id : sidekick("change.off");
    if (memory.context === null || typeof memory.context === "string") {
      cover("memory.context");
      push({
        id: "memory",
        label: label("memory"),
        after: memoryName(memory.context),
        ...(before ? { before: memoryName(before.memory) } : {}),
      });
    }
    if (isRecord(memory.config)) {
      cover("memory.config");
      if (Object.keys(memory.config).length) push({ id: "memory.config", label: sidekick("change.memorySettings"), after: entries(memory.config) });
    }
  }

  const a = group("access") as AgentChanges["access"] | null;
  if (a && typeof a.rights_mode === "string") {
    cover("access.rights_mode");
    const beforeUsers = before?.RBAC?.users ?? null;
    const beforeRoles = before?.RBAC?.roles ?? null;
    push({
      id: "access",
      label: label("access"),
      after: modeSummary(a.rights_mode, agents, sidekick),
      ...(before ? { before: modeSummary(before.rights_mode, agents, sidekick) } : {}),
    });
    // Who gets in, and with which right: every grant, by name. A list the
    // change leaves out is kept as it is, and said so.
    const grants = (
      kind: "users" | "roles",
      given: Grant[] | undefined,
      current: Grant[] | null,
      shown: boolean,
    ) => {
      if (given) cover(`access.${kind}`);
      if (!given && !shown) return;
      const emptyKey = kind === "users" ? "change.noUsers" : "change.noRoles";
      const after = given
        ? grantList(given, names[kind], sidekick, emptyKey)
        : current
          ? sidekick("change.grantsKept", { list: grantList(current, names[kind], sidekick, emptyKey) })
          : sidekick("change.grantsKeptUnknown");
      push({
        id: `access.${kind}`,
        label: sidekick(kind === "users" ? "change.usersWithAccess" : "change.rolesWithAccess"),
        after,
        ...(given && current ? { before: grantList(current, names[kind], sidekick, emptyKey) } : {}),
      });
    };
    const grantArray = (v: unknown): Grant[] | undefined =>
      Array.isArray(v) && v.every((x) => isRecord(x) && x.id != null) ? (v as Grant[]) : undefined;
    grants("users", grantArray(a.users), beforeUsers, a.rights_mode === "users");
    grants("roles", grantArray(a.roles), beforeRoles, a.rights_mode === "roles");
  }

  const g = group("guest_access") as AgentChanges["guest_access"] | null;
  if (g && typeof g.enabled === "boolean") {
    cover("guest_access.enabled");
    if (typeof g.mode === "string") cover("guest_access.mode");
    push({
      id: "guest_access",
      label: label("guest_access"),
      after: guestSummary(g.enabled, g.mode, agents, sidekick),
      ...(before ? { before: guestSummary(!!before.guest_access, before.guest_auth_mode, agents, sidekick) } : {}),
    });
  }

  // Everything no line above speaks for: raw key, raw value.
  for (const [key, value] of Object.entries(changes as Record<string, unknown>)) {
    if (value === undefined) continue;
    if (!covered.has(key)) {
      push(rawLine(key, value));
      continue;
    }
    if (!isRecord(value)) continue;
    for (const [sub, subValue] of Object.entries(value)) {
      if (subValue !== undefined && !covered.has(`${key}.${sub}`)) push(rawLine(`${key}.${sub}`, subValue));
    }
  }

  return lines;
}
