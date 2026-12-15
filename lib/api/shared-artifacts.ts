import { getToken, getUris, request } from "@/lib/api/client";
import { isDemoMode } from "@/lib/demo/flag";

export type ShareAuthMode = "public" | "password" | "regular";

export interface ShareRbac {
  users: { id: number; rights: "read" | "write" }[];
  roles: { id: string; rights: "read" | "write" }[];
  teams: { id: string; rights: "read" | "write" }[];
}

/** One agent bound to a named slot that an app artifact's own code opens. */
export interface AgentSlot {
  key: string;
  agentId: string;
}

export interface LinkedArtifact {
  id: string;
  name: string;
  title: string | null;
  description: string | null;
  /** Only the keys assigned to the requested agent. */
  keys: string[];
}

export interface CreateShareInput {
  agent_slots?: AgentSlot[];
  s3key: string;
  name: string;
  auth_mode: ShareAuthMode;
  expires_at: string | null;
  password?: string;
  content_type?: string | null;
  rights_mode?: string;
  rbac?: ShareRbac;
  /** Library fields (artifact-library backend); omitted when empty so an older backend never sees them. */
  title?: string | null;
  description?: string | null;
  tags?: string[];
  collection?: string | null;
  kind?: "template" | null;
  /** Release to external companion users; needs a login share granted to a team. */
  external_access?: boolean;
}

/** A person as the overview resolves them; `name` falls back to "User <id>" server side. */
export interface ArtifactPerson {
  id: number;
  name: string;
}

/** An agent bound to a slot, with the name the overview resolved for it. */
export interface OverviewAgentSlot {
  key: string;
  agentId: string;
  agentName: string | null;
}

/** A tool that read the artifact through the framework helper — recorded automatically, display only. */
export interface ArtifactUsage {
  type: "tool";
  id: string;
  name: string;
  at: string;
}

/** One row of GET /shared-artifacts/overview. */
export interface ArtifactOverviewItem {
  id: string;
  name: string;
  title: string | null;
  description: string | null;
  tags: string[];
  collection: string | null;
  kind: string | null;
  s3key: string;
  content_type: string | null;
  auth_mode: ShareAuthMode;
  rights_mode: string | null;
  expires_at: string | null;
  archived_at: string | null;
  createdAt: string;
  updatedAt: string;
  last_opened_at: string | null;
  opens_30d: number;
  owner: ArtifactPerson | null;
  updated_by: ArtifactPerson | null;
  can_manage: boolean;
  version_count: number;
  agent_slots: OverviewAgentSlot[];
  used_by: ArtifactUsage[];
}

export interface ArtifactOverview {
  items: ArtifactOverviewItem[];
}

/** An older file of an artifact; `replaced_*` say when and by whom it stopped being the current one. */
export interface ArtifactVersion {
  s3key: string;
  filename: string;
  content_type: string | null;
  replaced_at: string;
  replaced_by: ArtifactPerson | null;
}

export interface ExistingShare {
  name: string;
  auth_mode: ShareAuthMode;
  expires_at: string | null;
  rights_mode: string | null;
}

export interface ShareSettings {
  name: string;
  auth_mode: ShareAuthMode;
  expires_at: string | null;
  rights_mode: string | null;
  content_type: string | null;
  s3key: string;
  created_by: number | null;
  rbac: ShareRbac;
  agent_slots: AgentSlot[];
  /** Released to external companion users. */
  external_access: boolean;
  /** Library fields; absent on a backend without the artifact library. */
  title?: string | null;
  description?: string | null;
  tags?: string[];
  collection?: string | null;
  kind?: string | null;
  archived_at?: string | null;
  /** Older files, newest first — at most 4 (5 files per artifact with the current one). */
  versions?: ArtifactVersion[];
}

/** Every field optional; see the backend's validateUpdateInput for the rules. */
export interface UpdateShareInput {
  name?: string;
  /** Re-point the share at another object you uploaded (the file behind the link changes, the link stays). */
  s3key?: string;
  content_type?: string | null;
  auth_mode?: ShareAuthMode;
  password?: string;
  expires_at?: string | null;
  rights_mode?: string;
  rbac?: ShareRbac;
  agent_slots?: AgentSlot[];
  /** Max 120 chars; "" or null clears. */
  title?: string | null;
  /** Max 500 chars; "" or null clears. */
  description?: string | null;
  /** Normalised server side; more than 10 tags or one over 40 chars is a 400. */
  tags?: string[];
  /** Max 80 chars; "" or null clears. */
  collection?: string | null;
  kind?: "template" | null;
  /** true stamps archived_at, false clears it. Archiving never deletes. */
  archived?: boolean;
  /** Super admin only; moving a share off login/teams must send false. */
  external_access?: boolean;
}

export interface SignedUpload {
  /** The bare object name (<uuid>-_EXULU_<filename>); the full key comes from the URL. */
  key: string;
  url: string;
  method: string;
}

