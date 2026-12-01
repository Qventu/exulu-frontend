import { beforeEach, describe, expect, test, vi } from "vitest";

const getServerSession = vi.fn();
const cookieGet = vi.fn();
vi.mock("next-auth", () => ({ getServerSession: () => getServerSession() }));
vi.mock("next/headers", () => ({ cookies: async () => ({ get: cookieGet }) }));
vi.mock("@/app/api/auth/[...nextauth]/options", () => ({ getAuthOptions: async () => ({}) }));

import { GET } from "./route";

/**
 * The content proxy forwards `?preview=1` — and only that — to the backend,
 * which counts every other content request as an open of the artifact.
 */

const params = Promise.resolve({ artifact_name: "my artifact" });
const req = (query = "") => ({ nextUrl: new URL(`http://imp.test/artifacts/my%20artifact/content${query}`) }) as any;

function stubFetch(authMode: "public" | "password" | "regular" = "regular", contentStatus = 200) {
  const fetchMock = vi.fn(async (url: string, _init?: { headers?: Record<string, string> }) => {
    if (String(url).endsWith("/meta")) return { ok: true, status: 200, json: async () => ({ auth_mode: authMode }) } as any;
    return {
      ok: contentStatus < 300,
      status: contentStatus,
      arrayBuffer: async () => new TextEncoder().encode("<p>hi</p>").buffer,
      headers: new Headers({ "content-type": "text/html", "content-disposition": 'inline; filename="a.html"' }),
    } as any;
  });
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const contentCall = (fetchMock: ReturnType<typeof stubFetch>) => fetchMock.mock.calls.find(([url]) => !String(url).endsWith("/meta"))!;

describe("/artifacts/[name]/content", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("BACKEND", "http://backend.test");
    getServerSession.mockReset().mockResolvedValue({ user: { jwt: "jwt-abc" } });
    cookieGet.mockReset().mockReturnValue({ value: "pw" });
  });

  test("an ordinary request reaches the backend without the flag, so it counts as an open", async () => {
    const fetchMock = stubFetch();
    const res = await GET(req(), { params });
    expect(res.status).toBe(200);
    expect(contentCall(fetchMock)[0]).toBe("http://backend.test/shared-artifacts/my%20artifact/content");
    expect(contentCall(fetchMock)[1]?.headers).toEqual({ Authorization: "Bearer jwt-abc" });
    expect(res.headers.get("Content-Type")).toBe("text/html");
    expect(res.headers.get("Cache-Control")).toBe("private, no-store");
  });

  test("?preview=1 is forwarded to the backend, with the same credential", async () => {
    const fetchMock = stubFetch();
    const res = await GET(req("?preview=1"), { params });
    expect(res.status).toBe(200);
    expect(contentCall(fetchMock)[0]).toBe("http://backend.test/shared-artifacts/my%20artifact/content?preview=1");
    expect(contentCall(fetchMock)[1]?.headers).toEqual({ Authorization: "Bearer jwt-abc" });
    // The meta lookup is not a content request and carries no flag.
    expect(fetchMock.mock.calls[0]![0]).toBe("http://backend.test/shared-artifacts/my%20artifact/meta");
  });

  test("the flag is forwarded for password and public shares alike", async () => {
    const password = stubFetch("password");
    await GET(req("?preview=1"), { params });
    expect(contentCall(password)[0]).toMatch(/\/content\?preview=1$/);
    expect(contentCall(password)[1]?.headers).toEqual({ "x-share-password": "pw" });

    const pub = stubFetch("public");
    await GET(req("?preview=1"), { params });
    expect(contentCall(pub)[0]).toMatch(/\/content\?preview=1$/);
    expect(contentCall(pub)[1]?.headers).toEqual({});
  });

  test("nothing but the exact flag reaches the backend's query string", async () => {
    for (const query of ["?preview=0", "?preview=true", "?preview=", "?other=1&x=%26preview%3D1", "?preview=1x"]) {
      const fetchMock = stubFetch();
      await GET(req(query), { params });
      expect(contentCall(fetchMock)[0]).toBe("http://backend.test/shared-artifacts/my%20artifact/content");
    }
    // Extra parameters next to the flag are dropped; the flag still goes through.
    const fetchMock = stubFetch();
    await GET(req("?preview=1&s3key=other&redirect=http://evil.test"), { params });
    expect(contentCall(fetchMock)[0]).toBe("http://backend.test/shared-artifacts/my%20artifact/content?preview=1");
  });

  test("a preview still needs the viewer's session", async () => {
    getServerSession.mockResolvedValue(null);
    const fetchMock = stubFetch();
    const res = await GET(req("?preview=1"), { params });
    expect(res.status).toBe(401);
    expect(fetchMock.mock.calls.some(([url]) => String(url).includes("/content"))).toBe(false);
  });
});
