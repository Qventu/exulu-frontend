import { beforeEach, describe, expect, test, vi } from "vitest";

const viewer = vi.fn();
vi.mock("@/lib/companion/account", () => ({ isCompanionViewer: (e: string | null | undefined) => viewer(e) }));

import { companionGate } from "./companion-gate";

const headers = (host: string, extra: Record<string, string> = {}) => new Headers({ host, ...extra });

describe("companionGate", () => {
  beforeEach(() => {
    vi.unstubAllEnvs();
    vi.stubEnv("EXULU_COMPANION_HOST", "cockpit.example.com");
    viewer.mockReset();
  });

  test("not_companion on another host, without an account lookup", async () => {
    expect(await companionGate(headers("imp.intern"), "a@b.test")).toBe("not_companion");
    expect(viewer).not.toHaveBeenCalled();
  });

  test("not_companion when no companion host is configured", async () => {
    vi.stubEnv("EXULU_COMPANION_HOST", "");
    expect(await companionGate(headers("cockpit.example.com"), "a@b.test")).toBe("not_companion");
    expect(viewer).not.toHaveBeenCalled();
  });

  test("allowed for a companion account on the companion host", async () => {
    viewer.mockResolvedValue(true);
    expect(await companionGate(headers("cockpit.example.com"), "a@b.test")).toBe("allowed");
    expect(viewer).toHaveBeenCalledWith("a@b.test");
  });

  test("denied for any other account, and by forwarded host too", async () => {
    viewer.mockResolvedValue(false);
    expect(await companionGate(headers("cockpit.example.com"), "a@b.test")).toBe("denied");
    expect(await companionGate(headers("imp.intern", { "x-forwarded-host": "cockpit.example.com" }), "a@b.test")).toBe("denied");
  });

  test("denied without an email", async () => {
    viewer.mockResolvedValue(false);
    expect(await companionGate(headers("cockpit.example.com"), null)).toBe("denied");
  });
});
