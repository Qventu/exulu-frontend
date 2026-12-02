import { describe, test, expect, beforeEach, vi } from "vitest";
import { GET } from "./route";

let requestHeaders: Record<string, string> = {};
vi.mock("next/headers", () => ({
  headers: async () => new Headers(requestHeaders),
}));

describe("/manifest.webmanifest", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    requestHeaders = { host: "app.test" };
    vi.stubEnv("BACKEND", "http://backend.test");
  });

  test("serves the manifest content type", async () => {
    const res = await GET();
    expect(res.headers.get("Content-Type")).toBe("application/manifest+json");
  });

  test("points the icon at the backend favicon", async () => {
    const res = await GET();
    const json = await res.json();
    expect(json.icons).toEqual([
      {
        src: "http://backend.test/favicon.png",
        sizes: "512x512",
        type: "image/png",
      },
    ]);
  });

  test("uses APP_NAME for name and short_name", async () => {
    vi.stubEnv("APP_NAME", "Acme Agents");
    const res = await GET();
    const json = await res.json();
    expect(json.name).toBe("Acme Agents");
    expect(json.short_name).toBe("Acme Agents");
  });

  test("defaults the name to IMP when APP_NAME is unset", async () => {
    vi.stubEnv("APP_NAME", undefined);
    const res = await GET();
    const json = await res.json();
    expect(json.name).toBe("IMP");
    expect(json.short_name).toBe("IMP");
  });

  test("is installable: standalone display and root start_url", async () => {
    const res = await GET();
    const json = await res.json();
    expect(json.display).toBe("standalone");
    expect(json.start_url).toBe("/");
  });

  describe("companion host", () => {
    beforeEach(() => {
      vi.stubEnv("EXULU_COMPANION_HOST", "companion.test");
    });

    test("by Host: same-origin icon only, no backend origin anywhere", async () => {
      requestHeaders = { host: "companion.test" };
      const res = await GET();
      const text = JSON.stringify(await res.json());
      expect(text).not.toContain("backend.test");
      const json = JSON.parse(text);
      expect(json.icons).toEqual([{ src: "/favicon.ico", sizes: "any", type: "image/x-icon" }]);
      expect(res.headers.get("Content-Type")).toBe("application/manifest+json");
    });

    test("by X-Forwarded-Host: same-origin icon only", async () => {
      requestHeaders = { host: "app.test", "x-forwarded-host": "companion.test" };
      const text = JSON.stringify(await (await GET()).json());
      expect(text).not.toContain("backend.test");
    });

    test("other hosts are unchanged while the companion host is configured", async () => {
      requestHeaders = { host: "app.test" };
      const json = await (await GET()).json();
      expect(json.icons[0].src).toBe("http://backend.test/favicon.png");
    });
  });
});
