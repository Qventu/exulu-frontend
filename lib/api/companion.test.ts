import { beforeEach, describe, expect, it, vi } from "vitest";

vi.mock("@/lib/api/client", () => ({ request: vi.fn() }));

import { request } from "@/lib/api/client";

import {
  companionApi,
  externalArtifactUrl,
  parseCompanionStatus,
  parseReleased,
  releasedByTeam,
} from "./companion";

const connected = {
  state: "connected",
  host: "cockpit.example.com",
  version: "1.0",
  checkedAt: "2026-12-02T09:14:00Z",
};

describe("parseCompanionStatus", () => {
  it("parses each state", () => {
    expect(parseCompanionStatus({ state: "not_configured" })).toEqual({ state: "not_configured" });
    expect(parseCompanionStatus(connected).state).toBe("connected");
    expect(
      parseCompanionStatus({ state: "unreachable", host: "h.example.com", checkedAt: "t" }),
    ).toEqual({ state: "unreachable", host: "h.example.com", checkedAt: "t" });
    expect(
      parseCompanionStatus({ state: "no_tunnel", host: "h", version: "1", checkedAt: "t" }).state,
    ).toBe("no_tunnel");
  });

  it("rejects every other shape", () => {
    expect(() => parseCompanionStatus({ state: "connected" })).toThrow("Unexpected companion status.");
    expect(() => parseCompanionStatus({ state: "connected", host: "h", checkedAt: "t" })).toThrow(
      "Unexpected companion status.",
    );
    expect(() => parseCompanionStatus({ state: "other" })).toThrow("Unexpected companion status.");
    expect(() => parseCompanionStatus("<html>")).toThrow("Unexpected companion status.");
    expect(() => parseCompanionStatus(null)).toThrow("Unexpected companion status.");
  });
});

describe("externalArtifactUrl", () => {
  it("encodes the name", () =>
    expect(externalArtifactUrl("cockpit.example.com", "sea cockpit/pch")).toBe(
      "https://cockpit.example.com/artifacts/sea%20cockpit%2Fpch",
    ));
});

describe("releasedByTeam", () => {
  it("maps team id to sorted share names", () =>
    expect(
      releasedByTeam([
        { name: "b", teams: [{ id: "t1", name: "PCH", users: 4 }] },
        { name: "a", teams: [{ id: "t1", name: "PCH", users: 4 }] },
      ]).get("t1"),
    ).toEqual(["a", "b"]));
});

describe("parseReleased", () => {
  it("tolerates garbage", () => {
    expect(parseReleased({ items: [{ name: 3 }] })).toEqual([]);
    expect(parseReleased("<html>")).toEqual([]);
    expect(parseReleased(null)).toEqual([]);
  });

  it("drops malformed items and malformed teams, keeps the rest", () => {
    expect(
      parseReleased({
        items: [
          { name: "ok", teams: [{ id: "t", name: "T", users: 2 }, { id: 1 }] },
          { name: "no-teams" },
          null,
        ],
      }),
    ).toEqual([{ name: "ok", teams: [{ id: "t", name: "T", users: 2 }] }]);
  });
});

describe("companionApi", () => {
  beforeEach(() => vi.mocked(request).mockReset());

  it("status() uses the cache", async () => {
    vi.mocked(request).mockResolvedValue({ state: "not_configured" });
    await expect(companionApi.status()).resolves.toEqual({ state: "not_configured" });
    expect(request).toHaveBeenCalledWith("/companion/status", "GET");
  });

  it("status(true) asks the backend to skip its cache", async () => {
    vi.mocked(request).mockResolvedValue(connected);
    await companionApi.status(true);
    expect(request).toHaveBeenCalledWith("/companion/status?refresh=1", "GET");
  });

  it("released() parses the items", async () => {
    vi.mocked(request).mockResolvedValue({ items: [{ name: "a", teams: [] }] });
    await expect(companionApi.released()).resolves.toEqual([{ name: "a", teams: [] }]);
    expect(request).toHaveBeenCalledWith("/companion/released", "GET");
  });
});
