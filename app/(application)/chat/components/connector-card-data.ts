/**
 * Pure helpers for the connector cards (connector-approval.tsx): which parts
 * they own, the host list the propose card shows and sends, the rows of the
 * review card, and what the three tools return. No React except the context
 * that carries the tool lists seen earlier in the chat.
 */
import * as React from "react";

export const CONNECTOR_CARD_TOOLS = {
  propose: "sidekick_connector_propose",
  review: "sidekick_connector_review",
  remove: "sidekick_connector_remove",
} as const;

export type ConnectorCardKind = keyof typeof CONNECTOR_CARD_TOOLS;
export type ConnectorChoice = "reads" | "changes" | "off";
export const CONNECTOR_CHOICES: readonly ConnectorChoice[] = ["reads", "changes", "off"];

const KIND_BY_PART = new Map<string, ConnectorCardKind>(
  (Object.entries(CONNECTOR_CARD_TOOLS) as Array<[ConnectorCardKind, string]>).map(([kind, id]) => [`tool-${id}`, kind]),
);

export const connectorCardKind = (part: { type?: string } | null | undefined): ConnectorCardKind | null =>
  (part?.type && KIND_BY_PART.get(part.type)) || null;

/** True for the three tools that ask on a card of their own. */
export const isConnectorCardPart = (part: { type?: string } | null | undefined): boolean => connectorCardKind(part) !== null;

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);
const str = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : String(v));

export const connectorInput = (part: { input?: unknown }): Record<string, unknown> => (isRecord(part.input) ? part.input : {});

/**
 * The hosts the propose card shows: the host of the address, then each host the call names.
 * The decision sends exactly this list; an entry is never added, dropped or re-cased
 * (only an exact repeat is shown once).
 */
export function proposeHosts(input: Record<string, unknown>): { address: string; contact: string | null; signIn: string[]; all: string[] } {
  const address = str(input.url).trim();
  let contact: string | null = null;
  try {
    contact = new URL(address).hostname.toLowerCase() || null;
  } catch {
    contact = null;
  }
  const named = Array.isArray(input.hosts) ? input.hosts.filter((h): h is string => typeof h === "string" && h.trim() !== "") : [];
  const signIn: string[] = [];
  for (const h of named) if (h !== contact && !signIn.includes(h)) signIn.push(h);
  return { address, contact, signIn, all: [...(contact ? [contact] : []), ...signIn] };
}

// ---------------------------------------------------------------------------
// The tool lists seen earlier in the chat
// ---------------------------------------------------------------------------

/** One top-level input of a tool, exactly as the agent's model is offered it. */
export type ConnectorToolInput = { name: string; type: string; required: boolean; description: string };

export type ConnectorToolDefinition = {
  description: string;
  readOnlyHint?: boolean;
  state: "new" | "reviewed" | "changed";
  fingerprint: string;
  /** The saved setting of a tool that was reviewed; null when it was not. */
  setting: ConnectorChoice | null;
  /** The description was longer than the list carries. */
  descriptionTruncated?: boolean;
  /** The top-level inputs the list carries (the first 40). */
  inputs: ConnectorToolInput[];
  /** The tool has more top-level inputs than the list carries. */
  inputsTruncated?: boolean;
};
/** One tool list: where it came from and the definitions it showed. */
export type ConnectorSnapshot = {
  source: "live" | "stored";
  /** When another person stored it (ISO time). Never who: the card does not show an id. */
  storedAt?: string;
  tools: ReadonlyMap<string, ConnectorToolDefinition>;
};
/** Connector name (lower-case) → the latest list seen. */
export type ConnectorSnapshots = ReadonlyMap<string, ConnectorSnapshot>;

const EMPTY: ConnectorSnapshots = new Map();

/** The review call carries only names and fingerprints; the card finds the definitions here. */
export const ConnectorToolsContext = React.createContext<ConnectorSnapshots>(EMPTY);

type Msg = { role?: unknown; parts?: unknown };

const readInputs = (v: unknown): ConnectorToolInput[] =>
  (Array.isArray(v) ? v : [])
    .filter(isRecord)
    .filter((i) => typeof i.name === "string")
    .map((i) => ({ name: str(i.name), type: str(i.type), required: i.required === true, description: str(i.description) }));

