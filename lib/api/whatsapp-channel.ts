import { getToken, getUris } from "@/lib/api/client";

export type ChannelLocale = "de" | "en";

export interface ChannelConfig {
  phoneNumberId: string;
  displayNumber: string;
  linkTtlDays: number;
  sessionIdleHours: number;
  locale: ChannelLocale;
  texts: Record<string, string>;
}

export interface ChannelView {
  id: string;
  agent: string;
  type: "whatsapp";
  enabled: boolean;
  config: ChannelConfig;
  hasSecrets: boolean;
  needsCredentials: boolean;
  configInvalid: boolean;
}

export type CannotEnableReason = "guest_access_off" | "guest_mode_not_regular";

export interface ChannelState {
  channel: ChannelView | null;
  webhookUrl: string | null;
  canEnable: { ok: true } | { ok: false; reason: CannotEnableReason };
}

export interface ChannelLink {
  id: string;
  identityMasked: string;
  userId: string;
  userEmail: string | null;
  linked_at: string;
  expires_at: string;
  last_seen_at: string | null;
  // The backend's exact strings (see `linkState` in channels/links.ts).
  state: "valid" | "expired" | "revoked";
}

export interface CustomerLink {
  id: string;
  identityMasked: string;
  expires_at: string;
}

export interface LinkCode {
  code: string;
  expiresInSeconds: number;
  waUrl: string | null;
  links: CustomerLink[];
}

/** A non-2xx answer. `reason` is set on 409, `field` on 400. */
export class ChannelApiError extends Error {
  status: number;
  reason?: string;
  field?: string;

  constructor(
    message: string,
    status: number,
    extra: { reason?: string; field?: string } = {},
  ) {
    super(message);
    this.name = "ChannelApiError";
    this.status = status;
    this.reason = extra.reason;
    this.field = extra.field;
  }
}

/**
 * Local request helper: the shared `request()` drops status/reason/field,
 * which the channel screens need. Never logs bodies, tokens or codes.
 */
async function call<T>(
  path: string,
  method: string,
  body?: object,
): Promise<T> {
  const token = await getToken();
  if (!token) throw new ChannelApiError("No valid session token available.", 401);
  const uris = await getUris();
  const res = await fetch(`${uris.base}${path}`, {
    method,
    headers: {
      "Content-Type": "application/json",
      Authorization: `Bearer ${token}`,
    },
    ...(body !== undefined ? { body: JSON.stringify(body) } : {}),
  });
  if (!res.ok) {
    const j = await res.json().catch(() => null);
    const message =
      (j && typeof j.detail === "string" && j.detail) ||
      res.statusText ||
      `Request failed (${res.status})`;
    throw new ChannelApiError(message, res.status, {
      reason: typeof j?.reason === "string" ? j.reason : undefined,
      field: typeof j?.field === "string" ? j.field : undefined,
    });
  }
  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}

const agentBase = (agentId: string) =>
  `/agents/${encodeURIComponent(agentId)}/channels/whatsapp`;
const publicBase = (agentId: string) =>
  `/public-agents/${encodeURIComponent(agentId)}/channels/whatsapp`;

export const whatsappChannelApi = {
  get: (agentId: string) => call<ChannelState>(agentBase(agentId), "GET"),

  save: (
    agentId: string,
    body: {
      enabled?: boolean;
      config?: Partial<ChannelConfig>;
      secrets?: { accessToken?: string; appSecret?: string };
    },
  ) =>
    call<{ channel: ChannelView; verifyToken?: string }>(
      agentBase(agentId),
      "PUT",
      body,
    ),

  test: (agentId: string) =>
    call<{ ok: boolean; detail: string }>(`${agentBase(agentId)}/test`, "POST"),

  rotateVerifyToken: (agentId: string) =>
    call<{ verifyToken: string }>(`${agentBase(agentId)}/verify-token`, "POST"),

  links: async (agentId: string): Promise<ChannelLink[]> =>
    (await call<{ links: ChannelLink[] }>(`${agentBase(agentId)}/links`, "GET"))
      .links,

  revokeLink: (agentId: string, linkId: string) =>
    call<void>(
      `${agentBase(agentId)}/links/${encodeURIComponent(linkId)}`,
      "DELETE",
    ),

  customerLinks: (agentId: string) =>
    call<{ available: boolean; links: CustomerLink[] }>(
      `${publicBase(agentId)}/links`,
      "GET",
    ),

  issueCode: (agentId: string) =>
    call<LinkCode>(`${publicBase(agentId)}/link-code`, "POST"),

  unlink: (agentId: string, linkId: string) =>
    call<void>(
      `${publicBase(agentId)}/links/${encodeURIComponent(linkId)}`,
      "DELETE",
    ),
};
