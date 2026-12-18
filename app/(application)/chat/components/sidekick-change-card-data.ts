/**
 * Pure helpers for the Sidekick change card (sidekick-change-card.tsx): which
 * parts it owns, what the tool input asks for, what the tool returned, and
 * the plain-language lines the approval card shows. The shapes mirror the
 * backend (ee/sidekick/agent-changes.ts `AgentChanges`, agent-tools.ts
 * `SidekickChangeOutput`); no React, no fetch.
 */
import { readStoredKbEditor, type KbGrant } from "@/lib/sidekick/kb-editor-config";
import {
  SIDEKICK_AGENT_CREATE_PART,
  SIDEKICK_AGENT_UPDATE_PART,
} from "@/lib/sidekick/tool-names";
import type { SidekickChangeOutput } from "@/lib/sidekick/types";
import { webSearchProviderLabel, type WebSearchProviderId } from "@/lib/web-search-providers";

import { formatValue, MAX_RAW_VALUE, rawValue } from "./sidekick-card-lines";

export const SIDEKICK_CHANGE_PART_TYPES = {
  create: SIDEKICK_AGENT_CREATE_PART,
  update: SIDEKICK_AGENT_UPDATE_PART,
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
  feedback?: boolean;
  max_tool_steps?: number;
  tools?: { enable?: string[]; disable?: string[]; web_search?: { provider?: WebSearchProviderId; variable: string } };
  skills?: { attach?: string[]; detach?: string[] };
  /** Connector names (or ids); `tools` omitted means every reviewed tool. */
  connectors?: { attach?: Array<{ id: string; tools?: string[] }>; detach?: string[] };
  knowledge?: {
    contexts?: string[];
    glossary?: Array<{ term: string; meaning: string }>;
    settings?: Record<string, unknown>;
  };
  memory?: { context: string | null; config?: Record<string, unknown> };
  knowledge_editor?: { contexts: Record<string, KbGrant>; skip_approval?: boolean };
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

/** Mirrors the backend's touchesUnattendedWrite: always asks again. */
export const touchesUnattendedWrite = (changes: AgentChanges): boolean =>
  isRecord(changes.knowledge_editor) && changes.knowledge_editor.skip_approval === true;

/**
 * Mirrors the backend's grantsKnowledgeWrite: a change that grants create or
 * update on any knowledge base always asks again (on an agent that already
 * writes without asking, a new grant extends unattended writing).
 */
export const grantsKnowledgeWrite = (changes: AgentChanges): boolean => {
  const contexts = isRecord(changes.knowledge_editor) ? changes.knowledge_editor.contexts : undefined;
  return isRecord(contexts) && Object.values(contexts).some((p) => isRecord(p) && (p.create === true || p.update === true));
};

/**
 * "Allow for this chat" exists only for an update that leaves access alone
 * and gives the agent no knowledge base writing (the backend asks again for
 * those anyway). A change that only removes write access keeps it.
 */
export const offersAllowForChat = (request: SidekickChangeRequest): boolean =>
  request.kind === "update" &&
  !!request.agentId &&
  !touchesAccess(request.changes) &&
  !touchesUnattendedWrite(request.changes) &&
  !grantsKnowledgeWrite(request.changes);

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

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/**
 * The id of the agent a create made before its remaining changes failed,
 * read from the backend's `sidekick_error` text, or null. Matched against the
 * exact sentence the backend writes (agent-tools.ts, `partial`) with the
 * name the request asked for, and only a UUID (agent ids are uuids) counts.
 */
export function partialCreateAgentId(result: string, name: unknown): string | null {
  if (typeof name !== "string" || !name) return null;
  const prefix = `Agent "${name}" was created (id `;
  const suffix = "), but the remaining changes were not applied: ";
  if (!result.startsWith(prefix)) return null;
  const end = result.indexOf(suffix, prefix.length);
  if (end < 0) return null;
  const id = result.slice(prefix.length, end);
  return UUID.test(id) ? id : null;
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
  feedback?: boolean | null;
  max_tool_steps?: number | null;
  memory?: string | null;
  rights_mode?: string | null;
  RBAC?: { users?: Grant[] | null; roles?: Grant[] | null } | null;
  guest_access?: boolean | null;
  guest_auth_mode?: string | null;
  /** The tools column: JSON, possibly stringified. */
  tools?: unknown;
};

/** The knowledge search tool the backend adds for a knowledge change. */
export const KNOWLEDGE_SEARCH_TOOL = "agentic_context_search";

/** Whether the agent's tools column holds an entry with this id. */
function hasTool(raw: unknown, id: string): boolean {
  let list = raw;
  if (typeof raw === "string") {
    try {
      list = JSON.parse(raw);
    } catch {
      return false;
    }
  }
  return Array.isArray(list) && list.some((t) => isRecord(t) && t.id === id);
}

/**
 * Display names for ids the change refers to; a missing id shows as itself.
 * `tools` also holds sub-agents (the tools catalogue lists them, category
 * "agents").
 */
export type ChangeNames = {
  tools?: Map<string, string>;
  skills?: Map<string, string>;
  /** Connector id → name; a change usually names connectors by name already. */
  connectors?: Map<string, string>;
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
  /** A warning about the change (`after` is its text), shown apart from the rows. */
  warning?: boolean;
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
  feedback: "editor.chatExperience.feedbackLabel",
  max_tool_steps: "editor.chatExperience.maxToolStepsLabel",
  tools: "editor.tools.tools",
  skills: "editor.tools.skills",
  connectors: "editor.tools.connectors",
  knowledge: "editor.sections.knowledge",
  memory: "editor.knowledge.memoryTitle",
  access: "editor.sections.access",
  guest_access: "editor.sections.guestAccess",
};

/** Changed keys the editor has no section label for (sidekick namespace). */
const SIDEKICK_LABEL_KEYS: Record<string, string> = {
  knowledge_editor: "change.kbEditor",
};

/** The `changed` list of a finished change, in the editor's words. */
export const changedLabels = (changed: string[], agents: Tr, sidekick: Tr): string[] =>
  changed.map((key) =>
    CHANGE_LABEL_KEYS[key] ? agents(CHANGE_LABEL_KEYS[key]) : SIDEKICK_LABEL_KEYS[key] ? sidekick(SIDEKICK_LABEL_KEYS[key]) : key,
  );

const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

export { formatValue, MAX_RAW_VALUE };

const rawLine = (id: string, value: unknown): ChangeLine => {
  const { text, full } = rawValue(value);
  return full !== undefined ? { id, label: id, after: text, full } : { id, label: id, after: text };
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

/**
 * The editor's guest modes: the tool's "email" is the editor's "regular"
 * (Login). A change that omits the mode keeps the stored one, "regular" when
 * none is stored (backend applyAgentChanges), so callers pass that in.
 */
function guestSummary(enabled: boolean, mode: string | null | undefined, agents: Tr, sidekick: Tr): string {
  if (!enabled) return sidekick("change.off");
  // The editor's label and its one-line meaning ("Anyone with the link…").
  const key =
    mode === "public"
      ? "modePublic"
      : mode === "email" || mode === "regular"
        ? "modeLogin"
        : mode === "password"
          ? "modePassword"
          : null;
  return key
    ? sidekick("change.onWithModeHint", {
        mode: agents(`editor.guestAccess.${key}`),
        hint: agents(`editor.guestAccess.${key}Hint`),
      })
    : sidekick("change.on");
}

export type DescribeOptions = {
  /** Default "update". A create starts from the backend's new agent. */
  kind?: SidekickChangeKind;
  /** The signed-in user: on a create, the backend grants them write access. */
  creatorId?: string | number | null;
};

/** Stands for the creator in a create's grants when their id is unknown. */
const CREATOR = "\u0000creator";

/**
 * One line per changed setting, in the order the editor shows them, then a
 * raw line for every key the card does not know. `before` is the current
 * agent for an update (undefined for a create or until it loads).
 *
 * A create says what the backend's create does (ee/sidekick/agent-tools.ts):
 * the agent starts private with the creator's write grant, which the backend
 * also keeps in any user grants the change sets; the other settings are then
 * applied to that new agent.
 */
export function describeChanges(
  changes: AgentChanges,
  tr: { agents: Tr; sidekick: Tr },
  before?: AgentBefore | null,
  names: ChangeNames = {},
  options: DescribeOptions = {},
): ChangeLine[] {
  const { agents, sidekick } = tr;
  const creating = options.kind === "create";
  const creatorId = options.creatorId != null && options.creatorId !== "" ? String(options.creatorId) : CREATOR;
  // What the follow-up step of a create applies the changes to.
  const base: AgentBefore | null | undefined = creating
    ? { rights_mode: "private", RBAC: { users: [{ id: creatorId, rights: "write" }], roles: [] }, guest_access: false, guest_auth_mode: null, tools: [] }
    : before;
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
  if (typeof changes.feedback === "boolean") {
    cover("feedback");
    push({ id: "feedback", label: label("feedback"), after: onOff(changes.feedback), ...(before ? { before: onOff(before.feedback) } : {}) });
  }
  if (typeof changes.max_tool_steps === "number") {
    cover("max_tool_steps");
    push({ id: "max_tool_steps", label: label("max_tool_steps"), after: str(changes.max_tool_steps), ...(before ? { before: str(before.max_tool_steps ?? 0) } : {}) });
  }

  // A known group of the wrong shape is left whole to the raw lines below.
  const group = (key: "tools" | "skills" | "connectors" | "knowledge" | "knowledge_editor" | "memory" | "access" | "guest_access") => {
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
  // The web search tool's provider and the name of its key (the provider left
  // out keeps the agent's own). Other shapes stay raw lines below.
  const webSearch = isRecord(changes.tools) ? changes.tools.web_search : undefined;
  if (isRecord(webSearch) && typeof webSearch.variable === "string") {
    const provider = webSearch.provider === undefined ? null : webSearchProviderLabel(webSearch.provider);
    if (webSearch.provider === undefined || provider) {
      cover("tools.web_search");
      if (provider) push({ id: "tools.web_search.provider", label: sidekick("change.webSearchProvider"), after: provider });
      push({ id: "tools.web_search.variable", label: sidekick("change.webSearchKey"), after: webSearch.variable });
    }
  }
  idLines("skills", [["attach", "change.skillsAttach", names.skills], ["detach", "change.skillsDetach", names.skills]]);

  // Connectors: each one switched on, with the tools when the change names a subset; each one switched off.
  const connectors = group("connectors");
  if (connectors) {
    const connectorName = (ref: string) => names.connectors?.get(ref) || ref;
    const attach = connectors.attach;
    const attachValid =
      Array.isArray(attach) &&
      attach.every((a) => isRecord(a) && typeof a.id === "string" && (a.tools === undefined || list(a.tools) !== null));
    if (attachValid) {
      cover("connectors.attach");
      const items = attach as Array<{ id: string; tools?: string[] }>;
      if (items.length) {
        push({
          id: "connectors.attach",
          label: sidekick("change.connectorsAttach"),
          after: items
            .map((a) =>
              a.tools
                ? sidekick("change.connectorSomeTools", { name: connectorName(a.id), tools: a.tools.join(", ") || sidekick("change.empty") })
                : sidekick("change.connectorAllTools", { name: connectorName(a.id) }),
            )
            .join(", "),
        });
      }
    }
    const detach = list(connectors.detach);
    if (detach) {
      cover("connectors.detach");
      if (detach.length) push({ id: "connectors.detach", label: sidekick("change.connectorsDetach"), after: detach.map(connectorName).join(", ") });
    }
  }

  const knowledge = (group("knowledge") ?? {}) as NonNullable<AgentChanges["knowledge"]>;
  const contexts = list(knowledge.contexts);
  if (contexts) {
    cover("knowledge.contexts");
    // The backend switches the listed bases on and every other base the
    // user can see off (bases they cannot see are left as they are).
    push({
      id: "knowledge.contexts",
      label: agents("editor.knowledge.summary.editSources"),
      after: sidekick("change.contextsOnly", { list: nameList(contexts, names.contexts) }),
    });
  }
  const glossary = Array.isArray(knowledge.glossary) && knowledge.glossary.every(isRecord) ? knowledge.glossary : null;
  if (glossary) {
    cover("knowledge.glossary");
    // The backend replaces the glossary with this list: every term is shown.
    push({
      id: "knowledge.glossary",
      label: agents("editor.knowledge.wizard.vocabulary.glossaryTitle"),
      long: glossary.length > 0,
      after: glossary.length
        ? [
            sidekick("change.glossaryReplace", { count: glossary.length }),
            ...glossary.map((g) => sidekick("change.glossaryTerm", { term: str(g.term), meaning: str(g.meaning) })),
          ].join("\n")
        : sidekick("change.glossaryEmpty"),
    });
  }
  const settings = isRecord(knowledge.settings) ? knowledge.settings : null;
  if (settings) {
    cover("knowledge.settings");
    if (Object.keys(settings).length) push({ id: "knowledge.settings", label: sidekick("change.searchSettings"), after: entries(settings) });
  }
  // Any of the three writes the knowledge search tool, which the backend
  // adds to an agent that does not have it yet (a new agent never does).
  // Unknown until the current agent has loaded, so said only then.
  const writesSearch = !!contexts?.length || !!glossary || (!!settings && Object.keys(settings).length > 0);
  const enablesSearch = !!list(changes.tools?.enable)?.includes(KNOWLEDGE_SEARCH_TOOL);
  if (writesSearch && !enablesSearch && base && !hasTool(base.tools, KNOWLEDGE_SEARCH_TOOL)) {
    push({ id: "knowledge.search", label: sidekick("change.knowledgeSearch"), after: sidekick("change.knowledgeSearchAdded") });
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
        // Detaching also clears the memory settings; a `config` sent with it
        // is not applied (backend applyAgentChanges).
        after: memory.context === null ? sidekick("change.memoryDetach") : memoryName(memory.context),
        ...(before ? { before: memoryName(before.memory) } : {}),
      });
      if (memory.context === null) cover("memory.config");
    }
    if (isRecord(memory.config) && memory.context !== null) {
      cover("memory.config");
      if (Object.keys(memory.config).length) push({ id: "memory.config", label: sidekick("change.memorySettings"), after: entries(memory.config) });
    }
  }

  const editor = group("knowledge_editor");
  if (editor) {
    // The stored setting: what "removed" and the warning compare against.
    // On a create it is the new agent's (none); on an update unknown until
    // the current agent has loaded.
    const stored = base ? readStoredKbEditor(base.tools) : null;
    const grantText = (g: KbGrant | undefined) =>
      sidekick(
        g?.create && g.update ? "change.kbCreateUpdate" : g?.create ? "change.kbCreateOnly" : g?.update ? "change.kbUpdateOnly" : "change.kbNoAccess",
      );
    const baseLine = (id: string, after: string) =>
      push({
        id: `knowledge_editor.${id}`,
        label: sidekick("change.kbWritesTo", { name: names.contexts?.get(id) || id }),
        after,
        ...(before && stored ? { before: grantText(stored.grants[id]) } : {}),
      });
    const contexts = editor.contexts;
    const valid =
      isRecord(contexts) &&
      Object.values(contexts).every((p) => isRecord(p) && typeof p.create === "boolean" && typeof p.update === "boolean");
    if (valid) {
      cover("knowledge_editor.contexts");
      const requested = contexts as Record<string, KbGrant>;
      // What this change sets for the bases it names. The backend keeps
      // grants on bases the user cannot see, so nothing here claims these
      // are the only ones.
      for (const [id, grant] of Object.entries(requested)) {
        const on = grant.create || grant.update;
        baseLine(id, on ? grantText(grant) : stored?.grants[id] ? sidekick("change.kbRemoved") : grantText(undefined));
      }
      // A stored base the user can see (the card has its name) that the
      // change leaves out loses its access too (backend applyKnowledgeEditor).
      for (const id of Object.keys(stored?.grants ?? {})) {
        if (!Object.hasOwn(requested, id) && names.contexts?.has(id)) baseLine(id, sidekick("change.kbRemoved"));
      }
    }
    const skip = typeof editor.skip_approval === "boolean" ? editor.skip_approval : undefined;
    if (skip !== undefined) {
      cover("knowledge_editor.skip_approval");
      push({
        id: "knowledge_editor.skip_approval",
        label: agents("editor.knowledge.editing.skipApprovalTitle"),
        after: onOff(skip),
        ...(before && stored ? { before: onOff(stored.skipApproval) } : {}),
      });
    }
    // Unattended writing: switched on now, or already on and this change
    // grants a right the agent did not have.
    const grantsMore =
      valid &&
      Object.entries(contexts as Record<string, KbGrant>).some(([id, g]) => {
        const had = stored?.grants[id];
        return (g.create && !had?.create) || (g.update && !had?.update);
      });
    if (skip === true || (skip === undefined && !!stored?.skipApproval && grantsMore)) {
      push({ id: "knowledge_editor.warning", label: "", after: sidekick("change.kbUnattendedWarning"), warning: true });
    }
    // The backend adds the editor to an agent that does not have it yet.
    if (stored && !stored.present) {
      push({ id: "knowledge_editor.added", label: sidekick("change.kbEditor"), after: sidekick("change.knowledgeSearchAdded") });
    }
  }

  const a = group("access") as AgentChanges["access"] | null;
  if (a && typeof a.rights_mode === "string") {
    cover("access.rights_mode");
    const beforeUsers = base?.RBAC?.users ?? null;
    const beforeRoles = base?.RBAC?.roles ?? null;
    const userNames = new Map(names.users);
    if (creating) userNames.set(creatorId, sidekick("change.you"));
    push({
      id: "access",
      label: label("access"),
      after: modeSummary(a.rights_mode, agents, sidekick),
      ...(before ? { before: modeSummary(before.rights_mode, agents, sidekick) } : {}),
    });
    // Who gets in, and with which right: every grant, by name. A list the
    // change leaves out is kept as it is, and said so; on a create there is
    // nothing to keep, so it is the new agent's own list: the creator's
    // write grant, which the backend also adds to any user list given.
    const grants = (
      kind: "users" | "roles",
      given: Grant[] | undefined,
      current: Grant[] | null,
      shown: boolean,
    ) => {
      if (given) cover(`access.${kind}`);
      if (!given && !shown) return;
      const emptyKey = kind === "users" ? "change.noUsers" : "change.noRoles";
      const map = kind === "users" ? userNames : names.roles;
      const applied =
        given && creating && kind === "users"
          ? [...given.filter((g) => String(g.id) !== creatorId), { id: creatorId, rights: "write" as const }]
          : given;
      const after = applied
        ? grantList(applied, map, sidekick, emptyKey)
        : creating
          ? grantList(current ?? [], map, sidekick, emptyKey)
          : current
            ? sidekick("change.grantsKept", { list: grantList(current, map, sidekick, emptyKey) })
            : sidekick("change.grantsKeptUnknown");
      push({
        id: `access.${kind}`,
        label: sidekick(kind === "users" ? "change.usersWithAccess" : "change.rolesWithAccess"),
        after,
        ...(applied && current && !creating ? { before: grantList(current, map, sidekick, emptyKey) } : {}),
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
    // Without a mode the backend applies the stored one ("regular", the
    // signed-in mode, when none is stored or on a new agent). Unknown on an
    // update until the current agent has loaded.
    const mode = typeof g.mode === "string" ? g.mode : base ? base.guest_auth_mode || "regular" : undefined;
    push({
      id: "guest_access",
      label: label("guest_access"),
      after: guestSummary(g.enabled, mode, agents, sidekick),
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
