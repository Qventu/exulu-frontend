// What the signed-in user may do when issuing or managing API keys.
//
// This mirrors the backend's issuer rules (backend
// src/graphql/utilities/api-key-issuer-rules.ts), which are the actual
// protection: no key can be a super admin; a Platform key gets
// their own role unless they may assign roles
// (`users: "write"`), and cannot change a super-admin key. The UI only
// offers what the backend will accept.
//
// Pure module: no React, no framework imports.

import type { UserRole } from "@/types/models/user-role";

export type KeyScopeMode = "admin" | "agents";

/** The minimal user shape needed (UserContext's user satisfies it). */
export interface KeyIssuer {
  super_admin?: boolean | null;
  role?: Partial<UserRole> | null;
}

export interface IssuerCapabilities {
  /** May issue super-admin keys and manage every key. */
  superAdmin: boolean;
  /** May give a key a role other than their own. */
  canPickRole: boolean;
  /** The issuer's own role, which a role-scoped key defaults to. */
  ownRoleId: string | null;
}

export function issuerCapabilities(
  user: KeyIssuer | null | undefined,
): IssuerCapabilities {
  const superAdmin = user?.super_admin === true;
  return {
    superAdmin,
    canPickRole: superAdmin || user?.role?.users === "write",
    ownRoleId: user?.role?.id ?? null,
  };
}

/** True when this viewer may edit or delete the given key. */
export function canManageKey(
  caps: IssuerCapabilities,
  key: { super_admin?: boolean | null },
): boolean {
  return caps.superAdmin || key.super_admin !== true;
}

/**
 * The rights part of the create request: just `role`. No key is ever a super
 * admin, so `super_admin` is never sent.
 *
 * A Platform key ("admin" scope) carries a role: the picked one if the issuer
 * may pick, otherwise their own. An Agents key carries none.
 */
export function keyCreateGrants(
  caps: IssuerCapabilities,
  scopeMode: KeyScopeMode,
  pickedRoleId: string | undefined,
): { role?: string } {
  if (scopeMode !== "admin") return {};
  const role =
    (caps.canPickRole ? pickedRoleId : undefined) || caps.ownRoleId || undefined;
  return role ? { role } : {};
}

/**
 * True for a Platform key (scope null or "admin") that has no role: it acts
 * with no rights until one is assigned. Older keys can be in this state.
 */
export function keyHasNoRights(key: {
  scope_mode?: string | null;
  role?: { id?: string } | string | null;
}): boolean {
  if (key.scope_mode === "agents") return false;
  const roleId = typeof key.role === "string" ? key.role : key.role?.id;
  return !roleId;
}
