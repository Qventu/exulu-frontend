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

/** A connector's name by id; "Connector 1a2b3c4d" (the word given by the caller) when the list has no entry. */
export function connectorLabel(list: readonly ConnectorInfo[], id: string, word: string): string {
  return list.find((c) => c.id === id)?.name ?? `${word} ${id.slice(0, 8)}`;
}

const TTL_MS = 5 * 60 * 1000;
// Keyed by the session token: `connected` is per person, so a list is never served to the next one signed in.
let cache: { at: number; key: string | null; promise: Promise<ConnectorInfo[]> } | null = null;

export const resetConnectorsCache = (): void => {
  cache = null;
};

/** One request for everyone who asks within the next few minutes (same session); a failure is not kept. */
export async function loadConnectors(): Promise<ConnectorInfo[]> {
  const key = await getToken().catch(() => null);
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
