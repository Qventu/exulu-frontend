import { type Locale, locales } from "@/i18n/config";

/**
 * Host-based routing: one deployment answering under several hostnames, each
 * showing a different part of the product.
 *
 *   EXULU_PUBLIC_HOST     the hostname customers use. It serves ONLY the public
 *                         surface (/public/*), with `/` showing the published
 *                         agents. Everything else is a 404 there.
 *   EXULU_INTERNAL_HOST   the hostname colleagues use. The whole application,
 *                         except that /public/* is sent to the public host.
 *   EXULU_REDIRECT_HOSTS  comma-separated former hostnames. Every page request
 *                         is redirected to whichever of the two hosts owns the
 *                         path, so links sent out earlier keep working.
 *
 *   EXULU_COMPANION_HOST  the hostname of the public companion server, which
 *                         forwards a fixed set of paths into this app so that
 *                         external users can open selected shared artifacts and
 *                         nothing else. Everything not explicitly allowed
 *                         answers 404 there. A request also counts as a
 *                         companion request when X-Forwarded-Host names this
 *                         host, but then it only ever gets stricter: what the
 *                         Host alone would close or redirect stays so, and the
 *                         companion rules apply on top. It never opens a path.
 *   the companion key     the shared secret the companion proxy presents. It is
 *                         server-only (a secret env var) and read in lib/companion/server.ts and
 *                         nowhere else.
 *
 * With EXULU_PUBLIC_HOST unset the public/internal/redirect rules do not apply
 * and every such host behaves as it always did. The companion rules apply
 * whenever EXULU_COMPANION_HOST is set, independent of EXULU_PUBLIC_HOST.
 *
 * Deployment notes: the companion host needs AUTH_TRUST_HOST=true so NextAuth
 * derives its URLs from the request host. With EXULU_COMPANION_HOST set,
 * knownHosts is non-null, so NextAuth answers only on the configured hosts and
 * AUTH_TRUST_HOST=true is required. COMPANION_S3_* belongs to Uppy
 * uploads and is unrelated to anything here.
 *
 * The 404 on the public host is the point of the split, not a nicety. The
 * internal application is otherwise still reachable under the customer
 * hostname — hidden, but one typed path away — and "customers get their own
 * address" would be true of the front page only.
 *
 * The rule is an ALLOWLIST. A new internal route added next year is closed on
 * the public host by default, without anyone remembering this file exists.
 */
export interface HostRoutingConfig {
  publicHost: string | null;
  internalHost: string | null;
  redirectHosts: string[];
  companionHost: string | null;
}

export type HostDecision =
  | { kind: "next" }
  | { kind: "rewrite"; pathname: string }
  | { kind: "redirect"; host: string }
  | { kind: "companionArtifact"; name: string }
  | { kind: "notFound" };

/** Where `/` on the public host is served from. */
export const PUBLIC_ROOT_PATHNAME = "/public/agents";

/**
 * Top-level entries of the `public/` directory plus the file routes at the app
 * root. These are served from the site root, so the public pages need them
 * (logo, fonts, the default agent animations). Kept as an explicit list — not
 * "anything with a file extension" — because internal pages can carry a dot in
 * their path too (/artifacts/open/report.pdf). host-routing.test.ts fails when
 * `public/` gains an entry that is missing here.
 */
export const PUBLIC_ASSET_ROOTS = [
  "/agent-idle.json",
  "/agent-responding.json",
  "/agent-world",
  "/ai",
  "/analytics",
  "/assets",
  "/exulu_logo.svg",
  "/fonts",
  "/knowledge",
  "/favicon.ico",
  "/manifest.webmanifest",
] as const;

export function normalizeHost(host: string | null | undefined): string | null {
  if (!host) return null;
  // A forwarded header can carry a list; the first entry is the client-facing
  // one. Strip the port so "localhost:3000" and a bare hostname compare alike.
  const first = host.split(",")[0]?.trim().toLowerCase() ?? "";
  const withoutPort = first.replace(/:\d+$/, "");
  return withoutPort || null;
}

export function readHostRoutingConfig(
  env: Record<string, string | undefined> = process.env,
): HostRoutingConfig {
  return {
    publicHost: normalizeHost(env.EXULU_PUBLIC_HOST),
    internalHost: normalizeHost(env.EXULU_INTERNAL_HOST),
    redirectHosts: (env.EXULU_REDIRECT_HOSTS ?? "")
      .split(",")
      .map((h) => normalizeHost(h))
      .filter((h): h is string => h !== null),
    companionHost: normalizeHost(env.EXULU_COMPANION_HOST),
  };
}

