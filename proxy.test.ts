import { afterEach, describe, expect, it, vi } from "vitest";

// Next's matcher helper (unstable_doesMiddlewareMatch, used below) expects the
// AsyncLocalStorage global that its server runtime installs, before next/server
// is first loaded.
await vi.hoisted(async () => {
  const { AsyncLocalStorage } = await import("node:async_hooks");
  (globalThis as { AsyncLocalStorage?: unknown }).AsyncLocalStorage ??= AsyncLocalStorage;
});

import { buildCsp } from "./proxy";

/**
 * Regression for the ALGI report of 2026-09-23: the meeting video player
 * rendered a blank 0:00 <video> because the CSP media-src only allowed
 * 'self' and blob:, while Recall's mixed-video download URLs live on
 * regional S3 hosts (e.g. eu-central-1-recallai-production-bot-data.s3
 * .amazonaws.com) and the deployment's own presigned URLs live on the
 * COMPANION_S3_ENDPOINT origin. Same directive also gated the local-copy
 * video and the Whisper-upload <audio> preview.
 */
function mediaSrc(csp: string): string {
  const directive = csp
    .split("; ")
    .find((d) => d.startsWith("media-src "));
  if (!directive) throw new Error("media-src directive missing");
  return directive.slice("media-src ".length);
}

describe("buildCsp media-src", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("keeps 'self' and blob: (chat TTS plays object URLs)", () => {
    vi.stubEnv("COMPANION_S3_ENDPOINT", "https://minio.api.example.com");
    const sources = mediaSrc(buildCsp()).split(" ");
    expect(sources).toContain("'self'");
    expect(sources).toContain("blob:");
  });

  it("allows the deployment's S3 origin so presigned audio/video can play", () => {
    vi.stubEnv("COMPANION_S3_ENDPOINT", "https://minio.api.example.com/some/path");
    expect(mediaSrc(buildCsp()).split(" ")).toContain("https://minio.api.example.com");
  });

  it("allows Recall's regional S3 buckets for on-demand meeting video", () => {
    vi.stubEnv("COMPANION_S3_ENDPOINT", "https://minio.api.example.com");
    expect(mediaSrc(buildCsp()).split(" ")).toContain("https://*.amazonaws.com");
  });

  it("emits no empty token when COMPANION_S3_ENDPOINT is unset", () => {
    vi.stubEnv("COMPANION_S3_ENDPOINT", "");
    expect(mediaSrc(buildCsp())).toBe("'self' blob: https://*.amazonaws.com");
  });
});

/**
 * Regression for the Metzler & Vater report of 2026-11-27: attaching a Word
 * file showed "This content is blocked" in the files panel. The Office
 * preview frames a PDF rendered by the backend
 * (/sessions/:id/file/preview-pdf), and frame-src did not list the backend
 * origin. The origin comes from BACKEND at request time, so one image serves
 * every deployment.
 */
describe("buildCsp frame-src", () => {
  afterEach(() => {
    vi.unstubAllEnvs();
  });

  const frameSrc = (csp: string): string[] => {
    const directive = csp.split("; ").find((d) => d.startsWith("frame-src "));
    if (!directive) throw new Error("frame-src directive missing");
    return directive.slice("frame-src ".length).split(" ");
  };

  it("allows the backend origin so the Office preview PDF can be framed", () => {
    vi.stubEnv("BACKEND", "https://api.imp.example.com/some/path");
    expect(frameSrc(buildCsp())).toContain("https://api.imp.example.com");
  });

  it("emits no empty token when BACKEND is unset", () => {
    vi.stubEnv("BACKEND", "");
    vi.stubEnv("COMPANION_S3_ENDPOINT", "");
    expect(frameSrc(buildCsp())).toEqual(["'self'", "blob:", "https://accounts.google.com"]);
  });
});

/**
 * One deployment under several hostnames (lib/host-routing.ts holds the rules
 * and their unit tests). These run the proxy itself, because the parts that
 * went wrong on paper are the ones the rules cannot see: whether the query
 * survives a redirect, whether a rewrite still carries the CSP, and whether
 * ?lang= reaches a cookie before the page's own redirects drop it.
 */
