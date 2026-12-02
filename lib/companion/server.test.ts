import { describe, expect, test, vi } from "vitest";
import { companionOrigin, isReleasedExternally } from "./server";

const env = {
  BACKEND: "http://backend.test",
  EXULU_COMPANION_KEY: "k".repeat(32),
  EXULU_COMPANION_HOST: "Cockpit.Example.com",
};
const res = (status: number) => vi.fn(async () => ({ status }) as Response);

describe("isReleasedExternally", () => {
  test("204 is released and the key travels in the header", async () => {
    const f = res(204);
    expect(await isReleasedExternally("sea cockpit", { env, fetch: f })).toBe(true);
    expect(f).toHaveBeenCalledWith(
      "http://backend.test/shared-artifacts/sea%20cockpit/external",
      expect.objectContaining({
        headers: { "x-exulu-companion": "k".repeat(32) },
        redirect: "manual",
        cache: "no-store",
      }),
    );
  });

  test.each([200, 302, 404, 410, 500])("%i is not released", async (s) =>
    expect(await isReleasedExternally("a", { env, fetch: res(s) })).toBe(false),
  );

  test("a rejected fetch or timeout is not released", async () =>
    expect(
      await isReleasedExternally("a", {
        env,
        fetch: vi.fn(async () => {
          throw new DOMException("t", "TimeoutError");
        }),
      }),
    ).toBe(false));

  test("no key or no backend: false, fetch not called", async () => {
    const f = res(204);
    expect(await isReleasedExternally("a", { env: { BACKEND: "http://b" }, fetch: f })).toBe(false);
    expect(await isReleasedExternally("a", { env: { EXULU_COMPANION_KEY: "k" }, fetch: f })).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});

describe("companionOrigin", () => {
  test("builds an https origin from a bare host only", () => {
    expect(companionOrigin(env)).toBe("https://cockpit.example.com");
    expect(companionOrigin({ EXULU_COMPANION_HOST: "cockpit.example.com:8443" })).toBe(
      "https://cockpit.example.com:8443",
    );
    expect(companionOrigin({ EXULU_COMPANION_HOST: "https://x/y" })).toBeNull();
    expect(companionOrigin({})).toBeNull();
  });
});
