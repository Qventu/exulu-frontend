import { readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

import {
  PUBLIC_ASSET_ROOTS,
  decideHostRouting,
  isCompanionRequest,
  knownHosts,
  localeFromSearch,
  normalizeHost,
  publicSurfaceElsewhere,
  readHostRoutingConfig,
  servedUnderCompanionRules,
  type HostRoutingConfig,
} from "./host-routing";

const config: HostRoutingConfig = {
  publicHost: "newton.example.com",
  internalHost: "newton-intern.example.com",
  redirectHosts: ["old-123.run.app"],
  companionHost: null,
};

const on = (host: string, pathname: string) => decideHostRouting(host, pathname, config);

describe("host routing — public host", () => {
  it("serves the published agents at the root, as a rewrite", () => {
    expect(on("newton.example.com", "/")).toEqual({
      kind: "rewrite",
      pathname: "/public/agents",
    });
  });

  it.each([
    "/public/agents",
    "/public/agents/",
    "/public/agents/abc",
    "/public/agents/abc/auth",
    "/public/agents/abc/chat",
    "/public/agents/abc/link/whatsapp",
  ])("keeps %s reachable, so links already sent out do not break", (pathname) => {
    expect(on("newton.example.com", pathname)).toEqual({ kind: "next" });
  });

  it.each([
    "/login",
    "/chat",
    "/agents",
    "/agents/edit/abc",
    "/intern/agents",
    "/users",
    "/configuration",
    "/artifacts/open/report.pdf",
    "/some/new/route/nobody/listed",
  ])("closes the internal route %s", (pathname) => {
    expect(on("newton.example.com", pathname)).toEqual({ kind: "notFound" });
  });

  it("does not mistake a path that merely starts with the letters for the public surface", () => {
    expect(on("newton.example.com", "/publications")).toEqual({ kind: "notFound" });
    expect(on("newton.example.com", "/public-internal")).toEqual({ kind: "notFound" });
  });

  it.each(["/exulu_logo.svg", "/fonts/inter.woff2", "/agent-idle.json", "/favicon.ico"])(
    "lets the asset %s through",
    (pathname) => {
      expect(on("newton.example.com", pathname)).toEqual({ kind: "next" });
    },
  );

  it("matches the host regardless of case and port", () => {
    expect(on("NEWTON.example.com:443", "/chat")).toEqual({ kind: "notFound" });
  });
});

describe("host routing — internal host", () => {
  it.each(["/", "/login", "/chat", "/agents/edit/abc"])("serves %s as before", (pathname) => {
    expect(on("newton-intern.example.com", pathname)).toEqual({ kind: "next" });
  });

  it("sends the public surface to its own host", () => {
    // Also what an external account hits here: the (application) layout
    // redirects it to /public/agents, and that leaves the internal host.
    expect(on("newton-intern.example.com", "/public/agents")).toEqual({
      kind: "redirect",
      host: "newton.example.com",
    });
  });
});

describe("host routing — former hostnames", () => {
  it("sends public links to the public host", () => {
    expect(on("old-123.run.app", "/public/agents/abc")).toEqual({
      kind: "redirect",
      host: "newton.example.com",
    });
  });

  it("sends everything else to the internal host", () => {
    for (const pathname of ["/", "/login", "/chat/abc"]) {
      expect(on("old-123.run.app", pathname)).toEqual({
        kind: "redirect",
        host: "newton-intern.example.com",
      });
    }
  });

  it("leaves non-public paths alone when there is no internal host to send them to", () => {
    expect(
      decideHostRouting("old-123.run.app", "/chat", { ...config, internalHost: null }),
    ).toEqual({ kind: "next" });
  });
});

describe("host routing — everything else", () => {
  it("is off entirely without a public host", () => {
    const off: HostRoutingConfig = { publicHost: null, internalHost: null, redirectHosts: [], companionHost: null };
    for (const pathname of ["/", "/chat", "/public/agents"]) {
      expect(decideHostRouting("anything.example.com", pathname, off)).toEqual({ kind: "next" });
    }
  });

  it("leaves unknown hosts alone, so local development keeps working", () => {
    expect(on("localhost:3000", "/")).toEqual({ kind: "next" });
    expect(on("localhost:3000", "/chat")).toEqual({ kind: "next" });
    expect(on("10.0.0.5", "/")).toEqual({ kind: "next" });
  });

  it("does nothing without a Host header rather than guessing", () => {
    expect(decideHostRouting(null, "/chat", config)).toEqual({ kind: "next" });
  });
});

describe("configuration", () => {
  it("reads and normalizes the three variables", () => {
    expect(
      readHostRoutingConfig({
        EXULU_PUBLIC_HOST: " Newton.Example.com ",
        EXULU_INTERNAL_HOST: "newton-intern.example.com:443",
        EXULU_REDIRECT_HOSTS: "old-123.run.app, , other.run.app",
      }),
    ).toEqual({
      publicHost: "newton.example.com",
      internalHost: "newton-intern.example.com",
      redirectHosts: ["old-123.run.app", "other.run.app"],
      companionHost: null,
    });
  });

  it("treats empty values as unset", () => {
    expect(readHostRoutingConfig({ EXULU_PUBLIC_HOST: "" })).toEqual({
      publicHost: null,
      internalHost: null,
      redirectHosts: [],
      companionHost: null,
    });
  });

  it("reads the companion host through normalizeHost", () => {
    expect(readHostRoutingConfig({ EXULU_COMPANION_HOST: " Cockpit.Example.com:443 " }).companionHost).toBe(
      "cockpit.example.com",
    );
  });

  it("takes the first entry of a forwarded host list", () => {
    expect(normalizeHost("newton.example.com, proxy.internal")).toBe("newton.example.com");
  });

  it("lists the hosts the auth route may answer for", () => {
    expect(knownHosts(config, { NEXTAUTH_URL: "https://newton-intern.example.com" })).toEqual([
      "newton.example.com",
      "newton-intern.example.com",
      "newton-intern.example.com",
      "old-123.run.app",
    ]);
    expect(knownHosts({ publicHost: null, internalHost: null, redirectHosts: [], companionHost: null }, {})).toBeNull();
  });
});

describe("asset allowlist", () => {
  it("covers every top-level entry of public/, except the demo fixtures", () => {
    // A logo or font added to public/ and forgotten here would 404 on the
    // public host only — the one place nobody on the team looks at daily.
    const entries = readdirSync(join(__dirname, "..", "public")).filter(
      (name) => !name.startsWith(".") && name !== "demo",
    );
    for (const name of entries) {
      expect(PUBLIC_ASSET_ROOTS as readonly string[]).toContain(`/${name}`);
    }
  });
});

describe("localeFromSearch", () => {
  it("accepts supported languages, tolerating case and whitespace", () => {
    expect(localeFromSearch("en")).toBe("en");
    expect(localeFromSearch(" DE ")).toBe("de");
  });

  it("ignores everything else", () => {
    for (const value of ["fr", "", null, undefined, "english"]) {
      expect(localeFromSearch(value)).toBeNull();
    }
  });
});

describe("host routing — companion host", () => {
  const withCompanion: HostRoutingConfig = { ...config, companionHost: "cockpit.example.com" };
  const comp = (p: string, fwd?: string) => decideHostRouting("cockpit.example.com", p, withCompanion, fwd);

  it.each(["/login", "/api/auth/session", "/api/auth/callback/credentials", "/fonts/inter.woff2", "/manifest.webmanifest"])(
    "companion host serves %s",
    (p) => expect(comp(p)).toEqual({ kind: "next" }),
  );

  it("an artifact and its two sub-routes are a release check", () => {
    expect(comp("/artifacts/sea-cockpit-pch")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
    expect(comp("/artifacts/sea-cockpit-pch/identity")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
    expect(comp("/artifacts/sea-cockpit-pch/content")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
    expect(comp("/artifacts/sea-cockpit-pch/")).toEqual({ kind: "companionArtifact", name: "sea-cockpit-pch" });
    expect(comp("/artifacts/sea-cockpit_pch.v2")).toEqual({ kind: "companionArtifact", name: "sea-cockpit_pch.v2" });
  });

  it.each([
    "/", "/chat", "/users", "/companion", "/public/agents", "/artifacts", "/artifacts/", "/artifacts/open",
    "/artifacts/open/x", "/artifacts/x/content/extra", "/artifacts/x/versions", "/artifacts/%E0%A4%A",
    "/artifacts/a%2Fb", "/artifacts/..%2F..%2Fx", "/artifacts/%2E%2E", "/artifacts/%5C", "/artifacts/a%20b", "/artifacts/.",
    "/artifacts//x", "/artifacts/x//content", "/artifacts/x/content//",
    "/api/config", "/api/public-auth/ensure-user", "/api/feedback/bug", "/api/skills",
  ])("companion host closes %s", (p) => expect(comp(p)).toEqual({ kind: "notFound" }));

  it("a forwarded host naming the companion only ever closes paths", () => {
    const via = (host: string, p: string) => decideHostRouting(host, p, withCompanion, "cockpit.example.com");
    expect(via("newton.example.com", "/login")).toEqual({ kind: "notFound" });
    expect(via("newton.example.com", "/artifacts/x")).toEqual({ kind: "notFound" });
    expect(via("newton.example.com", "/public/agents/1")).toEqual({ kind: "notFound" });
    expect(via("old-123.run.app", "/chat")).toEqual(decideHostRouting("old-123.run.app", "/chat", withCompanion));
    expect(via("old-123.run.app", "/chat").kind).toBe("redirect");
    expect(via("newton-intern.example.com", "/chat")).toEqual({ kind: "notFound" });
    expect(via("newton-intern.example.com", "/artifacts/x")).toEqual({ kind: "companionArtifact", name: "x" });
  });

  it("Host being the companion applies the companion rules whatever the forwarded host says", () => {
    expect(comp("/chat", "newton-intern.example.com")).toEqual({ kind: "notFound" });
    expect(comp("/chat")).toEqual({ kind: "notFound" });
    expect(comp("/artifacts/x", "newton.example.com")).toEqual({ kind: "companionArtifact", name: "x" });
  });

  it("companion rules work without a public host", () =>
    expect(
      decideHostRouting("cockpit.example.com", "/chat", { publicHost: null, internalHost: null, redirectHosts: [], companionHost: "cockpit.example.com" }),
    ).toEqual({ kind: "notFound" }));

  it("API paths keep today's behaviour on every other host", () => {
    expect(on("newton.example.com", "/api/public-auth/ensure-user")).toEqual({ kind: "next" });
    expect(on("old-123.run.app", "/api/config")).toEqual({ kind: "next" });
    expect(on("newton-intern.example.com", "/api/config")).toEqual({ kind: "next" });
  });

  it("other hosts are unchanged when a companion host is configured", () => {
    expect(decideHostRouting("newton.example.com", "/chat", withCompanion)).toEqual({ kind: "notFound" });
    expect(decideHostRouting("newton-intern.example.com", "/chat", withCompanion)).toEqual({ kind: "next" });
    expect(decideHostRouting("newton.example.com", "/", withCompanion)).toEqual({ kind: "rewrite", pathname: "/public/agents" });
  });

  it("knownHosts lists the companion, also without a public host", () =>
    expect(
      knownHosts({ publicHost: null, internalHost: null, redirectHosts: [], companionHost: "cockpit.example.com" }, {}),
    ).toEqual(["cockpit.example.com"]));

  it("isCompanionRequest reads host and forwarded host, port-insensitive", () => {
    expect(isCompanionRequest("cockpit.example.com:443", null, withCompanion)).toBe(true);
    expect(isCompanionRequest("x", "Cockpit.Example.com", withCompanion)).toBe(true);
    expect(isCompanionRequest("cockpit.example.com", null, { ...withCompanion, companionHost: null })).toBe(false);
  });
});

describe("servedUnderCompanionRules", () => {
  const cfg: HostRoutingConfig = { ...config, companionHost: "cockpit.example.com" };
  const served = (host: string, path: string, forwarded: string | null) =>
    servedUnderCompanionRules(host, decideHostRouting(host, path, cfg, forwarded), cfg);

  it("is true when the Host is the companion host", () => {
    expect(served("cockpit.example.com", "/login", null)).toBe(true);
  });

  it("is true for a forwarded companion host that opened an artifact", () => {
    expect(served("newton-intern.example.com", "/artifacts/x", "cockpit.example.com")).toBe(true);
  });

  it("is false for a forwarded companion host that was closed or not an artifact", () => {
    expect(served("newton.example.com", "/artifacts/x", "cockpit.example.com")).toBe(false);
    expect(served("newton.example.com", "/favicon.ico", "cockpit.example.com")).toBe(false);
    expect(served("newton-intern.example.com", "/public/agents", "cockpit.example.com")).toBe(false);
  });

  it("is false on other hosts and without a companion host", () => {
    expect(served("newton-intern.example.com", "/chat", null)).toBe(false);
    expect(servedUnderCompanionRules("x", { kind: "next" }, config)).toBe(false);
  });
});

/**
 * Next's image optimizer fetches its `url` parameter with a header-less
 * internal request, which no host rule can see. So /_next/image itself is
 * decided here, by host and by that parameter.
 */
describe("host routing — /_next/image", () => {
  const cfg: HostRoutingConfig = { ...config, companionHost: "cockpit.example.com" };
  const image = (host: string | null, search: string, forwarded?: string | null) =>
    decideHostRouting(host, "/_next/image", cfg, forwarded, search);

  it("is closed on the companion host whatever the url", () => {
    for (const search of [
      "?url=%2Fartifacts%2Fx%2Fcontent&w=640&q=75",
      "?url=%2Fassets%2Flogo.png&w=640&q=75",
      "",
    ]) {
      expect(image("cockpit.example.com", search)).toEqual({ kind: "notFound" });
    }
  });

  it("is closed under a forwarded companion host", () => {
    expect(image("newton-intern.example.com", "?url=%2Fassets%2Flogo.png&w=64&q=75", "cockpit.example.com")).toEqual({
      kind: "notFound",
    });
  });

  it.each([
    "/assets/logo.png",
    "/fonts/x.png",
    "/exulu_logo.svg",
    "/assets/sub/logo.png?v=2",
  ])("serves %s on the public host", (url) => {
    expect(image("newton.example.com", `?url=${encodeURIComponent(url)}&w=64&q=75`)).toEqual({ kind: "next" });
  });

  it.each([
    "/artifacts/x/content",
    "/public/agents/abc",
    "/chat",
    "//evil.example.com/a.png",
    "https://newton.example.com/assets/logo.png",
    "http://localhost/assets/logo.png",
    "/assets/../artifacts/x/content",
    "/assets/%2e%2e/artifacts/x/content",
    "/assets/..%2Fartifacts%2Fx%2Fcontent",
    "/assets\\..\\artifacts",
    "/assetsx/logo.png",
    "/assets/.\t./artifacts/x/content",
    "/assets/.\n./artifacts/x/content",
    "/assets/. ./artifacts/x/content",
    "/assets/logo.png\u007f",
    "",
  ])("closes url=%s on the public host", (url) => {
    expect(image("newton.example.com", `?url=${encodeURIComponent(url)}&w=64&q=75`)).toEqual({ kind: "notFound" });
  });

  it("closes the public host without a url parameter", () => {
    expect(image("newton.example.com", "?w=64&q=75")).toEqual({ kind: "notFound" });
    expect(decideHostRouting("newton.example.com", "/_next/image", cfg)).toEqual({ kind: "notFound" });
  });

  it("is unchanged on the internal host, former hosts, unknown hosts and without a Host", () => {
    const anyUrl = "?url=%2Fartifacts%2Fx%2Fcontent&w=640&q=75";
    expect(image("newton-intern.example.com", anyUrl)).toEqual({ kind: "next" });
    expect(image("old-123.run.app", anyUrl)).toEqual({ kind: "next" });
    expect(image("localhost", anyUrl)).toEqual({ kind: "next" });
    expect(image(null, anyUrl)).toEqual({ kind: "next" });
    expect(decideHostRouting("newton-intern.example.com", "/_next/image", cfg)).toEqual({ kind: "next" });
  });

  it("decides the optimizer's own header-less inner request as before", () => {
    // fetchInternalImage builds a mock request with no headers at all.
    expect(decideHostRouting(null, "/artifacts/x/content", cfg)).toEqual({ kind: "next" });
    expect(decideHostRouting(undefined, "/assets/logo.png", cfg)).toEqual({ kind: "next" });
  });
});

describe("publicSurfaceElsewhere", () => {
  it("is true on the internal hostname, a redirect host and any unknown host", () => {
    expect(publicSurfaceElsewhere("newton-intern.example.com", config)).toBe(true);
    expect(publicSurfaceElsewhere("NEWTON-INTERN.example.com:443", config)).toBe(true);
    expect(publicSurfaceElsewhere("old-123.run.app", config)).toBe(true);
    expect(publicSurfaceElsewhere("localhost:3000", config)).toBe(true);
  });

  it("is false on the public hostname itself", () => {
    expect(publicSurfaceElsewhere("newton.example.com", config)).toBe(false);
  });

  it("is false without a public hostname (one address for everything) or without a host", () => {
    const single: HostRoutingConfig = { ...config, publicHost: null };
    expect(publicSurfaceElsewhere("newton-intern.example.com", single)).toBe(false);
    expect(publicSurfaceElsewhere(null, config)).toBe(false);
    expect(publicSurfaceElsewhere(undefined, config)).toBe(false);
  });
});
