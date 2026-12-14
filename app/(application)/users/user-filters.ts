/**
 * Pure filter composition for the user lists. External accounts (companion
 * server guests and customers of a public agent) live on their own tab, so
 * the two scopes never overlap.
 *
 * The ROLE named `external` draws the line whenever its id is known, which is
 * the rule isExternalUser (lib/rights.ts) and the backend apply. The tabs used
 * to split on `users.type`, but that column is written only by the
 * add-external-user dialog and by self-registration: an account an admin gave
 * the external role by hand kept an empty type and sat among the colleagues
 * on the Users tab. Every account those two paths create carries the role as
 * well, so the role covers them too. An account with `type = external` and a
 * different role is internal by that same rule and belongs on the Users tab.
 *
 * Without the role id (roles not readable, or no such role) the old split on
 * `type` is kept. The filter API has no OR across fields, so "role or type"
 * cannot be asked in one paginated query.
 */

/** Combined filter shape passed to GET_USERS' `[FilterUser]` variable. */
export interface UserFilters {
  email?: string;
  role?: string;
  team?: string;
}

export type UserScope = "internal" | "external";

export function composeUserFilters(
  filters: UserFilters,
  scope: UserScope,
  externalRoleId?: string | null,
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (filters.email && filters.email.trim().length > 0) {
    out.push({ email: { contains: filters.email.trim() } });
  }
  if (scope === "external") {
    out.push(externalRoleId ? { role: { eq: externalRoleId } } : { type: { eq: "external" } });
    return out;
  }
  if (filters.role) out.push({ role: { eq: filters.role } });
  if (filters.team) out.push({ team: { eq: filters.team } });
  out.push({ type: { ne: "api" } });
  // `ne` is null-safe in the backend (IS DISTINCT FROM): accounts without a
  // role stay listed.
  out.push(externalRoleId ? { role: { ne: externalRoleId } } : { type: { ne: "external" } });
  return out;
}
