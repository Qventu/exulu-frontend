/**
 * The changes the Artifacts page makes to one artifact or to many, each as
 * a bulk run (bulk.ts): a few requests at a time, only what the viewer may
 * manage, failures counted instead of thrown. A single row's "Archive" or
 * "Move to collection…" is the same call with one item.
 */

import { sharedArtifactsApi, type ShareAuthMode, type ShareRbac } from "@/lib/api/shared-artifacts";

import { runBulk, tagsChange, withoutTags, withTags, type BulkResult } from "./bulk";
import type { ArtifactListItem } from "./items";

/** `collection` empty = take the artifacts out of their collection. */
export function moveToCollection(items: readonly ArtifactListItem[], collection: string): Promise<BulkResult> {
  const next = collection.trim();
  return runBulk(items, (item) => ((item.collection ?? "") === next ? false : sharedArtifactsApi.update(item.name, { collection: next || null })));
}

export function addTags(items: readonly ArtifactListItem[], tags: readonly string[]): Promise<BulkResult> {
  return runBulk(items, (item) => {
    const next = withTags(item.tags, tags);
    return tagsChange(item.tags, next) ? sharedArtifactsApi.update(item.name, { tags: next }) : false;
  });
}

export function removeTags(items: readonly ArtifactListItem[], tags: readonly string[]): Promise<BulkResult> {
  return runBulk(items, (item) => {
    const next = withoutTags(item.tags, tags);
    return tagsChange(item.tags, next) ? sharedArtifactsApi.update(item.name, { tags: next }) : false;
  });
}

/** Archiving hides an artifact from every view but the archive. It deletes nothing and the link keeps working. */
export function setArchived(items: readonly ArtifactListItem[], archived: boolean): Promise<BulkResult> {
  return runBulk(items, (item) => (item.archived === archived ? false : sharedArtifactsApi.update(item.name, { archived })));
}

/**
 * Who can open the artifacts. Deliberately narrower than the sharing dialog
 * of a single artifact: the access mode, a password for password access,
 * and the rights scope for logged-in access. Expiry and agent assignments
 * are per artifact and are NOT sent — `sharingPayload` would send
 * `agent_slots: []` and wipe every assignment in the selection.
 */
export interface BulkSharing {
  authMode: ShareAuthMode;
  password: string;
  rightsMode: string;
  rbac: ShareRbac;
}

/** Whether applying this choice ends the release of every released artifact it touches. */
export function bulkSharingClearsRelease(value: Pick<BulkSharing, "authMode" | "rightsMode">): boolean {
  return value.authMode !== "regular" || value.rightsMode !== "teams";
}

/** Login + teams with no team would make the backend refuse every released item. */
export function bulkSharingBlocker(value: Pick<BulkSharing, "authMode" | "rightsMode" | "rbac">): "needs_team" | null {
  return value.authMode === "regular" && value.rightsMode === "teams" && value.rbac.teams.length === 0 ? "needs_team" : null;
}

export function bulkSharingPayload(value: BulkSharing) {
  return {
    auth_mode: value.authMode,
    ...(value.authMode === "password" ? { password: value.password } : {}),
    ...(value.authMode === "regular" ? { rights_mode: value.rightsMode, rbac: value.rbac } : {}),
    // A bulk change never releases, but moving a share off login or off teams
    // must clear the release in the same request or the backend answers 400.
    ...(bulkSharingClearsRelease(value) ? { external_access: false } : {}),
  };
}

export function applySharing(items: readonly ArtifactListItem[], value: BulkSharing): Promise<BulkResult> {
  const payload = bulkSharingPayload(value);
  return runBulk(items, (item) => sharedArtifactsApi.update(item.name, payload));
}

export function deleteArtifacts(items: readonly ArtifactListItem[]): Promise<BulkResult> {
  return runBulk(items, (item) => sharedArtifactsApi.deleteByName(item.name));
}
