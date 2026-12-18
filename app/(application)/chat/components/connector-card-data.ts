/**
 * Pure helpers for the connector cards (connector-approval.tsx): which parts
 * they own, the host list the propose card shows and sends, the rows of the
 * review card, and what the three tools return. No React.
 */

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
// The tool list the review card loads
// ---------------------------------------------------------------------------

/** One top-level input of a tool, exactly as the agent's model is offered it. */
export type ConnectorToolInput = { name: string; type: string; required: boolean; description: string };

export type ConnectorToolDefinition = {
  name: string;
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

/**
 * A connector's stored tool list. The card loads it from the server itself (lib/connectors.ts
 * loadConnectorReviewList): the model's call names the connector only, because the definitions of a
 * large server do not fit into a tool result.
 */
export type ConnectorReviewList = {
  /** Read with this person's own account; false when another person stored it. Never who. */
  own: boolean;
  /** When it was stored (ISO time); null when no list was stored yet. */
  storedAt: string | null;
  tools: ConnectorToolDefinition[];
};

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

/** Reads the server's answer; null when it is not a list (the card then offers to try again). */
export function parseReviewList(json: unknown): ConnectorReviewList | null {
  if (!isRecord(json) || json.ok !== true || !Array.isArray(json.tools)) return null;
  const tools: ConnectorToolDefinition[] = [];
  const seen = new Set<string>();
  for (const t of json.tools) {
    if (!isRecord(t) || typeof t.name !== "string" || t.name === "" || typeof t.fingerprint !== "string" || seen.has(t.name)) continue;
    seen.add(t.name);
    tools.push({
      name: t.name,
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
  return { own: json.own === true, storedAt: typeof json.storedAt === "string" ? json.storedAt : null, tools };
}

export type ReviewRow = {
  name: string;
  fingerprint: string;
  /** The definition the card shows. */
  shown: ConnectorToolDefinition;
  /**
   * The saved setting of a reviewed tool; else (a new tool, or one the provider changed since its review: the old
   * setting was for another definition) Reads when the server says the tool only reads, otherwise Changes data.
   */
  initial: ConnectorChoice;
};

/** One row per tool of the list, in the list's order. */
export function reviewRows(list: ConnectorReviewList | null): ReviewRow[] {
  return (list?.tools ?? []).map((shown) => {
    const hint: ConnectorChoice = shown.readOnlyHint === true ? "reads" : "changes";
    const saved = shown.state === "reviewed" ? shown.setting : null;
    return { name: shown.name, fingerprint: shown.fingerprint, shown, initial: saved ?? hint };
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
