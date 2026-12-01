import type { PublicAgentAuthMode } from "@/lib/public-agents/gate";

export interface PublicAgentMeta {
  id: string;
  name: string;
  description: string;
  image: string | null;
  welcomemessage: string;
  /** Language versions keyed by locale. Absent on backends that predate the field. */
  welcomemessage_translations?: Record<string, string>;
  slug: string;
  guest_auth_mode: PublicAgentAuthMode;
  guest_has_cover: boolean;
  /**
   * Presence flags, not storage keys (same shape as guest_has_cover). The
   * Lottie JSON itself comes from /public-agents/:id/animation/:kind, because
   * the internal path resolves animations through an authenticated
   * presigned-URL endpoint that a guest cannot call.
   */
  guest_has_idle_animation?: boolean;
  guest_has_responding_animation?: boolean;
  /**
   * Signed-in guests may upload and download files in their conversation
   * (the agent has a file sandbox and its guests sign in). Absent on
   * backends that predate the field; the backend enforces the rule itself.
   */
  guest_files_enabled?: boolean;
}

const backend = () => process.env.BACKEND || "";

/** Server-side list of guest-enabled agents. null = backend unreachable. */
export async function fetchPublicAgents(): Promise<PublicAgentMeta[] | null> {
  if (!backend()) return null;
  try {
    const res = await fetch(`${backend()}/public-agents`, { cache: "no-store" });
    if (!res.ok) return null;
    return (await res.json()) as PublicAgentMeta[];
  } catch {
    return null;
  }
}

export async function fetchPublicAgentMeta(
  id: string,
): Promise<PublicAgentMeta | "notfound" | null> {
  if (!backend()) return null;
  try {
    const res = await fetch(
      `${backend()}/public-agents/${encodeURIComponent(id)}/meta`,
      { cache: "no-store" },
    );
    if (res.status === 404) return "notfound";
    if (!res.ok) return null;
    return (await res.json()) as PublicAgentMeta;
  } catch {
    return null;
  }
}

export async function verifyGuestPassword(
  id: string,
  password: string,
): Promise<boolean> {
  if (!backend()) return false;
  try {
    const res = await fetch(
      `${backend()}/public-agents/${encodeURIComponent(id)}/verify-password`,
      {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ password }),
        cache: "no-store",
      },
    );
    return res.status === 204;
  } catch {
    return false;
  }
}
