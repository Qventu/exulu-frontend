/**
 * The connectors an ordinary signed-in person may know about (backend GET /connectors): their names, the
 * reviewed tools an agent can be offered and whether this person has their own connection. The list is read
 * once and kept for a few minutes; while it is missing or failed, callers fall back to what they show today.
 * Mirrors lib/credentials.ts (REST hook, no react-query in this repo).
 */
import * as React from "react";

import { getToken, request } from "@/lib/api/client";

export interface ConnectorTool {
  /** The name the tool has in a conversation: `<connector>_<tool>`, as the part type `tool-<toolName>` carries it. */
  toolName: string;
  name: string;
  /** The reviewed description, never one from the stream. */
  description: string;
  changesData: boolean;
}

export interface ConnectorInfo {
  id: string;
  name: string;
  description: string;
  ready: boolean;
  /** The setup steps still open, by name (address, app_details, first_sign_in, review); empty when ready. */
  waitsFor: string[];
  connected: boolean;
  tools: ConnectorTool[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => typeof v === "object" && v !== null && !Array.isArray(v);

const parseTool = (v: unknown): ConnectorTool | null =>
  isRecord(v) && typeof v.toolName === "string" && v.toolName !== "" && typeof v.name === "string"
    ? { toolName: v.toolName, name: v.name, description: typeof v.description === "string" ? v.description : "", changesData: v.changesData === true }
    : null;

export function parseConnectorsResponse(json: unknown): ConnectorInfo[] {
  if (!isRecord(json) || !Array.isArray(json.connectors)) return [];
  const out: ConnectorInfo[] = [];
  for (const c of json.connectors) {
    if (!isRecord(c) || typeof c.id !== "string" || typeof c.name !== "string") continue;
    out.push({
      id: c.id,
      name: c.name,
      description: typeof c.description === "string" ? c.description : "",
      ready: c.ready === true,
      waitsFor: (Array.isArray(c.waitsFor) ? c.waitsFor : []).filter((w): w is string => typeof w === "string"),
      connected: c.connected === true,
      tools: (Array.isArray(c.tools) ? c.tools : []).map(parseTool).filter((t): t is ConnectorTool => t !== null),
    });
  }
  return out;
}

/** The connector tool a tool part (`tool-<toolName>`) is, or null: not a connector tool, or the list is not there. */
export function connectorToolForPart(
  list: readonly ConnectorInfo[],
  partType: string | undefined,
): { connector: ConnectorInfo; tool: ConnectorTool } | null {
  if (!partType || !partType.startsWith("tool-")) return null;
  const toolName = partType.slice("tool-".length);
  for (const connector of list) {
    const tool = connector.tools.find((t) => t.toolName === toolName);
    if (tool) return { connector, tool };
  }
  return null;
}

/**
 * The connector tool a part asks to approve on the connector card: a connector tool that changes data. A reading
 * connector tool, or another tool that happens to share the name, keeps the generic card.
 */
export function changingConnectorToolForPart(
  list: readonly ConnectorInfo[],
  partType: string | undefined,
): { connector: ConnectorInfo; tool: ConnectorTool } | null {
  const found = connectorToolForPart(list, partType);
  return found?.tool.changesData ? found : null;
}

/**
 * The connector a Connect output is for: the connector the output names, else the `connector` input of the
 * Sidekick's connector tools, else the connector of a connector tool part; null when none is known.
 */
export function connectorNameForConnect(
  part: { type?: string; input?: unknown; output?: unknown },
  list: readonly ConnectorInfo[],
): string | null {
  const output = isRecord(part.output) ? part.output : null;
  const named = output && isRecord(output.connector) ? output.connector.name : undefined;
  if (typeof named === "string" && named.trim()) return named;
  const input = isRecord(part.input) ? part.input.connector : undefined;
  if (part.type?.startsWith("tool-sidekick_connector_") && typeof input === "string" && input.trim()) return input;
  return connectorToolForPart(list, part.type)?.connector.name ?? null;
}

/** A connector's name by id;"Connector 1a2b3c4d" (the word given by the caller) when the list has no entry. */
export function connectorLabel(list: readonly ConnectorInfo[], id: string, word: string): string {
  return list.find((c) => c.id === id)?.name ?? `${word} ${id.slice(0, 8)}`;
}

const TTL_MS = 5 * 60 * 1000;
/**
 * The cache key for a session: a hash of the session token, so the token itself is not kept in this module.
 * A plain 53-bit string hash (cyrb53), not a cryptographic one: crypto.subtle is missing outside secure contexts,
 * and the key only has to tell one signed-in session from the next.
 */
export function connectorsCacheKey(token: string | null | undefined): string | null {
  if (!token) return null;
  let h1 = 0xdeadbeef;
  let h2 = 0x41c6ce57;
  for (let i = 0; i < token.length; i++) {
    const c = token.charCodeAt(i);
    h1 = Math.imul(h1 ^ c, 2654435761);
    h2 = Math.imul(h2 ^ c, 1597334677);
  }
  h1 = Math.imul(h1 ^ (h1 >>> 16), 2246822507) ^ Math.imul(h2 ^ (h2 >>> 13), 3266489909);
  h2 = Math.imul(h2 ^ (h2 >>> 16), 2246822507) ^ Math.imul(h1 ^ (h1 >>> 13), 3266489909);
  return (4294967296 * (2097151 & h2) + (h1 >>> 0)).toString(36);
}

// Keyed by a hash of the session token: `connected` is per person, so a list is never served to the next one signed in.
let cache: { at: number; key: string | null; promise: Promise<ConnectorInfo[]> } | null = null;

export const resetConnectorsCache = (): void => {
  cache = null;
};

/** One request for everyone who asks within the next few minutes (same session); a failure is not kept. */
export async function loadConnectors(): Promise<ConnectorInfo[]> {
  const key = connectorsCacheKey(await getToken().catch(() => null));
  if (cache && cache.key === key && Date.now() - cache.at < TTL_MS) return cache.promise;
  const promise = request("/connectors", "GET").then(parseConnectorsResponse);
  const entry = { at: Date.now(), key, promise };
  cache = entry;
  promise.catch(() => {
    if (cache === entry) cache = null;
  });
  return promise;
}

/** Whether an agent has at least one connector row in its tools (an array, or the JSON text of one). */
export function agentHasConnector(agent: { tools?: unknown } | null | undefined): boolean {
  let rows: unknown = agent?.tools;
  if (typeof rows === "string") {
    try {
      rows = JSON.parse(rows);
    } catch {
      return false;
    }
  }
  return Array.isArray(rows) && rows.some((r) => isRecord(r) && r.type === "connector");
}

/**
 * An agent's rows without its connector rows. A connector is not a tool the chat can switch off: the backend reads
 * it back with an empty name and never honours `disabledTools` for connector tools, so a switch would mislead.
 */
export function withoutConnectorRows<T>(rows: readonly T[] | null | undefined): T[] {
  return (rows ?? []).filter((r) => !(isRecord(r) && r.type === "connector"));
}

export type ConnectorsStatus ="loading" | "ready" | "failed";
export interface ConnectorsState {
  list: readonly ConnectorInfo[];
  status: ConnectorsStatus;
}

/** Without a provider (public pages, tests) there is nothing to wait for: ready, no connectors. */
export const ConnectorsContext = React.createContext<ConnectorsState>({ list: [], status: "ready" });

const NONE: readonly ConnectorInfo[] = [];

/**
 * The list, once `enabled`. `status` is loading until the first answer and failed after an error; the last good
 * list is kept when a later request fails. A change of `retryKey` asks again (the cache still answers within its window).
 * Not enabled (guests): ready with no connectors.
 */
export function useConnectors(enabled: boolean, retryKey: string | number = 0): ConnectorsState {
  const [state, setState] = React.useState<{ list: readonly ConnectorInfo[] | null; failed: boolean }>({ list: null, failed: false });
  React.useEffect(() => {
    if (!enabled) return;
    let cancelled = false;
    loadConnectors().then(
      (list) => {
        if (!cancelled) setState({ list, failed: false });
      },
      () => {
        if (!cancelled) setState((prev) => ({ list: prev.list, failed: true }));
      },
    );
    return () => {
      cancelled = true;
    };
  }, [enabled, retryKey]);
  return React.useMemo<ConnectorsState>(() => {
    if (!enabled) return { list: NONE, status: "ready" };
    if (state.list) return { list: state.list, status: "ready" };
    return { list: NONE, status: state.failed ? "failed" : "loading" };
  }, [enabled, state]);
}

/**
 * The tools of a connector's stored list, as the review card shows them (backend GET /connectors/review-list,
 * super admins only). Returned as received: the card's own module reads it (connector-card-data.ts). Never
 * cached: a review must show the list as it is stored now.
 */
export async function loadConnectorReviewList(connector: string): Promise<unknown> {
  return request(`/connectors/review-list?connector=${encodeURIComponent(connector)}`, "GET");
}
