import { redirect } from "next/navigation";
import { getServerSession } from "next-auth";

import { getAuthOptions } from "@/app/api/auth/[...nextauth]/options";
import { PublicNote } from "@/app/public/agents/components/public-note";
import { fetchPublicAgentMeta } from "@/lib/api/public-agents";
import { linkPageAuthUrl } from "@/lib/public-agents/auth-destination";

import { WhatsAppLinkScreen } from "./whatsapp-link-screen";

export const dynamic = "force-dynamic";

export default async function WhatsAppLinkPage({
  params,
}: {
  params: Promise<{ id: string }>;
}) {
  const { id } = await params;
  const meta = await fetchPublicAgentMeta(id);

  if (meta === "notfound") return <PublicNote kind="notFound" />;
  if (meta === null) return <PublicNote kind="misconfigured" />;
  if (meta.guest_auth_mode !== "regular") return <PublicNote kind="notFound" />;

  const session: any = await getServerSession(await getAuthOptions());
  if (!session?.user) redirect(linkPageAuthUrl(id));

  return <WhatsAppLinkScreen agentId={id} agentName={meta.name} />;
}
