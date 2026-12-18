import type { UserRole } from "@/types/models/user-role";

import type { RoleFormPayload } from "../hooks";
import {
  EMPTY_PERMISSIONS,
  normalizePermissionLevel,
  type PermissionState,
} from "./permission-matrix";

/** Hydrate the matrix state from a UserRole record. */
export function permissionsFromRole(role: UserRole | null): PermissionState {
  if (!role) return { ...EMPTY_PERMISSIONS };
  return {
    agents: normalizePermissionLevel(role.agents),
    knowledge: normalizePermissionLevel(role.knowledge),
    workflows: normalizePermissionLevel(role.workflows),
    variables: normalizePermissionLevel(role.variables),
    users: normalizePermissionLevel(role.users),
    api: normalizePermissionLevel(role.api),
    evals: normalizePermissionLevel(role.evals),
    budget_management: normalizePermissionLevel(role.budget_management),
  };
}

/** Only an explicit `true` turns the switch on; null/undefined/false are off. */
export function inferenceFromRole(role: UserRole | null): boolean {
  return role?.inference === true;
}

/** Project state -> RoleFormPayload (empty strings become null). */
export function buildPayload(
  name: string,
  state: PermissionState,
  inference: boolean,
): RoleFormPayload {
  const nullify = (v: string) => (v ? v : null);
  return {
    name: name.trim(),
    agents: nullify(state.agents),
    knowledge: nullify(state.knowledge),
    workflows: nullify(state.workflows),
    variables: nullify(state.variables),
    users: nullify(state.users),
    api: nullify(state.api),
    evals: nullify(state.evals),
    budget_management: nullify(state.budget_management),
    inference,
  };
}
