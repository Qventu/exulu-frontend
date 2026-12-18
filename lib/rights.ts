// Shared RBAC predicates, extracted from the buildNavigation logic in
// components/shell/main-nav.tsx (codebase-structure §4 Wave 0 #7).
//
// This is the single source of truth for "who can see what" — consumed today by
// the sidebar, and in Phase 1 by the shell (nav-config/route guards/command
// palette) and the Home dashboard's RBAC widgets, so nav and Home never disagree
// (navigation.md §3, pages/dashboard.md).
//
// Pure module: no JSX, no React, no framework imports.

import type { UserRole } from "@/types/models/user-role";

/** Role areas that carry a read/write right (the gateable keys of UserRole). */
export type RightArea =
  | "agents"
  | "knowledge"
  | "workflows"
  | "variables"
  | "users"
  | "api"
  | "evals"
  | "budget_management";

export type RightLevel = "read" | "write";

/** The minimal user shape the predicates need (UserContext's user satisfies it). */
export interface RightsUser {
  super_admin: boolean;
  role?: UserRole | null;
}

/**
 * Declarative requirement, matching navigation.md §1.2 notation:
 * - "all"          → every authenticated user
 * - "super_admin"  → SA only
 * - "elevated"     → SA or any non-null role right
 * - { area, level: "write" } → SA || role.area === "write"        (role.x:w)
 * - { area, level: "read" }  → SA || role.area ∈ {read, write}    (role.x:r+)
 */
export type Requirement =
  | "all"
  | "super_admin"
  | "elevated"
  | { area: RightArea; level: RightLevel };

/**
 * The role areas that make an account "elevated" (navigation.md §1.2).
 * Exported for consumers that need to iterate the rights matrix (tests,
 * Home's RBAC widgets).
 */
export const RIGHT_AREAS: readonly RightArea[] = [
  "agents",
  "knowledge",
  "workflows",
  "variables",
  "users",
  "api",
  "evals",
  "budget_management",
];

/**
 * True when the role grants at least `level` on `area`.
 * "read" is satisfied by read OR write; "write" only by write.
 * No super-admin bypass here — use `can()` for user-level checks.
 */
export function hasRight(
  role: UserRole | null | undefined,
  area: RightArea,
  level: RightLevel
): boolean {
  const granted = role?.[area];
  if (level === "write") return granted === "write";
  return granted === "read" || granted === "write";
}

/**
 * May call the model gateway directly. Deliberately outside RIGHT_AREAS: an
 * inference-only role must not count as elevated. Only `true` allows.
 */
export function hasInference(user: RightsUser): boolean {
  return user.super_admin || user.role?.inference === true;
}

/** SA or any non-null role right (navigation.md "elevated"). */
export function isElevated(user: RightsUser): boolean {
  if (user.super_admin) return true;
  return RIGHT_AREAS.some((area) => hasRight(user.role, area, "read"));
}

/**
 * The role name that marks an account as belonging outside the organisation.
 * Seeded by the backend and used there as the same gate (`resolve-max-steps`,
 * `external-rate-limit`), so the two halves of the product agree on who is a
 * customer and who is a colleague.
 */
export const EXTERNAL_MARKER = "external";

/** The two places an account can carry the external marker. */
export interface ExternalMarkedUser {
  /** `users.type`, written only by public self-registration. */
  type?: string | null;
  /** Either the joined role object or, on some call sites, a bare role id. */
  role?: { name?: string | null } | string | null;
}

/**
 * True for an account that must never enter the internal application: a
 * customer reaching a published agent, not a colleague.
 *
 * The ROLE decides whenever one is joined, which is the criterion the backend
 * uses on its own (`external-rate-limit`). `type` is only the fallback for a
 * row without a joined role.
 *
 * Two failures shaped this. The gate in the (application) layout used to test
 * `type` alone, but that column is written only by public self-registration —
 * every account an admin creates by hand leaves it empty, so external accounts
 * walked straight into the internal shell. Then `type` counted alongside the
 * role, and a colleague who had once registered on a public agent stayed
 * locked out after an admin gave them an internal role: nothing in the UI
 * clears `type`. Public sign-up always assigns the external role, so another
 * role on such a row is an admin's deliberate decision.
 *
 * Deliberately NOT "a role without rights": an internal colleague on a role
 * with no elevated area is a normal user who still gets the workspace. Only
 * the explicit marker makes an account external.
 */
export function isExternalUser(
  user: ExternalMarkedUser | null | undefined,
): boolean {
  if (!user) return false;
  const role = user.role;
  if (typeof role === "object" && role !== null && role.name) {
    return role.name === EXTERNAL_MARKER;
  }
  return user.type === EXTERNAL_MARKER;
}

/** The one predicate every surface (nav, guards, palette, Home) consumes. */
export function can(user: RightsUser, requirement: Requirement): boolean {
  if (requirement === "all") return true;
  if (requirement === "super_admin") return user.super_admin;
  if (requirement === "elevated") return isElevated(user);
  return (
    user.super_admin || hasRight(user.role, requirement.area, requirement.level)
  );
}