/** An authenticated GET that hands back the Response, for the two calls that need more than JSON-or-throw. */
async function authorizedGet(path: string): Promise<Response> {
  const uris = await getUris();
  const token = await getToken();
  if (!token) throw new Error("No valid session token available.");
  return fetch(`${uris.base}${path}`, { headers: { Authorization: `Bearer ${token}` } });
}

async function detailOf(res: Response): Promise<string> {
  return res
    .json()
    .then((j) => (typeof j?.detail === "string" ? j.detail : res.statusText))
    .catch(() => res.statusText);
}

export const sharedArtifactsApi = {
  /** null = this deployment does not support reverse lookup. */
  linked: async (agentId: string): Promise<LinkedArtifact[] | null> => {
    if (isDemoMode()) return null;
    const res = await authorizedGet(`/shared-artifacts/linked?agentId=${encodeURIComponent(agentId)}`);
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(await detailOf(res));
    const { items } = await res.json();
    if (!Array.isArray(items)) throw new Error("Invalid linked artifacts response.");
    return items;
  },

  /**
   * The list for the Artifacts page: every share the caller may see, newest
   * first, with the library fields, usage and who-can-manage resolved.
   *
   * Resolves `null` — not an error — when this backend has no such route
   * (404 from a backend older than the artifact library, or the guided demo,
   * which answers GraphQL from fixtures and has no REST backend at all). The
   * page then falls back to the GraphQL list. Every other failure throws.
   */
  overview: async (): Promise<ArtifactOverview | null> => {
    if (isDemoMode()) return null;
    const res = await authorizedGet("/shared-artifacts/overview");
    if (res.status === 404) return null;
    if (!res.ok) throw new Error(await detailOf(res));
    const body = (await res.json()) as { items?: unknown };
    return { items: Array.isArray(body?.items) ? (body.items as ArtifactOverviewItem[]) : [] };
  },

  /** Make an older file the current one again; the file that was current becomes the newest version. */
  restoreVersion: (name: string, s3key: string): Promise<ExistingShare> =>
    request(`/shared-artifacts/${encodeURIComponent(name)}/versions/restore`, "POST", { s3key }),

  /**
   * The bytes of an older version (creator or super admin). The route wants
   * the bearer token, so it cannot be a plain link: fetched here, saved by
   * the caller.
   */
  downloadVersion: async (name: string, s3key: string): Promise<Blob> => {
    const res = await authorizedGet(
      `/shared-artifacts/${encodeURIComponent(name)}/versions/content?s3key=${encodeURIComponent(s3key)}`,
    );
    if (!res.ok) throw new Error(await detailOf(res));
    return res.blob();
  },

  /**
   * A presigned PUT for a new object under the caller's own prefix
   * (user_<id>/<uuid>-_EXULU_<filename>) — the same route the Uppy uploads
   * use. Derive the stored s3key from the URL with extractS3KeyFromUrl.
   */
  signUpload: (filename: string, contentType: string): Promise<SignedUpload> =>
    request("/s3/sign", "POST", { filename, type: contentType }),

  /** PUT the file to the presigned URL, reporting upload progress in percent. */
  putToSignedUrl: (url: string, file: File, contentType: string, onProgress?: (percent: number) => void): Promise<void> =>
    new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("PUT", url);
      xhr.setRequestHeader("Content-Type", contentType);
      xhr.upload.onprogress = (e) => {
        if (e.lengthComputable && onProgress) onProgress(Math.round((e.loaded / e.total) * 100));
      };
      xhr.onload = () => (xhr.status >= 200 && xhr.status < 300 ? resolve() : reject(new Error(`S3 upload failed: ${xhr.status}`)));
      xhr.onerror = () => reject(new Error("S3 upload failed: network error"));
      xhr.send(file);
    }),

  /** The editable settings of a share (creator or super admin). Throws on failure. */
  getSettings: (name: string): Promise<ShareSettings> =>
    request(`/shared-artifacts/${encodeURIComponent(name)}/settings`, "GET"),

  /** Change a share's name, access mode, password, expiry or rights. Throws the backend `detail`. */
  update: (name: string, input: UpdateShareInput): Promise<ExistingShare> =>
    request(`/shared-artifacts/${encodeURIComponent(name)}`, "PATCH", input),

  /** Create a share link. Throws the backend `detail` message on failure (e.g. 409). */
  create: (input: CreateShareInput): Promise<{ name: string }> =>
    request("/shared-artifacts", "POST", input),

  /** List all shares for a given s3key created by the caller. Returns [] on error. */
  listByS3Key: async (s3key: string): Promise<ExistingShare[]> => {
    try {
      return (await request(
        `/shared-artifacts?s3key=${encodeURIComponent(s3key)}`,
        "GET",
      )) as ExistingShare[];
    } catch {
      return [];
    }
  },

  /** Delete a share by name. Throws on failure. */
  deleteByName: (name: string): Promise<null> =>
    request(`/shared-artifacts/${encodeURIComponent(name)}`, "DELETE"),
};
