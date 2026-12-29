/**
 * One artifact as the Artifacts page shows it, and the two ways a row
 * becomes one: from GET /shared-artifacts/overview (the artifact-library
 * backend) or from the older GraphQL list, where every library field is
 * empty. Pure — no React, no fetching — so the mapping is unit-testable.
 */

import type { ArtifactOverviewItem, ShareAuthMode } from "@/lib/api/shared-artifacts";
import { artifactType, displayFilename, type ArtifactType } from "@/lib/artifacts/artifact-type";

/** A row of the GraphQL `shared_artifactsPagination` list (backends without /overview). */
export type SharedArtifactRow = {
  id: string;
  name: string;
  s3key: string;
  auth_mode: ShareAuthMode;
  expires_at: string | null;
  content_type: string | null;
  rights_mode: string | null;
  created_by: number | null;
  createdAt: string;
  updatedAt: string;
};

export interface ArtifactListPerson {
  id: number;
  /** null when the backend did not resolve a name (the GraphQL fallback). */
  name: string | null;
}

export interface ArtifactListItem {
  id: string;
  /** The slug — the address /artifacts/<name>. */
  name: string;
  /** The display title as stored; null when none was given. */
  title: string | null;
  /** What the row shows as its main text: the title, else the cleaned-up name (fallbackTitle). */
  displayTitle: string;
  description: string | null;
  tags: string[];
  /** The ONE collection the artifact sits in; null = ungrouped. */
  collection: string | null;
  filename: string;
  type: ArtifactType;
  authMode: ShareAuthMode;
  expiresAt: string | null;
  expired: boolean;
  mine: boolean;
  /** The creator or a super admin may edit, re-share, replace, archive or delete. */
  canManage: boolean;
  owner: ArtifactListPerson | null;
  updatedBy: ArtifactListPerson | null;
  /** The last change was the viewer's own ("You" instead of their name). */
  updatedByMe: boolean;
  createdAt: string;
  /** Moves on every change, a replaced file included. */
  updatedAt: string;
  archivedAt: string | null;
  archived: boolean;
  /** null = never opened, or unknown (GraphQL fallback). */
  lastOpenedAt: string | null;
  /** Content opens in the last 30 days; null when the backend does not count them. */
  opens30d: number | null;
  /** How many OLDER files are kept (0..4). */
  versionCount: number;
  /** The agents bound to the app's slots — names only, ids stay out of the list. */
  agentSlots: { key: string; agentName: string | null }[];
  /** Tools that read this artifact, newest first. Recorded by the backend; never edited here. */
  usedBy: { id: string; name: string; at: string }[];
  /** The in-shell viewer. */
  href: string;
  /** The published share link (own origin). */
  shareUrl: string;
}

export interface ViewerIdentity {
  userId: number | undefined;
  superAdmin: boolean;
}

const isExpired = (expiresAt: string | null, now: Date): boolean =>
  !!expiresAt && new Date(expiresAt).getTime() <= now.getTime();

const text = (value: unknown): string | null => (typeof value === "string" && value.trim() ? value : null);

const links = (name: string) => ({
  href: `/artifacts/open/${encodeURIComponent(name)}`,
  shareUrl: `/artifacts/${encodeURIComponent(name)}`,
});

const HTML_EXTENSION = /\.html?$/i;
const UUID_PREFIX = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}[-_]+/i;

/**
 * What an artifact without a stored title is called in the list: its slug
 * without the upload's UUID prefix and without `.html`. Nothing is guessed
 * beyond that — no re-capitalising, no word-splitting — and a strip that
 * would leave nothing is skipped. Search still matches the full slug.
 */
export function fallbackTitle(name: string): string {
  const keep = (stripped: string, original: string) => (stripped === "" ? original : stripped);
  const base = keep(name.replace(HTML_EXTENSION, ""), name);
  return keep(base.replace(UUID_PREFIX, ""), base);
}

/** A row of GET /shared-artifacts/overview. Shape-checked where a wrong shape would throw while rendering. */
export function fromOverview(row: ArtifactOverviewItem, viewer: ViewerIdentity, now: Date): ArtifactListItem {
  const filename = displayFilename(row.s3key);
  const title = text(row.title);
  return {
    id: row.id,
    name: row.name,
    title,
    displayTitle: title ?? fallbackTitle(row.name),
    description: text(row.description),
    tags: Array.isArray(row.tags) ? row.tags.filter((tag): tag is string => typeof tag === "string" && tag !== "") : [],
    collection: text(row.collection),
    filename,
    type: artifactType(filename, row.content_type, { kind: row.kind }),
    authMode: row.auth_mode,
    expiresAt: row.expires_at,
    expired: isExpired(row.expires_at, now),
    mine: viewer.userId !== undefined && row.owner?.id === viewer.userId,
    canManage: row.can_manage === true,
    owner: row.owner ? { id: row.owner.id, name: row.owner.name } : null,
    updatedBy: row.updated_by ? { id: row.updated_by.id, name: row.updated_by.name } : null,
    updatedByMe: viewer.userId !== undefined && row.updated_by?.id === viewer.userId,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt,
    archivedAt: row.archived_at ?? null,
    archived: !!row.archived_at,
    lastOpenedAt: row.last_opened_at ?? null,
    opens30d: typeof row.opens_30d === "number" ? row.opens_30d : 0,
    versionCount: typeof row.version_count === "number" ? row.version_count : 0,
    agentSlots: Array.isArray(row.agent_slots)
      ? row.agent_slots.map((slot) => ({ key: slot.key, agentName: text(slot.agentName) }))
      : [],
    usedBy: Array.isArray(row.used_by) ? row.used_by.map((use) => ({ id: use.id, name: use.name, at: use.at })) : [],
    ...links(row.name),
  };
}

/** A row of the GraphQL list: what the page showed before the artifact library, new fields empty. */
export function fromLegacyRow(row: SharedArtifactRow, viewer: ViewerIdentity, now: Date): ArtifactListItem {
  const filename = displayFilename(row.s3key);
  const mine = viewer.userId !== undefined && row.created_by === viewer.userId;
  return {
    id: row.id,
    name: row.name,
    title: null,
    displayTitle: fallbackTitle(row.name),
    description: null,
    tags: [],
    collection: null,
    filename,
    type: artifactType(filename, row.content_type),
    authMode: row.auth_mode,
    expiresAt: row.expires_at,
    expired: isExpired(row.expires_at, now),
    mine,
    canManage: mine || viewer.superAdmin,
    owner: typeof row.created_by === "number" ? { id: row.created_by, name: null } : null,
    updatedBy: null,
    updatedByMe: false,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt ?? row.createdAt,
    archivedAt: null,
    archived: false,
    lastOpenedAt: null,
    opens30d: null,
    versionCount: 0,
    agentSlots: [],
    usedBy: [],
    ...links(row.name),
  };
}