describe("proxy host routing", () => {
  const HOSTS = {
    EXULU_PUBLIC_HOST: "newton.example.com",
    EXULU_INTERNAL_HOST: "newton-intern.example.com",
    EXULU_REDIRECT_HOSTS: "old-123.run.app",
  };

  const run = async (host: string, path: string, headers: Record<string, string> = {}) => {
    for (const [key, value] of Object.entries(HOSTS)) vi.stubEnv(key, value);
    const { NextRequest } = await import("next/server");
    const { default: proxy } = await import("./proxy");
    return proxy(new NextRequest(`https://${host}${path}`, { headers: { host, ...headers } }));
  };

  afterEach(() => {
    vi.unstubAllEnvs();
  });

  it("rewrites the public root to the published agents and keeps the query", async () => {
    const res = await run("newton.example.com", "/?lang=en");
    expect(res.status).toBe(200);
    const rewrite = new URL(res.headers.get("x-middleware-rewrite")!);
    expect(rewrite.pathname).toBe("/public/agents");
    expect(rewrite.searchParams.get("lang")).toBe("en");
    expect(res.headers.get("location")).toBeNull();
    expect(res.headers.get("content-security-policy")).toContain("default-src 'self'");
  });

  it("writes ?lang= to the locale cookie so it survives the page's redirects", async () => {
    const res = await run("newton.example.com", "/?lang=en");
    expect(res.headers.get("set-cookie")).toMatch(/NEXT_LOCALE=en/);
    expect(res.headers.get("x-middleware-request-x-locale")).toBe("en");
  });

  it("does not set a cookie for an unsupported or absent language", async () => {
    expect((await run("newton.example.com", "/?lang=fr")).headers.get("set-cookie")).toBeNull();
    expect((await run("newton.example.com", "/public/agents")).headers.get("set-cookie")).toBeNull();
  });

  it("answers 404 for an internal route on the public host", async () => {
    for (const path of ["/login", "/chat", "/intern/agents", "/agents/edit/abc"]) {
      const res = await run("newton.example.com", path);
      expect(res.status).toBe(404);
      expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    }
  });

  it("is not talked out of the 404 by a forged X-Forwarded-Host", async () => {
    const res = await run("newton.example.com", "/chat", {
      "x-forwarded-host": "newton-intern.example.com",
    });
    expect(res.status).toBe(404);
  });

  it("serves the public surface with and without a trailing slash", async () => {
    for (const path of ["/public/agents", "/public/agents/"]) {
      const res = await run("newton.example.com", path);
      expect(res.status).toBe(200);
      expect(res.headers.get("location")).toBeNull();
    }
  });

  it("serves the application on the internal host", async () => {
    const res = await run("newton-intern.example.com", "/chat");
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
  });

  it("sends the public surface from the internal host to the public one", async () => {
    const res = await run("newton-intern.example.com", "/public/agents/abc?lang=en");
    expect(res.status).toBe(307);
    expect(res.headers.get("location")).toBe("https://newton.example.com/public/agents/abc?lang=en");
  });

  it("redirects a former hostname by path, keeping path and query", async () => {
    const guest = await run("old-123.run.app", "/public/agents/abc?session=s1");
    expect(guest.headers.get("location")).toBe(
      "https://newton.example.com/public/agents/abc?session=s1",
    );
    const staff = await run("old-123.run.app", "/chat/abc?x=1");
    expect(staff.headers.get("location")).toBe("https://newton-intern.example.com/chat/abc?x=1");
  });

  it("changes nothing when no public host is configured", async () => {
    vi.stubEnv("EXULU_PUBLIC_HOST", "");
    const { NextRequest } = await import("next/server");
    const { default: proxy } = await import("./proxy");
    const res = await proxy(
      new NextRequest("https://anything.example.com/chat", { headers: { host: "anything.example.com" } }),
    );
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-rewrite")).toBeNull();
    expect(res.headers.get("location")).toBeNull();
  });
});

