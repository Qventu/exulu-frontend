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
 *
 * An external account on a deployment with its own customer hostname gets
 * neither: the internal routes turn it away, so the page says which account
 * is signed in and offers the two ways out (ExternalAccount).
 */
import { headers } from "next/headers";
import { redirect } from "next/navigation";
import Login from "@/app/(authentication)/login/login";
import { loginLanding } from "@/app/(authentication)/login-config";
import { isCompanionRequest, publicSurfaceElsewhere, readHostRoutingConfig } from "@/lib/host-routing";
import { isExternalUser } from "@/lib/rights";
import { serverSideAuthCheck } from "@/lib/server-side-auth-check";
import { ExternalAccount } from "./components/external-account";
import { SignedIn } from "./components/signed-in";

export const dynamic = "force-dynamic";

export default async function LoginPage({
  searchParams,
}: {
  searchParams: Promise<{ destination?: string }>;
}) {
  const user = (await serverSideAuthCheck()) || null;
  const { destination } = await searchParams;
  const requestHeaders = await headers();
  const hostRouting = readHostRoutingConfig();
  const companion = isCompanionRequest(
    requestHeaders.get("host"),
    requestHeaders.get("x-forwarded-host"),
    hostRouting,
  );
  const externalElsewhere =
    isExternalUser(user) && publicSurfaceElsewhere(requestHeaders.get("host"), hostRouting);
  const landing = loginLanding({ signedIn: !!user, destination, companion, externalElsewhere });
  if (landing.kind === "redirect") redirect(landing.to);
  if (landing.kind === "externalAccount") return <ExternalAccount email={user?.email ?? null} />;
  if (landing.kind === "signedIn") return <SignedIn />;
  return <Login companion={companion} />;
}
