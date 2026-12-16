/**
 * Who may use the Sidekick — a mirror of the backend's `canUseSidekick`
 * (ee/sidekick/access.ts), used only to decide whether to SHOW it. The backend
 * is the control: its run route refuses everyone this lets through by mistake.
 *
 * `config.sidekick.enabled` stands in for the licence check. The block is
 * absent on an older backend, which reads as disabled.
 */

/** The slice of the signed-in user the rule reads; `UserWithRole` satisfies it. */
export type SidekickUser = {
  /** Scopes the Sidekick's stored panel state per user. */
  id?: number | string;
  super_admin?: boolean;
  /** Set on API-key users; an agents-scoped key may not use the Sidekick. */
  scope_mode?: string | null;
  role?: { name?: string | null; agents?: string | null } | null;
};

export const canUseSidekick = (
  user: SidekickUser | undefined,
  config: { sidekick?: { enabled: boolean } | null },
): boolean =>
  config.sidekick?.enabled === true &&
  !!user &&
  user.scope_mode !== "agents" &&
  user.role?.name !== "external" &&
  (user.super_admin === true || user.role?.agents === "write");
