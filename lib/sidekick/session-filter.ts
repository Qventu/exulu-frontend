/**
 * Keeping the Sidekick's conversations out of the session lists that show
 * sessions across agents (the home screen's recent sessions, a project's
 * sessions, the command palette). They live in the Sidekick panel's own
 * history instead.
 *
 * One decision, shared by every such list: the filter is added only when the
 * config turns the Sidekick on AND names its agent with a UUID. The session
 * `agent` column is a uuid, so any other value in the filter fails the whole
 * query for every user; without a Sidekick, the lists query exactly as they
 * did before it existed.
 *
 * `ne` compiles to `agent IS DISTINCT FROM <id>` on the backend, so sessions
 * with no agent stay in the lists.
 */

/** The slice of the config payload this reads; absent = an older backend. */
export type SidekickConfigSlice =
  | { sidekick?: { enabled?: boolean; agentId?: unknown } | null }
  | null
  | undefined;

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** The Sidekick's agent id when it is on and the id is a UUID, else null. */
export function sidekickSessionAgentId(config: SidekickConfigSlice): string | null {
  const sidekick = config?.sidekick;
  if (sidekick?.enabled !== true) return null;
  const id = sidekick.agentId;
  return typeof id === "string" && UUID.test(id) ? id : null;
}

/** The filter entry that leaves the Sidekick's sessions out, or null for none. */
export function excludeSidekickSessions(
  config: SidekickConfigSlice,
): { agent: { ne: string } } | null {
  const id = sidekickSessionAgentId(config);
  return id ? { agent: { ne: id } } : null;
}
