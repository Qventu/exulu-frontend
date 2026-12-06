/**
 * Pure filter composition for the user lists. External accounts (companion
 * server guests) live on their own tab, so the two scopes never overlap.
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
): Array<Record<string, unknown>> {
  const out: Array<Record<string, unknown>> = [];
  if (filters.email && filters.email.trim().length > 0) {
    out.push({ email: { contains: filters.email.trim() } });
  }
  if (scope === "external") {
    out.push({ type: { eq: "external" } });
    return out;
  }
  if (filters.role) out.push({ role: { eq: filters.role } });
  if (filters.team) out.push({ team: { eq: filters.team } });
  out.push({ type: { ne: "api" } });
  out.push({ type: { ne: "external" } });
  return out;
}
