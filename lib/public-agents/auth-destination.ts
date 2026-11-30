/** The only return targets the public sign-in page accepts. */
export type AuthNext = "whatsapp-link";

const AUTH_NEXT_WHATSAPP_LINK: AuthNext = "whatsapp-link";

function agentPath(id: string): string {
  return `/public/agents/${encodeURIComponent(id)}`;
}

/** The WhatsApp link page of agent `id`. */
export function linkPagePath(id: string): string {
  return `${agentPath(id)}/link/whatsapp`;
}

/** The sign-in URL that returns to the link page. */
export function linkPageAuthUrl(id: string): string {
  return `${agentPath(id)}/auth?next=${AUTH_NEXT_WHATSAPP_LINK}`;
}

/**
 * Where sign-in on agent `id` leads: the link page for next="whatsapp-link",
 * the agent page for anything else. `next` is matched against the allowlist
 * and never used as a URL, so it cannot cause an open redirect.
 */
export function authDestination(id: string, next: string | string[] | undefined): string {
  return next === AUTH_NEXT_WHATSAPP_LINK ? linkPagePath(id) : agentPath(id);
}