const asOutput = (value: unknown): Record<string, unknown> | null => {
  let v = value;
  if (typeof v === "string") {
    try {
      v = JSON.parse(v);
    } catch {
      return null;
    }
  }
  return isRecord(v) ? v : null;
};

/**
 * What the tool-list calls of the conversation returned, as one string (a stable memo key:
 * it only changes when a list does). The latest list of a connector replaces the earlier one whole: a tool the
 * provider removed is not reviewable any more, and the source and date are that list's.
 */
export function connectorSnapshotKey(messages: readonly Msg[] | null | undefined): string {
  // Maps throughout: a provider's tool may be named "__proto__".
  const byConnector = new Map<string, { source: "live" | "stored"; storedAt?: string; tools: Map<string, ConnectorToolDefinition> }>();
  for (const message of messages ?? []) {
    if (message?.role !== "assistant" || !Array.isArray(message.parts)) continue;
    for (const p of message.parts as unknown[]) {
      if (!isRecord(p) || p.type !== "tool-sidekick_connector_tools" || p.state !== "output-available" || p.preliminary === true) continue;
      const out = asOutput(p.output);
      if (!out || out.type !== "sidekick_connector_tools" || !isRecord(out.connector) || !Array.isArray(out.tools)) continue;
      const name = str(out.connector.name).toLowerCase();
      if (!name) continue;
      const stored = out.source === "stored";
      const entry = {
        source: stored ? ("stored" as const) : ("live" as const),
        storedAt: stored && typeof out.storedAt === "string" ? out.storedAt : undefined,
        tools: new Map<string, ConnectorToolDefinition>(),
      };
      byConnector.set(name, entry);
      for (const t of out.tools) {
        if (!isRecord(t) || typeof t.name !== "string" || typeof t.fingerprint !== "string") continue;
        entry.tools.set(t.name, {
          description: str(t.description),
          ...(typeof t.readOnlyHint === "boolean" ? { readOnlyHint: t.readOnlyHint } : {}),
          state: t.state === "changed" || t.state === "reviewed" ? t.state : "new",
          fingerprint: t.fingerprint,
          setting: CONNECTOR_CHOICES.includes(t.setting as ConnectorChoice) ? (t.setting as ConnectorChoice) : null,
          ...(t.descriptionTruncated === true ? { descriptionTruncated: true } : {}),
          inputs: readInputs(t.inputs),
          ...(t.inputsTruncated === true ? { inputsTruncated: true } : {}),
        });
      }
    }
  }
  if (byConnector.size === 0) return "";
  return JSON.stringify([...byConnector].map(([name, e]) => [name, e.source, e.storedAt ?? null, [...e.tools]]));
}

export function readConnectorSnapshots(key: string): ConnectorSnapshots {
  if (!key) return EMPTY;
  try {
    const parsed = JSON.parse(key) as Array<[string, "live" | "stored", string | null, Array<[string, ConnectorToolDefinition]>]>;
    return new Map(
      parsed.map(([name, source, storedAt, tools]) => [name, { source, ...(storedAt ? { storedAt } : {}), tools: new Map(tools) }] as const),
    );
  } catch {
    return EMPTY;
  }
}

export type ReviewRow = {
  name: string;
  fingerprint: string;
  /** The definition the card shows; null when the chat no longer holds the one the call names. */
  shown: ConnectorToolDefinition | null;
  /**
   * The saved setting of a reviewed tool; else (a new tool, or one the provider changed since its review: the old
   * setting was for another definition) Reads when the server says the tool only reads, otherwise Changes data.
   */
  initial: ConnectorChoice;
};

/** One row per tool the call names, in the order it names them. */
export function reviewRows(input: Record<string, unknown>, snapshots: ConnectorSnapshots): ReviewRow[] {
  const fingerprints = isRecord(input.fingerprints) ? input.fingerprints : {};
  const tools = snapshots.get(str(input.connector).toLowerCase())?.tools;
  return Object.entries(fingerprints)
    .filter((e): e is [string, string] => typeof e[1] === "string")
    .map(([name, fingerprint]) => {
      const found = tools?.get(name);
      const shown = found && found.fingerprint === fingerprint ? found : null;
      const hint: ConnectorChoice = shown?.readOnlyHint === true ? "reads" : "changes";
      const saved = shown?.state === "reviewed" ? shown.setting : null;
      return { name, fingerprint, shown, initial: saved ?? hint };
    });
}

