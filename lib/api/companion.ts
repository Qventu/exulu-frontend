/**
 * REST client for the companion server's admin endpoints (super admin only).
 * Client-safe: no environment access. The companion key lives server-side only.
 */
import { request } from "@/lib/api/client";

export type CompanionStatus =
  | { state: "not_configured" }
  | { state: "unreachable"; host: string; checkedAt: string }
  | { state: "no_tunnel"; host: string; version: string; checkedAt: string }
  | { state: "connected"; host: string; version: string; checkedAt: string };

export interface ReleasedTeam {
  id: string;
  name: string;
  users: number;
}

export interface ReleasedArtifact {
  name: string;
  teams: ReleasedTeam[];
}

const isRecord = (v: unknown): v is Record<string, unknown> => !!v && typeof v === "object";
const isString = (v: unknown): v is string => typeof v === "string";

export function parseCompanionStatus(json: unknown): CompanionStatus {
  if (isRecord(json)) {
    if (json.state === "not_configured") return { state: "not_configured" };
    if (json.state === "unreachable" && isString(json.host) && isString(json.checkedAt)) {
      return { state: "unreachable", host: json.host, checkedAt: json.checkedAt };
    }
    if (
      (json.state === "no_tunnel" || json.state === "connected") &&
      isString(json.host) &&
      isString(json.version) &&
      isString(json.checkedAt)
    ) {
      return { state: json.state, host: json.host, version: json.version, checkedAt: json.checkedAt };
    }
  }
  throw new Error("Unexpected companion status.");
}

export function parseReleased(json: unknown): ReleasedArtifact[] {
  if (!isRecord(json) || !Array.isArray(json.items)) return [];
  const out: ReleasedArtifact[] = [];
  for (const item of json.items) {
    if (!isRecord(item) || !isString(item.name) || !Array.isArray(item.teams)) continue;
    const teams: ReleasedTeam[] = [];
    for (const t of item.teams) {
      if (isRecord(t) && isString(t.id) && isString(t.name) && typeof t.users === "number") {
        teams.push({ id: t.id, name: t.name, users: t.users });
      }
    }
    out.push({ name: item.name, teams });
  }
  return out;
}

export function externalArtifactUrl(host: string, name: string): string {
  return `https://${host}/artifacts/${encodeURIComponent(name)}`;
}

/** Team id -> names of the released shares granted to it, sorted. */
export function releasedByTeam(items: ReleasedArtifact[]): Map<string, string[]> {
  const map = new Map<string, string[]>();
  for (const item of items) {
    for (const team of item.teams) {
      const names = map.get(team.id) ?? [];
      names.push(item.name);
      map.set(team.id, names);
    }
  }
  for (const names of map.values()) names.sort();
  return map;
}

export const companionApi = {
  status: async (refresh = false): Promise<CompanionStatus> =>
    parseCompanionStatus(await request(refresh ? "/companion/status?refresh=1" : "/companion/status", "GET")),
  released: async (): Promise<ReleasedArtifact[]> =>
    parseReleased(await request("/companion/released", "GET")),
};
