// @vitest-environment jsdom
// A missing public animation once brought down the guest chat. Exercise the
// actual player boundary, including the private-key and public-URL paths.
import { cleanup, render, waitFor } from "@testing-library/react";
import { createElement } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { getPresignedUrl } from "@/lib/api/signed-url";
import AgentAnimation from "./lottie";

const player = vi.hoisted(() => vi.fn(() => null));
vi.mock("lottie-react", () => ({ default: player }));
vi.mock("@/lib/api/signed-url", () => ({
  getPresignedUrl: vi.fn(async () => "https://assets.example.com/signed"),
}));

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

function mount(src: string) {
  const onError = vi.fn();
  render(createElement(AgentAnimation, { src, play: true, onError }));
  return onError;
}

describe("lottie animation fetching", () => {
  it("rejects a failed response before parsing it or invoking the player", async () => {
    const json = vi.fn();
    vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: false, json }));
    const failed = mount("https://example.com/missing.json");
    await waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(json).not.toHaveBeenCalled();
    expect(player).not.toHaveBeenCalled();
  });

  it("rejects an error document even with a successful HTTP status", async () => {
    vi.stubGlobal(
      "fetch",
      vi.fn().mockResolvedValue(Response.json({ detail: "Not found" })),
    );
    const failed = mount("https://example.com/error.json");
    await waitFor(() => expect(failed).toHaveBeenCalledOnce());
    expect(player).not.toHaveBeenCalled();
  });

  it("presigns a storage key and shares one validated download across views", async () => {
    const fetch = vi.fn().mockResolvedValue(Response.json({ layers: [] }));
    vi.stubGlobal("fetch", fetch);
    mount("private/idle.json");
    mount("private/idle.json");
    await waitFor(() => expect(player).toHaveBeenCalledTimes(2));
    expect(getPresignedUrl).toHaveBeenCalledWith("private/idle.json");
    expect(fetch).toHaveBeenCalledOnce();
    expect(fetch).toHaveBeenCalledWith("https://assets.example.com/signed");
  });

  it("retries rejected public URLs without using the authenticated endpoint", async () => {
    const fetch = vi
      .fn()
      .mockRejectedValueOnce(new Error("offline"))
      .mockResolvedValueOnce(Response.json({ layers: [] }));
    vi.stubGlobal("fetch", fetch);
    const src = "https://example.com/retry.json";
    const failed = mount(src);
    await waitFor(() => expect(failed).toHaveBeenCalledOnce());
    mount(src);
    await waitFor(() => expect(player).toHaveBeenCalledOnce());
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(getPresignedUrl).not.toHaveBeenCalled();
  });
});
