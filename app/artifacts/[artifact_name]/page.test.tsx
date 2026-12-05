import { beforeEach, describe, expect, test, vi } from "vitest";

const getServerSession = vi.fn();
const viewer = vi.fn();
const hostHeader = { value: "imp.intern" };
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
vi.mock("next/headers", () => ({
  cookies: async () => ({ get: () => undefined }),
  headers: async () => new Headers({ host: hostHeader.value }),
}));
vi.mock("next/navigation", () => ({
  redirect: () => { throw new Error("redirect"); },
  notFound: () => { throw new Error("notFound"); },
}));
vi.mock("@/app/api/auth/[...nextauth]/options", () => ({ getAuthOptions: async () => ({}) }));
vi.mock("@/lib/server-side-auth-check", () => ({ serverSideAuthCheck: async () => ({ id: 1 }) }));
vi.mock("@/lib/companion/account", () => ({ isCompanionViewer: (e: unknown) => viewer(e) }));
vi.mock("./artifact-frame", () => ({ ArtifactFrame: () => null }));
vi.mock("./password-gate", () => ({ PasswordGate: () => null }));
vi.mock("./ui", () => ({ Centered: () => null, AutoDownload: () => null }));

import ArtifactPage from "./page";

const params = Promise.resolve({ artifact_name: "my-artifact" });

function stubFetch() {
  const fetchMock = vi.fn(async (url: string) => {
    if (String(url).endsWith("/meta")) {
      return { ok: true, status: 200, json: async () => ({ auth_mode: "regular", filename: "a.html", is_html: true }) } as any;
    }
    return { ok: true, status: 200, text: async () => "<p>hi</p>" } as any;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}
const contentFetched = (m: ReturnType<typeof stubFetch>) => m.mock.calls.some(([u]) => String(u).endsWith("/content"));
const titleOf = (el: any) => el?.props?.title;

describe("artifact page gate", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("BACKEND", "http://backend.test");
    vi.stubEnv("EXULU_COMPANION_HOST", "cockpit.example.com");
    viewer.mockReset();
    hostHeader.value = "imp.intern";
    getServerSession.mockReset().mockResolvedValue({ user: { jwt: "jwt-abc", email: "a@b.test" } });
  });

  test("companion host, viewer denied: no access, content never fetched", async () => {
    hostHeader.value = "cockpit.example.com";
    viewer.mockResolvedValue(false);
    const f = stubFetch();
    const el = await ArtifactPage({ params });
    expect(titleOf(el)).toBe("You don't have access to this artifact");
    expect(contentFetched(f)).toBe(false);
  });

  test("companion host, viewer allowed: content is fetched", async () => {
    hostHeader.value = "cockpit.example.com";
    viewer.mockResolvedValue(true);
    const f = stubFetch();
    const el = await ArtifactPage({ params });
    expect(contentFetched(f)).toBe(true);
    expect(el?.props?.title).toBe("a.html");
  });

  test("companion host, no token: no account lookup", async () => {
    hostHeader.value = "cockpit.example.com";
    getServerSession.mockResolvedValue({ user: { email: "a@b.test" } });
    stubFetch();
    const el = await ArtifactPage({ params });
    expect(titleOf(el)).toBe("You don't have access to this artifact");
    expect(viewer).not.toHaveBeenCalled();
  });

  test("internal host: no companion check, content fetched as before", async () => {
    const f = stubFetch();
    const el = await ArtifactPage({ params });
    expect(viewer).not.toHaveBeenCalled();
    expect(contentFetched(f)).toBe(true);
    expect(el?.props?.title).toBe("a.html");
  });
});