/** A finished call of the app details tool with its own result (not an error): shown as a result card. */
export const isConnectorAppResultPart = (part: unknown): boolean =>
  (part as { type?: unknown } | null)?.type === "tool-sidekick_connector_app" && readConnectorOutput(part)?.type === "sidekick_connector_app";

// ---------------------------------------------------------------------------
// What the tools return
// ---------------------------------------------------------------------------

export type ConnectorWait = "address" | "app_details" | "first_sign_in" | "review";

export type ConnectorCardOutput =
  | {
      type: "sidekick_connector_propose";
      name: string;
      /** "unknown": a state this card does not know (a newer server); the card says nothing about it. */
      state: "saved_waiting" | "needs_address" | "set_up" | "no_sign_in" | "unknown";
      /** The extra host that still needs approval. */
      host?: string;
      /** The host of the sign-in page (shown only, never approved). */
      signInHost?: string;
      /** The address to enter when creating the app at the provider. */
      redirectAddress?: string;
      waitsFor: ConnectorWait[];
      result: string;
    }
  | { type: "sidekick_connector_app"; name: string; redirectAddress?: string; waitsFor: ConnectorWait[]; result: string }
  | { type: "sidekick_connector_review"; name: string; pinned: Array<{ name: string; choice: ConnectorChoice }>; waitsFor: ConnectorWait[]; result: string }
  | { type: "sidekick_connector_remove"; name: string; result: string }
  | { type: "sidekick_changed_meanwhile" | "sidekick_no_access" | "sidekick_error"; result: string };

const WAITS: readonly string[] = ["address", "app_details", "first_sign_in", "review"];
const waits = (v: unknown): ConnectorWait[] => (Array.isArray(v) ? v.filter((w): w is ConnectorWait => typeof w === "string" && WAITS.includes(w)) : []);
const nameOf = (v: unknown): string => (isRecord(v) ? str(v.name) : "");

/** The call's final output, or null while there is none or when it is not one of ours. */
export function readConnectorOutput(part: unknown): ConnectorCardOutput | null {
  const p = part as { state?: unknown; preliminary?: unknown; output?: unknown } | null;
  if (!p || p.state !== "output-available" || p.preliminary === true) return null;
  const o = asOutput(p.output);
  if (!o) return null;
  const result = str(o.result);
  switch (o.type) {
    case "sidekick_connector_propose": {
      const states = ["saved_waiting", "needs_address", "set_up", "no_sign_in"] as const;
      const state = states.find((s) => s === o.state) ?? "unknown";
      return {
        type: o.type,
        name: nameOf(o.connector),
        state,
        ...(str(o.host) ? { host: str(o.host) } : {}),
        ...(str(o.signInHost) ? { signInHost: str(o.signInHost) } : {}),
        ...(str(o.redirectAddress) ? { redirectAddress: str(o.redirectAddress) } : {}),
        waitsFor: waits(o.waitsFor),
        result,
      };
    }
    case "sidekick_connector_app":
      return {
        type: o.type,
        name: nameOf(o.connector),
        ...(str(o.redirectAddress) ? { redirectAddress: str(o.redirectAddress) } : {}),
        waitsFor: waits(o.waitsFor),
        result,
      };
    case "sidekick_connector_review": {
      const pinned = (Array.isArray(o.pinned) ? o.pinned : [])
        .filter(isRecord)
        .filter((x) => typeof x.name === "string" && CONNECTOR_CHOICES.includes(x.choice as ConnectorChoice))
        .map((x) => ({ name: str(x.name), choice: x.choice as ConnectorChoice }));
      return { type: o.type, name: nameOf(o.connector), pinned, waitsFor: waits(o.waitsFor), result };
    }
    case "sidekick_connector_remove":
      return { type: o.type, name: nameOf(o.connector), result };
    case "sidekick_changed_meanwhile":
    case "sidekick_no_access":
    case "sidekick_error":
      return { type: o.type, result };
    default:
      return null;
  }
}