/**
 * The companion host: only released artifacts get through, everything else is
 * a 404. The backend is stubbed; what is under test is that the proxy asks,
 * fails closed, and never lets the key out.
 */
describe("proxy companion host", () => {
  const KEY = "k".repeat(32);
  const ENV = {
    EXULU_PUBLIC_HOST: "newton.example.com",
    EXULU_INTERNAL_HOST: "newton-intern.example.com",
    EXULU_COMPANION_HOST: "cockpit.example.com",
    EXULU_COMPANION_KEY: KEY,
    BACKEND: "http://backend.test",
  };

  const run = async (
    host: string,
    path: string,
    backendStatus = 204,
    headers: Record<string, string> = {},
  ) => {
    for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
    const fetchStub = vi.fn(async () => ({ status: backendStatus }) as Response);
    vi.stubGlobal("fetch", fetchStub);
    const { NextRequest } = await import("next/server");
    const { default: proxy } = await import("./proxy");
    const res = await proxy(
      new NextRequest(`https://${host}${path}`, { headers: { host, ...headers } }),
    );
    return { res, fetchStub };
  };

  const expectNoKey = async (res: Response) => {
    expect(await res.clone().text()).not.toContain(KEY);
    for (const value of res.headers.values()) expect(value).not.toContain(KEY);
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("lets a released artifact through and allows its origin in connect-src", async () => {
    const { res, fetchStub } = await run("cockpit.example.com", "/artifacts/sea-cockpit-pch");
    expect(res.status).toBe(200);
    expect(fetchStub).toHaveBeenCalledTimes(1);
    const csp = res.headers.get("content-security-policy")!;
    const connect = csp.split("; ").find((d) => d.startsWith("connect-src "))!;
    expect(connect.split(" ")).toContain("https://cockpit.example.com");
    await expectNoKey(res);
  });

  it("answers 404 without a login redirect when the share is not released", async () => {
    const { res } = await run("cockpit.example.com", "/artifacts/sea-cockpit-pch", 404);
    expect(res.status).toBe(404);
    expect(await res.clone().text()).toBe("Not found");
    expect(res.headers.get("location")).toBeNull();
    await expectNoKey(res);
  });

  it("answers 404 for everything else without asking the backend", async () => {
    for (const path of ["/chat", "/api/config", "/public/agents"]) {
      const { res, fetchStub } = await run("cockpit.example.com", path);
      expect(res.status).toBe(404);
      expect(fetchStub).not.toHaveBeenCalled();
      await expectNoKey(res);
    }
  });

  it("lets the sign-in routes through without asking the backend", async () => {
    for (const path of ["/api/auth/session", "/login"]) {
      const { res, fetchStub } = await run("cockpit.example.com", path);
      expect(res.status).toBe(200);
      expect(fetchStub).not.toHaveBeenCalled();
      await expectNoKey(res);
    }
  });

  it("leaves API responses on the internal host untouched", async () => {
    const { res, fetchStub } = await run("newton-intern.example.com", "/api/config");
    expect(res.status).toBe(200);
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(fetchStub).not.toHaveBeenCalled();
    await expectNoKey(res);
  });

  const connectSrc = (res: Response) =>
    res.headers.get("content-security-policy")!.split("; ").find((d) => d.startsWith("connect-src "))!.split(" ");

  it("closes an unreleased artifact asked for under a forwarded companion host on the internal host", async () => {
    const { res } = await run("newton-intern.example.com", "/artifacts/x", 404, {
      "x-forwarded-host": "cockpit.example.com",
    });
    expect(res.status).toBe(404);
    expect(await res.clone().text()).toBe("Not found");
    await expectNoKey(res);
  });

  it("closes /login under a forwarded companion host on the public host", async () => {
    const { res, fetchStub } = await run("newton.example.com", "/login", 204, {
      "x-forwarded-host": "cockpit.example.com",
    });
    expect(res.status).toBe(404);
    expect(fetchStub).not.toHaveBeenCalled();
    expect(connectSrc(res)).not.toContain("https://cockpit.example.com");
    await expectNoKey(res);
  });

  it("does not widen the CSP of the public host for a forged forwarded companion host", async () => {
    const { res } = await run("newton.example.com", "/favicon.ico", 204, {
      "x-forwarded-host": "cockpit.example.com",
    });
    expect(res.status).toBe(200);
    expect(connectSrc(res)).not.toContain("https://cockpit.example.com");
  });

  it("allows the companion origin when a forwarded companion host opens a released artifact", async () => {
    const { res } = await run("newton-intern.example.com", "/artifacts/x", 204, {
      "x-forwarded-host": "cockpit.example.com",
    });
    expect(res.status).toBe(200);
    expect(connectSrc(res)).toContain("https://cockpit.example.com");
  });

  it("does not allow the companion origin on other hosts", async () => {
    const { res } = await run("newton-intern.example.com", "/chat");
    expect(connectSrc(res)).not.toContain("https://cockpit.example.com");
  });
});


/**
 * /_next/image: Next's optimizer fetches its `url` with a header-less internal
 * request, so the companion host has to be closed on the outer request. The
 * proxy only sees that request when the matcher includes it.
 */
describe("proxy /_next/image", () => {
  const ENV = {
    EXULU_PUBLIC_HOST: "newton.example.com",
    EXULU_INTERNAL_HOST: "newton-intern.example.com",
    EXULU_COMPANION_HOST: "cockpit.example.com",
    BACKEND: "http://backend.test",
  };
  const OPTIMISE_ARTIFACT = "/_next/image?url=%2Fartifacts%2Fx%2Fcontent&w=640&q=75";

  const run = async (host: string, path: string) => {
    for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
    const fetchStub = vi.fn(async () => ({ status: 204 }) as Response);
    vi.stubGlobal("fetch", fetchStub);
    const { NextRequest } = await import("next/server");
    const { default: proxy } = await import("./proxy");
    const res = await proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
    return { res, fetchStub };
  };

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it("is seen by the proxy; static chunks still are not", async () => {
    const { unstable_doesMiddlewareMatch } = await import("next/experimental/testing/server");
    const { config } = await import("./proxy");
    expect(unstable_doesMiddlewareMatch({ config, url: OPTIMISE_ARTIFACT })).toBe(true);
    expect(unstable_doesMiddlewareMatch({ config, url: "/_next/static/chunks/main.js" })).toBe(false);
    expect(unstable_doesMiddlewareMatch({ config, url: "/artifacts/x/content" })).toBe(true);
  });

  it("answers 404 on the companion host without asking the backend", async () => {
    const { res, fetchStub } = await run("cockpit.example.com", OPTIMISE_ARTIFACT);
    expect(res.status).toBe(404);
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("passes on the internal host untouched: no CSP, no request headers", async () => {
    const { res, fetchStub } = await run("newton-intern.example.com", OPTIMISE_ARTIFACT);
    expect(res.status).toBe(200);
    expect(res.headers.get("x-middleware-next")).toBe("1");
    expect(res.headers.get("content-security-policy")).toBeNull();
    expect(res.headers.get("x-middleware-override-headers")).toBeNull();
    expect(res.headers.get("set-cookie")).toBeNull();
    expect(fetchStub).not.toHaveBeenCalled();
  });

  it("serves a public asset on the public host, untouched, and closes anything else there", async () => {
    const ok = (await run("newton.example.com", "/_next/image?url=%2Fassets%2Flogo.png&w=64&q=75")).res;
    expect(ok.status).toBe(200);
    expect(ok.headers.get("content-security-policy")).toBeNull();
    expect((await run("newton.example.com", OPTIMISE_ARTIFACT)).res.status).toBe(404);
  });
});

/**
 * Responses served under the companion rules carry their own CSP, with no
 * origin taken from internal configuration (backend, Uppy's S3, Redis,
 * feedback); other hosts keep the full policy byte for byte.
 */
describe("proxy companion CSP", () => {
  const ENV = {
    EXULU_PUBLIC_HOST: "newton.example.com",
    EXULU_INTERNAL_HOST: "newton-intern.example.com",
    EXULU_COMPANION_HOST: "cockpit.example.com",
    BACKEND: "https://backend.internal.example.com",
    COMPANION_S3_ENDPOINT: "https://s3.internal.example.com",
    REDIS_HOST: "https://redis.internal.example.com",
    FEEDBACK_BACKEND: "https://feedback.internal.example.com",
    EXULU_COMPANION_KEY: "k".repeat(32),
  };
  const INTERNAL = [
    "backend.internal.example.com",
    "s3.internal.example.com",
    "redis.internal.example.com",
    "feedback.internal.example.com",
  ];

  const run = async (host: string, path: string, backendStatus = 204) => {
    for (const [key, value] of Object.entries(ENV)) vi.stubEnv(key, value);
    vi.stubGlobal("fetch", vi.fn(async () => ({ status: backendStatus }) as Response));
    const { NextRequest } = await import("next/server");
    const { default: proxy } = await import("./proxy");
    return proxy(new NextRequest(`https://${host}${path}`, { headers: { host } }));
  };

  const directive = (csp: string, name: string) =>
    csp.split("; ").find((d) => d.startsWith(`${name} `))!.split(" ").slice(1);

  afterEach(() => {
    vi.unstubAllEnvs();
    vi.unstubAllGlobals();
  });

  it.each([
    ["a 404 on the companion host", "/chat", 204, 404],
    ["/login on the companion host", "/login", 204, 200],
    ["a released artifact", "/artifacts/sea-cockpit-pch", 204, 200],
    ["an unreleased artifact", "/artifacts/sea-cockpit-pch", 404, 404],
  ])("names no internal origin on %s", async (_label, path, backendStatus, status) => {
    const res = await run("cockpit.example.com", path, backendStatus);
    expect(res.status).toBe(status);
    const csp = res.headers.get("content-security-policy")!;
    for (const origin of INTERNAL) expect(csp).not.toContain(origin);
    expect(csp).not.toContain("accounts.google.com");
    expect(directive(csp, "connect-src")).toContain("https://cockpit.example.com");
    for (const name of ["img-src", "media-src", "frame-src"]) {
      expect(directive(csp, name)).toContain("https://cockpit.example.com");
    }
    expect(directive(csp, "default-src")).toEqual(["'self'"]);
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("object-src 'none'");
  });

  // The policy the internal host sent before the companion policy existed,
  // captured from proxy.ts at 80b613fe with the ENV above (tests run outside
  // production, so the dev-only sources are in).
  const INTERNAL_POLICY_BEFORE =
    "default-src 'self'; script-src 'self' 'unsafe-inline' 'wasm-unsafe-eval' 'unsafe-eval' https://cdn.jsdelivr.net https://accounts.google.com https://apis.google.com; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; img-src 'self' data: blob: https://*.googleusercontent.com https://backend.internal.example.com https://redis.internal.example.com https://s3.internal.example.com https://feedback.internal.example.com; font-src 'self' data: https://fonts.gstatic.com; connect-src 'self' https://accounts.google.com https://www.googleapis.com https://admin.googleapis.com https://backend.internal.example.com https://redis.internal.example.com https://s3.internal.example.com https://feedback.internal.example.com ws: wss:; frame-src 'self' blob: https://accounts.google.com https://backend.internal.example.com https://s3.internal.example.com; media-src 'self' blob: https://s3.internal.example.com https://*.amazonaws.com; frame-ancestors 'none'; base-uri 'self'; form-action 'self'; object-src 'none'; upgrade-insecure-requests";

  it("keeps the full policy on the internal host, byte for byte", async () => {
    const res = await run("newton-intern.example.com", "/chat");
    expect(res.headers.get("content-security-policy")).toBe(INTERNAL_POLICY_BEFORE);
  });

  it("keeps the full policy on a 404 of the public host", async () => {
    const notOpened = await run("newton.example.com", "/chat");
    expect(notOpened.status).toBe(404);
    expect(notOpened.headers.get("content-security-policy")).toBe(INTERNAL_POLICY_BEFORE);
  });
});
