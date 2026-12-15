// @vitest-environment jsdom
import { cleanup, fireEvent, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { AgentAvatar, publicPortrait } from "./agent-avatar";
import { getPresignedUrl } from "@/lib/api/signed-url";

vi.mock("@/lib/api/signed-url", () => ({
  getPresignedUrl: vi.fn(async () => "https://assets.example.com/signed.png"),
}));

vi.mock("./lottie", () => ({
  default: ({
    src,
    play,
    onError,
  }: {
    src: string;
    play: boolean;
    onError: () => void;
  }) => <button data-src={src} data-play={play} onClick={onError} />,
}));

const agent = { id: "agent-1", name: "Analyst", category: "finance" };
const custom = {
  ...agent,
  image: "/photo.png",
  animation_idle: "idle.json",
  animation_responding: "reply.json",
};

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.clearAllMocks();
});

describe("agent identity", () => {
  it("uses a decorative fallback only when no custom media is present", () => {
    const { container } = render(<AgentAvatar agent={agent} />);
    expect(container.querySelector('[aria-hidden="true"] svg')).toBeTruthy();
    expect(container.querySelector("img")).toBeNull();
    expect(getPresignedUrl).not.toHaveBeenCalled();
  });

  it("keeps the eye cutouts local to each generic agent fallback", () => {
    const { container } = render(
      <>
        <AgentAvatar agent={{ id: "one", name: "One" }} />
        <AgentAvatar agent={{ id: "two", name: "Two" }} />
      </>,
    );
    const masks = Array.from(container.querySelectorAll("svg mask"));
    expect(masks).toHaveLength(2);
    expect(masks[0].id).not.toBe(masks[1].id);
    for (const mask of masks) {
      expect(
        mask.closest("svg")?.querySelector("[mask]")?.getAttribute("mask"),
      ).toBe(`url(#${mask.id})`);
    }
  });

  it("prefers the portrait in lists and the corresponding custom animation in chat", async () => {
    const { container, rerender } = render(<AgentAvatar agent={custom} />);
    expect(container.querySelector("img")?.getAttribute("src")).toBe(
      custom.image,
    );
    rerender(<AgentAvatar agent={custom} status="ready" />);
    await waitFor(() =>
      expect(container.querySelector('[data-src="idle.json"]')).toBeTruthy(),
    );
    rerender(<AgentAvatar agent={custom} status="streaming" />);
    await waitFor(() =>
      expect(container.querySelector('[data-src="reply.json"]')).toBeTruthy(),
    );
    expect(getPresignedUrl).not.toHaveBeenCalled();
  });

  it("uses stored images in chat and never tries to presign private keys on guest pages", async () => {
    const { container } = render(
      <AgentAvatar
        agent={{ ...agent, image: "avatars/a.png" }}
        status="ready"
      />,
    );
    await waitFor(() =>
      expect(container.querySelector("img")?.src).toBe(
        "https://assets.example.com/signed.png",
      ),
    );
    expect(getPresignedUrl).toHaveBeenCalledWith("avatars/a.png");
    expect(publicPortrait("avatars/a.png")).toBeUndefined();
    expect(publicPortrait("https://example.com/a.png")).toBe(
      "https://example.com/a.png",
    );
  });

  it("tries the other configured visual before falling back after a failed image", async () => {
    const { container } = render(
      <AgentAvatar agent={{ ...custom, animation_responding: undefined }} />,
    );
    fireEvent.error(container.querySelector("img")!);
    await waitFor(() =>
      expect(container.querySelector('[data-src="idle.json"]')).toBeTruthy(),
    );
    fireEvent.click(container.querySelector("button")!);
    expect(container.querySelector("svg")).toBeTruthy();
  });

  it("retains identity with reduced motion and a custom animation", async () => {
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }));
    const { container, rerender } = render(
      <AgentAvatar agent={custom} status="streaming" />,
    );
    expect(container.querySelector("img")).toBeTruthy();
    rerender(
      <AgentAvatar
        agent={{ ...custom, image: undefined }}
        status="streaming"
      />,
    );
    await waitFor(() =>
      expect(
        container.querySelector('[data-src="reply.json"][data-play="false"]'),
      ).toBeTruthy(),
    );
  });
});
