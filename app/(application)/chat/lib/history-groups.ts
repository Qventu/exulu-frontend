import type { AgentSession } from "@/types/models/agent-session";

export const RECENTS_LIMIT = 20;
type Row = Pick<AgentSession, "id" | "title">;

export function historyGroups<T extends Row>(sessions: T[], pins: T[], search: string) {
  const needle = search.trim().toLowerCase();
  const matches = (chat: T) => !needle || (chat.title || "").toLowerCase().includes(needle);
  const pinnedIds = new Set(pins.map((row) => row.id));
  const pinned = pins.filter(matches);
  const recents = sessions
    .filter((row) => !pinnedIds.has(row.id) && matches(row))
    .slice(0, RECENTS_LIMIT);
  return [
    { key: "pinned" as const, rows: pinned },
    { key: "recents" as const, rows: recents },
  ].filter((group) => group.rows.length > 0);
}
