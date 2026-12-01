import { artifactType } from "@/lib/artifacts/artifact-type";

import type { ArtifactListItem } from "./items";

/**
 * An ArtifactListItem for tests: a login-required artifact of the viewer's
 * own with every library field empty, overridden field by field. `filename`
 * and `contentType`/`kind` derive the type exactly as the page does.
 */
export function testItem(
  name: string,
  filename: string,
  overrides: Partial<ArtifactListItem> & { contentType?: string | null; kind?: string | null } = {},
): ArtifactListItem {
  const { contentType, kind, ...rest } = overrides;
  return {
    id: name,
    name,
    title: null,
    displayTitle: rest.title ?? name,
    description: null,
    tags: [],
    collection: null,
    filename,
    type: artifactType(filename, contentType, { kind }),
    authMode: "regular",
    expiresAt: null,
    expired: false,
    mine: true,
    canManage: true,
    owner: { id: 1, name: "Ada Admin" },
    updatedBy: null,
    updatedByMe: false,
    createdAt: "2026-10-01T00:00:00.000Z",
    updatedAt: "2026-10-01T00:00:00.000Z",
    archivedAt: null,
    archived: false,
    lastOpenedAt: null,
    opens30d: 0,
    versionCount: 0,
    agentSlots: [],
    usedBy: [],
    href: `/artifacts/open/${name}`,
    shareUrl: `/artifacts/${name}`,
    ...rest,
  };
}
