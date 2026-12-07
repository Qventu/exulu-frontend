// What the signed-in user may do when issuing or managing API keys.
//
// This mirrors the backend's issuer rules (backend
// src/graphql/utilities/api-key-issuer-rules.ts), which are the actual
// protection: a non-super-admin can never issue a super-admin key, gets
// their own role on a role-scoped key unless they may assign roles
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
 * The rights part of the create request: `super_admin` and `role`.
 *
 * A super admin's request is unchanged from before (an admin-scoped key is a
 * super-admin key). Everyone else never sends `super_admin` at all, and sends
 * a role only for a role-scoped key: the picked one if they may pick,
 * otherwise their own.
 */
export function keyCreateGrants(
  caps: IssuerCapabilities,
  scopeMode: KeyScopeMode,
  pickedRoleId: string | undefined,
): { super_admin?: boolean; role?: string } {
  if (caps.superAdmin) {
    return scopeMode === "admin"
      ? { super_admin: true, role: pickedRoleId || undefined }
      : { super_admin: false };
  }
  if (scopeMode !== "admin") return {};
  const role =
    (caps.canPickRole ? pickedRoleId : undefined) || caps.ownRoleId || undefined;
  return role ? { role } : {};
}
