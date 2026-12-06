/**
 * /login server page (design/pages/auth.md ladder #1).
 *
 * Already-authenticated visitors skip the form: they land on their preserved
 * `?destination` deep link, or "/" — the Home routing rule there sends
 * P1-only accounts to /chat and elevated accounts to Home. (The historical
 * `/dashboard` target no longer exists as a route; "/" is its successor.)
 * Only same-origin paths are honored — never an absolute URL (no open
 * redirect). On the companion host "/" is a 404, so a signed-in visitor
 * without a destination sees a short signed-in state (loginLanding).
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Login from "@/app/(authentication)/login/login";
import { loginLanding } from "@/app/(authentication)/login-config";
import { isCompanionRequest, readHostRoutingConfig } from "@/lib/host-routing";
import { serverSideAuthCheck } from "@/lib/server-side-auth-check";
import { SignedIn } from "./components/signed-in";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ destination?: string }>;
}) {
  const user = await serverSideAuthCheck();
  const { destination } = await searchParams;
  const requestHeaders = await headers();
  const companion = isCompanionRequest(
    requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-host"),
    readHostRoutingConfig(),
  );
  const landing = loginLanding({ signedIn: !!user, destination, companion });
  if (landing.kind === "redirect") redirect(landing.to);
  if (landing.kind === "signedIn") return <SignedIn />;
  return <Login companion={companion} />;
}
