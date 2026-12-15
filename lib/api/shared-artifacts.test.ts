import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const demo = vi.hoisted(() => ({ on: false }));
vi.mock("@/lib/api/client", () => ({
  getUris: async () => ({ base: "http://backend.test", files: "http://backend.test" }),
  getToken: async () => "jwt-abc",
  request: vi.fn(),
}));
vi.mock("@/lib/demo/flag", () => ({ isDemoMode: () => demo.on }));

import { request } from "@/lib/api/client";

import { sharedArtifactsApi } from "./shared-artifacts";

/**
 * The artifact-library routes. The one with a rule of its own is /overview:
 * a backend that does not have it yet answers 404, and that is not an error
 * — the page falls back to the list it used before.
 */

const respond = (status: number, body?: unknown) => {
  const fetchMock = vi.fn(async (_url: string, _init?: RequestInit) => ({
    ok: status >= 200 && status < 300,
    status,
    statusText: "Status text",
    json: async () => {
      if (body === undefined) throw new Error("no body");
      return body;
    },
    blob: async () => new Blob(["bytes"]),
  }) as any);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
};

describe("sharedArtifactsApi.linked", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("asks the backend about the current agent, authenticated", async () => {
    const item = { id: "app", name: "tracker", keys: ["review"] };
    const get = respond(200, { items: [item] });
    expect(await sharedArtifactsApi.linked("a & b")).toEqual([item]);
    expect(get).toHaveBeenCalledWith("http://backend.test/shared-artifacts/linked?agentId=a%20%26%20b", { headers: { Authorization: "Bearer jwt-abc" } });
  });

  it("distinguishes a missing capability, an empty result and a refused request", async () => {
    respond(404);
    expect(await sharedArtifactsApi.linked("agent")).toBeNull();
    respond(200, { items: [] });
    expect(await sharedArtifactsApi.linked("agent")).toEqual([]);
    respond(403, { detail: "Denied" });
    await expect(sharedArtifactsApi.linked("agent")).rejects.toThrow("Denied");
  });
});

describe("sharedArtifactsApi.overview", () => {
  beforeEach(() => {
    demo.on = false;
  });
  afterEach(() => vi.unstubAllGlobals());

  it("returns the items of the overview, authenticated", async () => {
    const fetchMock = respond(200, { items: [{ id: "1", name: "a" }] });
    expect(await sharedArtifactsApi.overview()).toEqual({ items: [{ id: "1", name: "a" }] });
    expect(fetchMock).toHaveBeenCalledWith("http://backend.test/shared-artifacts/overview", { headers: { Authorization: "Bearer jwt-abc" } });
  });

  it("resolves null on 404 — an older backend, not a failure", async () => {
    respond(404, { detail: "Not found" });
    expect(await sharedArtifactsApi.overview()).toBeNull();
  });

  it("throws the backend's detail on any other failure", async () => {
    respond(500, { detail: "database is down" });
    await expect(sharedArtifactsApi.overview()).rejects.toThrow("database is down");
    respond(403);
    await expect(sharedArtifactsApi.overview()).rejects.toThrow("Status text");
  });

  it("tolerates a body without an items array", async () => {
    respond(200, {});
    expect(await sharedArtifactsApi.overview()).toEqual({ items: [] });
  });

  it("resolves null in the guided demo without asking any backend", async () => {
    demo.on = true;
    const fetchMock = respond(200, { items: [] });
    expect(await sharedArtifactsApi.overview()).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe("sharedArtifactsApi versions", () => {
  afterEach(() => vi.unstubAllGlobals());

  it("restores a version by its s3key", async () => {
    vi.mocked(request).mockResolvedValue({ name: "my share" });
    await sharedArtifactsApi.restoreVersion("my share", "user_1/abc-_EXULU_old.xlsx");
    expect(request).toHaveBeenCalledWith("/shared-artifacts/my%20share/versions/restore", "POST", { s3key: "user_1/abc-_EXULU_old.xlsx" });
  });

  it("downloads a version's bytes with the bearer token and an encoded key", async () => {
    const fetchMock = respond(200);
    const blob = await sharedArtifactsApi.downloadVersion("my share", "user_1/abc-_EXULU_old & new.xlsx");
    expect(blob).toBeInstanceOf(Blob);
    expect(fetchMock).toHaveBeenCalledWith(
      "http://backend.test/shared-artifacts/my%20share/versions/content?s3key=user_1%2Fabc-_EXULU_old%20%26%20new.xlsx",
      { headers: { Authorization: "Bearer jwt-abc" } },
    );
  });

  it("throws the detail when the version cannot be downloaded", async () => {
    respond(403, { detail: "Only the creator can do that" });
    await expect(sharedArtifactsApi.downloadVersion("a", "k")).rejects.toThrow("Only the creator can do that");
  });
});
