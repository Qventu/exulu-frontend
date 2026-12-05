/**
 * Whose chat a session is, for lists that can contain sessions the viewer did
 * not create (shared with them directly, through their role or team, or
 * public). Pure helpers: no React, no Apollo. Unit-tested in
 * session-owner.test.ts.
 */

import { sameEntityId } from "@/lib/same-entity-id";

export interface SessionOwner {
  id: string | number;
  name?: string | null;
  firstname?: string | null;
  lastname?: string | null;
  email?: string | null;
}

interface OwnedSession {
  created_by?: string | number | null;
}

interface Viewer {
  id?: string | number | null;
  super_admin?: boolean | null;
  role?: { users?: string | null } | string | null;
}

/**
 * True for a session somebody else created. A session without a creator, or a
 * list without a known viewer, is never marked: the label must not appear on
 * the viewer's own chats.
 */
export function isForeignSession(
  session: OwnedSession,
  viewerId?: string | number | null,
): boolean {
  if (viewerId === null || viewerId === undefined || viewerId === "") return false;
  const owner = session.created_by;
  if (owner === null || owner === undefined || owner === "") return false;
  return !sameEntityId(owner, viewerId);
}

/** Distinct creator ids of the foreign sessions, sorted so the same list asks the same question. */
export function foreignOwnerIds(
  sessions: OwnedSession[],
  viewerId?: string | number | null,
): string[] {
  const ids = new Set<string>();
  for (const session of sessions) {
    if (isForeignSession(session, viewerId)) ids.add(String(session.created_by));
  }
  return [...ids].sort();
}

/**
 * Mirrors the backend's access rule for the users table (applyAccessControl):
 * super admins, or a role with read or write on users. Without it the lookup
 * is refused, so it is not sent and the row says only that the chat is shared.
 */
export function canReadUserNames(viewer?: Viewer | null): boolean {
  if (!viewer) return false;
  if (viewer.super_admin === true) return true;
  const users = typeof viewer.role === "object" ? viewer.role?.users : null;
  return users === "read" || users === "write";
}

/** Name → first + last name → email; null when the record has none of them. */
export function ownerDisplayName(owner?: SessionOwner | null): string | null {
  if (!owner) return null;
  const name = owner.name?.trim();
  if (name) return name;
  const full = [owner.firstname, owner.lastname]
    .map((part) => part?.trim())
    .filter(Boolean)
    .join(" ");
  if (full) return full;
  return owner.email?.trim() || null;
}

/** Owner id (as string) → display name, leaving out owners without one. */
export function ownerNamesById(owners?: Array<SessionOwner | null> | null): Record<string, string> {
  const names: Record<string, string> = {};
  for (const owner of owners ?? []) {
    const name = ownerDisplayName(owner);
    if (owner && name) names[String(owner.id)] = name;
  }
  return names;
}