const under = (pathname: string, root: string): boolean =>
  pathname === root || pathname.startsWith(`${root}/`);

/** `/public`, `/public/`, `/public/agents/…` — and nothing that merely starts with the letters. */
export const isPublicSurfacePath = (pathname: string): boolean =>
  under(pathname, "/public");

const isPublicAsset = (pathname: string): boolean =>
  PUBLIC_ASSET_ROOTS.some((root) => under(pathname, root));

/** `/api` and everything under it. */
export const isApiPath = (pathname: string): boolean => under(pathname, "/api");

/** Next's image optimizer, `/_next/image`. */
export const isImageOptimizerPath = (pathname: string): boolean => under(pathname, "/_next/image");

/**
 * True when the optimizer's `url` parameter is a same-origin path under
 * PUBLIC_ASSET_ROOTS. The optimizer fetches that path with a header-less
 * internal request, which no host rule can see, so the check happens on the
 * outer request: no absolute or protocol-relative URL, no backslash, no dot
 * segment (raw or percent-encoded), no encoded slash.
 */
function isPublicImageSource(search: string | null | undefined): boolean {
  const url = new URLSearchParams(search ?? "").get("url");
  if (!url || !url.startsWith("/") || url.startsWith("//")) return false;
  // A URL parser strips tab and newline inside a segment, so `.\t.` would
  // resolve as `..`. Same rule as lib/auth/safe-destination.ts.
  if (/[\u0000-\u0020\u007f]/.test(url)) return false;
  const path = url.split(/[?#]/, 1)[0]!;
  if (path.includes("\\") || /%2f|%5c/i.test(path)) return false;
  let decoded: string;
  try {
    decoded = decodeURIComponent(path);
  } catch {
    return false;
  }
  if (decoded.split("/").some((segment) => segment === "." || segment === "..")) return false;
  return isPublicAsset(path) && isPublicAsset(decoded);
}

/**
 * True when the request arrived for the companion host, by Host or by
 * X-Forwarded-Host. Either one naming it is enough: this only ever tightens.
 */
export function isCompanionRequest(
  host: string | null | undefined,
  forwardedHost: string | null | undefined,
  config: HostRoutingConfig,
): boolean {
  const { companionHost } = config;
  if (!companionHost) return false;
  return normalizeHost(host) === companionHost || normalizeHost(forwardedHost) === companionHost;
}

/**
 * True when the request is actually served under the companion rules: the Host
 * is the companion host itself, or X-Forwarded-Host named it and the decision
 * (from decideHostRouting) opened a companion artifact. A forwarded host that
 * was closed, redirected or merely let a non-artifact path through does not
 * count, so a forged header cannot widen anything.
 */
export function servedUnderCompanionRules(
  host: string | null | undefined,
  decision: HostDecision,
  config: HostRoutingConfig,
): boolean {
  const { companionHost } = config;
  if (!companionHost) return false;
  return normalizeHost(host) === companionHost || decision.kind === "companionArtifact";
}

function decideCompanion(pathname: string): HostDecision {
  if (under(pathname, "/login") || under(pathname, "/api/auth") || isPublicAsset(pathname)) {
    return { kind: "next" };
  }
  if (!under(pathname, "/artifacts")) return { kind: "notFound" };

  // Exact shapes only: /artifacts/<name>[/identity|/content], one optional
  // trailing slash, no empty segments.
  const rest = pathname.slice("/artifacts/".length).replace(/\/$/, "");
  const parts = rest.split("/");
  if (parts.length > 2) return { kind: "notFound" };
  if (parts.length === 2 && parts[1] !== "identity" && parts[1] !== "content") {
    return { kind: "notFound" };
  }
  let name: string;
  try {
    name = decodeURIComponent(parts[0]!);
  } catch {
    return { kind: "notFound" };
  }
  // The name ends up in a backend URL that carries the companion key. Real
  // share names are slugs; anything else (slashes, dot segments) is closed.
  if (!/^[A-Za-z0-9._-]+$/.test(name) || name === "." || name === "..") {
    return { kind: "notFound" };
  }
  // "open" is the internal viewer, not an artifact name.
  if (name === "open") return { kind: "notFound" };
  return { kind: "companionArtifact", name };
}

/**
 * `search` is the query string, read only for `/_next/image` (its `url`
 * parameter); every other path is decided on host and pathname alone.
 */
export function decideHostRouting(
  host: string | null | undefined,
  pathname: string,
  config: HostRoutingConfig,
  forwardedHost?: string | null,
  search?: string | null,
): HostDecision {
  if (config.companionHost && normalizeHost(host) === config.companionHost) {
    return decideCompanion(pathname);
  }
  const hostOnly = decideByHost(host, pathname, config, search);
  if (!isCompanionRequest(host, forwardedHost, config)) return hostOnly;
  // Companion only by X-Forwarded-Host: that header is client-influenced, so
  // it may only close paths. Whatever the Host alone closes or redirects stays
  // so; otherwise the companion rules decide.
  if (hostOnly.kind === "notFound" || hostOnly.kind === "redirect") return hostOnly;
  return decideCompanion(pathname);
}

function decideByHost(
  host: string | null | undefined,
  pathname: string,
  config: HostRoutingConfig,
  search?: string | null,
): HostDecision {
  const { publicHost, internalHost, redirectHosts } = config;

  // The proxy did not see /api before the companion host existed; keep that.
  if (isApiPath(pathname)) return { kind: "next" };

  const current = normalizeHost(host);
  if (!publicHost || !current) return { kind: "next" };

  // The proxy did not see /_next/image before either. Everywhere but the
  // public host it stays untouched (no redirect, no 404); on the public host
  // only the public assets may be optimised.
  if (isImageOptimizerPath(pathname)) {
    if (current !== publicHost) return { kind: "next" };
    return isPublicImageSource(search) ? { kind: "next" } : { kind: "notFound" };
  }

  if (current === publicHost) {
    if (pathname === "/") return { kind: "rewrite", pathname: PUBLIC_ROOT_PATHNAME };
    if (isPublicSurfacePath(pathname) || isPublicAsset(pathname)) return { kind: "next" };
    return { kind: "notFound" };
  }

  if (internalHost && current === internalHost) {
    // The public surface has one address. Serving it here as well would give
    // every published agent two URLs and leave the customer-facing one
    // reachable through the internal hostname.
    if (isPublicSurfacePath(pathname)) return { kind: "redirect", host: publicHost };
    return { kind: "next" };
  }

  if (redirectHosts.includes(current)) {
    if (isPublicSurfacePath(pathname)) return { kind: "redirect", host: publicHost };
    if (internalHost) return { kind: "redirect", host: internalHost };
    return { kind: "next" };
  }

  // Anything else — localhost, a preview URL, a health check by IP — is left
  // alone. Redirecting unknown hosts would take local development down with it.
  return { kind: "next" };
}

/**
 * True when the public surface lives on another hostname than the one this
 * request came in on: a public host is configured and this is not it.
 *
 * The (application) layout asks this before it turns an external account away.
 * Sessions are per hostname, so on a deployment with its own customer address
 * a silent redirect to that address strands the visitor: the session that
 * caused it stays alive HERE, and the only sign-out they can reach ends the
 * one over there. With a single hostname the public page's sign-out ends the
 * same session, and the redirect is all that is needed.
 */
export function publicSurfaceElsewhere(
  host: string | null | undefined,
  config: HostRoutingConfig,
): boolean {
  const current = normalizeHost(host);
  if (!config.publicHost || !current) return false;
  return current !== config.publicHost;
}

/**
 * The hostnames this deployment answers to, for callers that must not trust an
 * arbitrary Host header (the NextAuth route, once it derives its callback URLs
 * from the request). Null when host routing is off: there is then a single
 * canonical URL and nothing to choose between.
 */
export function knownHosts(
  config: HostRoutingConfig,
  env: Record<string, string | undefined> = process.env,
): string[] | null {
  if (!config.publicHost && !config.companionHost) return null;
  let canonical: string | null = null;
  try {
    canonical = env.NEXTAUTH_URL ? normalizeHost(new URL(env.NEXTAUTH_URL).host) : null;
  } catch {
    canonical = null;
  }
  return [config.publicHost, config.internalHost, canonical, ...config.redirectHosts, config.companionHost].filter(
    (h): h is string => !!h,
  );
}

/**
 * A `?lang=` the server can honour, or null.
 *
 * components/shell/locale-from-query.tsx applies the parameter in the browser,
 * which is too late when the first response is a redirect: the published-agents
 * index redirects to the single agent, that redirects to its sign-in page, and
 * neither carries the query along. A link ending in `?lang=en` then arrived in
 * the default language. The proxy sets the locale cookie on the first response
 * instead, so the choice survives however many redirects follow.
 */
export function localeFromSearch(value: string | null | undefined): Locale | null {
  if (!value) return null;
  const wanted = value.trim().toLowerCase();
  return (locales as readonly string[]).includes(wanted) ? (wanted as Locale) : null;
}
