import NextAuth from "next-auth";
import { NextResponse, type NextRequest } from "next/server";
import { getAuthOptions, pool } from "@/app/api/auth/[...nextauth]/options";
import {
  otpRateLimited,
  IP_LIMITS,
  EMAIL_LIMITS,
} from "@/lib/public-auth/otp-rate-limit";

import { isCompanionAuthAction } from "@/lib/companion/auth-actions";
import { isCompanionRequest, knownHosts, normalizeHost, readHostRoutingConfig } from "@/lib/host-routing";

export const dynamic = "force-dynamic";

// With AUTH_TRUST_HOST set, NextAuth builds its sign-in, callback and e-mail
// link URLs from the request's host instead of NEXTAUTH_URL — which is what
// lets one deployment sign people in under several hostnames. It reads
// X-Forwarded-Host first, and a caller can send that header. Unchecked, a
// forged value would put a foreign hostname into a sign-in e-mail sent to
// someone else. So when host routing is on, only the configured hostnames are
// answered for.
function untrustedHost(req: NextRequest): Response | null {
  const allowed = knownHosts(readHostRoutingConfig());
  if (!allowed) return null;
  const host = normalizeHost(req.headers.get("x-forwarded-host") ?? req.headers.get("host"));
  if (host && allowed.includes(host)) return null;
  return NextResponse.json({ error: "UnknownHost" }, { status: 400 });
}

// On the companion host only the password sign-in actions exist; the e-mail
// code, Google and Microsoft flows and NextAuth's own pages answer 404 there.
//
// Without AUTH_TRUST_HOST=true NextAuth builds its URLs from NEXTAUTH_URL,
// the internal address, and would hand it to external visitors (in
// /api/auth/providers, in redirects). Then nothing is answered there at all.
function closedOnCompanion(req: NextRequest): Response | null {
  const config = readHostRoutingConfig();
  if (!isCompanionRequest(req.headers.get("host"), req.headers.get("x-forwarded-host"), config)) {
    return null;
  }
  if (process.env.AUTH_TRUST_HOST !== "true") {
    console.error(
      "companion host: sign-in is closed (404) because AUTH_TRUST_HOST is not \"true\"; set it so NextAuth derives its URLs from the request host",
    );
    return new Response("Not found", { status: 404 });
  }
  if (isCompanionAuthAction(req.method, new URL(req.url).pathname)) return null;
  return new Response("Not found", { status: 404 });
}

async function handler(request: any, response: any) {
  const authOptions = await getAuthOptions();
  return await NextAuth(request, response, authOptions);
}

// NextAuth's own sign-in route has no server-side rate limit; the 30-second
// cooldown in the UI is client-side only and trivially bypassed. On a login
// page that is tolerable. On a publicly advertised lead page it is a way to
// bury a third party in mail, so the same counters that guard ensure-user
// guard the send here.
async function limited(req: NextRequest): Promise<Response | null> {
  const url = new URL(req.url);
  if (!url.pathname.endsWith("/signin/email")) return null;

  const ip =
    req.headers.get("x-forwarded-for")?.split(",")[0]?.trim() || "unknown";

  // The body is form-encoded and can only be read once, so work on a clone and
  // leave the original stream intact for NextAuth.
  let email = "";
  try {
    const form = await req.clone().formData();
    email = String(form.get("email") ?? "").trim().toLowerCase();
  } catch {
    email = "";
  }

  const counters = email
    ? [...IP_LIMITS(ip), ...EMAIL_LIMITS(email)]
    : IP_LIMITS(ip);

  const client = await pool.connect();
  try {
    if (await otpRateLimited(client, counters)) {
      return NextResponse.json(
        { url: null, error: "RateLimited" },
        { status: 429 },
      );
    }
  } finally {
    client.release();
  }
  return null;
}

export async function GET(req: NextRequest, ctx: any) {
  const closed = closedOnCompanion(req);
  if (closed) return closed;
  const rejected = untrustedHost(req);
  if (rejected) return rejected;
  return handler(req, ctx);
}

export async function POST(req: NextRequest, ctx: any) {
  const closed = closedOnCompanion(req);
  if (closed) return closed;
  const rejected = untrustedHost(req);
  if (rejected) return rejected;
  const blocked = await limited(req);
  if (blocked) return blocked;
  return handler(req, ctx);
}
