// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

import type { ArtifactFrame } from "@/app/artifacts/[artifact_name]/artifact-frame";
import type { LinkedArtifact } from "@/lib/api/shared-artifacts";
import type { OpenPanelRequest } from "@/lib/artifacts/agent-panel-protocol";
import en from "@/messages/en.json";
import type { ChatSessionController } from "../hooks";

const api = vi.hoisted(() => ({ linked: vi.fn(), nav: vi.fn(), rail: vi.fn(), error: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));
vi.mock("@/lib/artifacts/use-transient-nav-collapse", () => ({ useTransientNavCollapse: api.nav }));
vi.mock("./chat-shell", () => ({ useChatShell: () => ({ setArtifactOpen: api.rail }) }));
vi.mock("sonner", () => ({ toast: { error: api.error } }));

type FrameProps = React.ComponentProps<typeof ArtifactFrame>;
let frame: FrameProps | undefined;
vi.mock("@/app/artifacts/[artifact_name]/artifact-frame", () => ({
  ArtifactFrame: (props: FrameProps) => {
    frame = props;
    return <div data-testid="frame">{props.artifactName}</div>;
  },
}));

import { LinkedArtifactPanel, LinkedArtifactsButton } from "./linked-artifacts";

const agent = { id: "agent-uuid", name: "Sales assistant", type: "agent" as const };
const app: LinkedArtifact = { id: "1", name: "sales", title: "Sales pipeline", description: "Active deals", keys: ["review", "edit"] };
const other = { ...app, id: "2", title: null, name: "reports" };
const request: OpenPanelRequest = {
  type: "exulu:panel:open", v: 2, slot: "review", prompt: "Check this", items: ["ctx:1"], files: ["key"],
};
const wrap = (node: React.ReactNode) => (
  <NextIntlClientProvider locale="en" messages={en}>{node}</NextIntlClientProvider>
);

const response = () => new Response("<body>App</body>", { headers: { "content-type": "text/html; charset=utf-8" } });
beforeEach(() => {
  vi.clearAllMocks();
  frame = undefined;
  vi.stubGlobal("matchMedia", () => ({ matches: true, addEventListener() {}, removeEventListener() {} }));
  vi.stubGlobal("fetch", vi.fn(async () => response()));
  api.linked.mockResolvedValue([app, other]);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

function picker() {
  const onSelect = vi.fn();
  render(wrap(<LinkedArtifactsButton agent={agent} selected={null} onSelect={onSelect} />));
  return onSelect;
}

function panel(over: Record<string, unknown> = {}) {
  const controller = {
    agent, session: null, writeAccess: true, status: "ready", seedInput: vi.fn(),
    addSessionFiles: vi.fn(), addSessionItems: vi.fn(), setFilesPanelOpen: vi.fn(), sendUserMessage: vi.fn(),
    ...over,
  } as unknown as ChatSessionController;
  const onClose = vi.fn();
  const view = (item: LinkedArtifact, nonce: number) => wrap(
    <LinkedArtifactPanel item={item} controller={controller} onClose={onClose} progress={{ nonce, reason: "tool" }} />
  );
  const { rerender, unmount } = render(view(app, 0));
  return { controller, onClose, update: (item = app, nonce = 0) => rerender(view(item, nonce)), unmount };
}

describe("Artifacts in a chat", () => {
  test("displays one row per app, with a slug fallback. Selecting keeps navigation in place", async () => {
    const onSelect = picker();
    const button = await screen.findByRole("button", { name: en.artifacts.chatArtifacts });
    expect(button.textContent).toContain("2");
    expect(screen.getByRole("button", { description: en.artifacts.besideChat })).toBe(button);
    fireEvent.click(button);
    expect(screen.getByText("reports")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /Sales pipeline/ }));
    expect(onSelect).toHaveBeenCalledWith(app);
    expect(api.linked).toHaveBeenCalledWith(agent.id);
  });

  test("hover previews visible apps without running them, opening a panel or taking focus", async () => {
    vi.mocked(fetch).mockImplementation(async () => new Response(
      '<meta http-equiv="refresh" content="0;url=/redirect"><h1>Sales</h1><script>start()</script><iframe src="/embed"></iframe>',
      { headers: { "content-type": "text/html" } },
    ));
    const onSelect = picker();
    const button = await screen.findByRole("button", { name: en.artifacts.chatArtifacts });
    expect(fetch).not.toHaveBeenCalled();
    const enter = new MouseEvent("pointerover", { bubbles: true });
    Object.defineProperty(enter, "pointerType", { value: "mouse" });
    fireEvent(button, enter);
    await waitFor(() => expect(document.querySelectorAll("iframe")).toHaveLength(2));
    expect(document.activeElement).toBe(document.body);
    for (const [url] of vi.mocked(fetch).mock.calls) expect(String(url)).toMatch(/content\?preview=1$/);
    const thumbnail = document.querySelector("iframe")!;
    expect(thumbnail.getAttribute("sandbox")).toBe("");
    expect(thumbnail.srcdoc).toContain("<h1>Sales</h1>");
    expect(thumbnail.srcdoc).not.toMatch(/<script|redirect|<iframe/);
    expect(screen.queryByTestId("frame")).toBeNull();
    expect(onSelect).not.toHaveBeenCalled();

    fireEvent.pointerOut(button, { relatedTarget: document.body });
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.querySelector("iframe")).toBeNull();
  });

  test("both downloads start during the reveal, but frames wait for the motion to finish", async () => {
    let finish!: () => void;
    const finished = new Promise<void>((resolve) => { finish = resolve; });
    const motion = { playState: "running", finished };
    const getAnimations = vi.fn(() => [motion]);
    picker();
    fireEvent.click(await screen.findByRole("button", { name: en.artifacts.chatArtifacts }));
    const shelf = screen.getByRole("dialog");
    Object.defineProperty(shelf, "getAnimations", { value: getAnimations });
    await waitFor(() => expect(getAnimations).toHaveBeenCalledTimes(2));
    expect(fetch).toHaveBeenCalledTimes(2);
    expect(shelf.querySelector("iframe")).toBeNull();

    motion.playState = "finished";
    await act(async () => finish());
    await waitFor(() => expect(shelf.querySelectorAll("iframe")).toHaveLength(2));
  });

  test("an interrupted reveal waits for the replacement animation on a quick reopen", async () => {
    let cancel!: () => void;
    let finish!: () => void;
    const enter = new Promise<void>((_, reject) => { cancel = () => reject(new Error("cancelled")); });
    const reopen = new Promise<void>((resolve) => { finish = resolve; });
    const motion = { playState: "running", finished: enter };
    const getAnimations = vi.fn(() => [motion]);
    picker();
    fireEvent.click(await screen.findByRole("button", { name: en.artifacts.chatArtifacts }));
    const shelf = screen.getByRole("dialog");
    Object.defineProperty(shelf, "getAnimations", { value: getAnimations });
    await waitFor(() => expect(getAnimations).toHaveBeenCalledTimes(2));

    motion.finished = reopen;
    await act(async () => cancel());
    expect(shelf.querySelector("iframe")).toBeNull();
    motion.playState = "finished";
    await act(async () => finish());
    await waitFor(() => expect(shelf.querySelectorAll("iframe")).toHaveLength(2));
  });

  test("a script-only app has a cover and can still be selected", async () => {
    api.linked.mockResolvedValue([app]);
    vi.mocked(fetch).mockImplementation(async () => new Response(
      '<div id="root"></div><script src="bundle.js"></script>',
      { headers: { "content-type": "text/html; charset=utf-8" } },
    ));
    const onSelect = picker();
    fireEvent.click(await screen.findByRole("button", { name: en.artifacts.chatArtifacts }));
    expect(await screen.findByText("SP")).toBeTruthy();
    expect(document.querySelector("iframe")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /Sales pipeline/ }));
    expect(onSelect).toHaveBeenCalledWith(app);
  });

  test("a sheet never promises a side-by-side view", async () => {
    vi.stubGlobal("matchMedia", () => ({ matches: false, addEventListener() {}, removeEventListener() {} }));
    picker();
    const button = await screen.findByRole("button", { name: en.artifacts.chatArtifacts });
    expect(button.textContent).not.toContain(en.artifacts.besideChat);
    expect(button.hasAttribute("aria-describedby")).toBe(false);
  });

  test("an empty list explains how to set up a link", async () => {
    api.linked.mockResolvedValue([]);
    picker();
    const button = await screen.findByRole("button", { name: en.artifacts.chatArtifacts });
    expect(button.textContent).not.toContain(en.artifacts.besideChat);
    fireEvent.click(button);
    expect(screen.getByText(en.artifacts.chatLinksEmpty)).toBeTruthy();
    expect(screen.getByRole("link").getAttribute("href")).toBe("/artifacts");
  });

  test("uses current keys only, never sends ids, relays progress, and restores layout on close", async () => {
    api.linked.mockResolvedValue([{ ...app, keys: ["review"] }]);
    const { update, unmount, onClose } = panel();
    await screen.findByTestId("frame");
    expect(api.rail).toHaveBeenCalledWith(true);
    expect(frame?.grantIdentity).toBe(true);
    expect(frame?.html).toContain("scrollIntoView");
    expect(frame?.panel?.slots).toEqual([{ key: "review", label: agent.name }]);
    expect(JSON.stringify(frame?.panel)).not.toContain(agent.id);
    update(app, 1);
    expect(frame?.panel?.progressNonce).toBe(1);
    expect(fetch).toHaveBeenCalledTimes(1);
    fireEvent.keyDown(screen.getByRole("complementary"), { key: "Escape" });
    expect(onClose).toHaveBeenCalled();
    unmount();
    expect(api.rail).toHaveBeenLastCalledWith(false);
  });

  test("requires review before changing a real conversation and never sends", async () => {
    const { controller } = panel();
    await screen.findByTestId("frame");
    act(() => frame?.panel?.onOpenRequest(request));
    expect(controller.seedInput).not.toHaveBeenCalled();
    expect(controller.addSessionFiles).not.toHaveBeenCalled();
    fireEvent.click(screen.getByText(en.artifacts.cancel));
    expect(controller.addSessionItems).not.toHaveBeenCalled();
    act(() => frame?.panel?.onOpenRequest(request));
    fireEvent.click(screen.getByText(en.artifacts.addToChat));
    await waitFor(() => expect(controller.addSessionFiles).toHaveBeenCalledWith(["key"]));
    expect(controller.setFilesPanelOpen).toHaveBeenCalledWith(true, false);
    expect(controller.addSessionItems).toHaveBeenCalledWith(["ctx:1"]);
    expect(controller.seedInput).toHaveBeenCalledWith("Check this", true);
    expect(controller.sendUserMessage).not.toHaveBeenCalled();
  });

  test("a project action cannot be applied in a different project", async () => {
    const { controller } = panel({ session: { project: "one" } });
    await screen.findByTestId("frame");
    expect(frame?.panel?.canOpen?.(request)).toBe(false);
    expect(frame?.panel?.canOpen?.({ ...request, project: "two" })).toBe(false);
    expect(frame?.panel?.canOpen?.({ ...request, project: "one" })).toBe(true);
    expect(controller.seedInput).not.toHaveBeenCalled();
  });

  test("read-only conversations never offer a channel for chat actions", async () => {
    panel({ writeAccess: false });
    await screen.findByTestId("frame");
    expect(frame?.panel).toBeUndefined();
  });

  test("a removed link never loads content", async () => {
    api.linked.mockResolvedValue([]);
    panel();
    await screen.findByRole("alert");
    expect(fetch).not.toHaveBeenCalled();
    expect(frame).toBeUndefined();
  });

  test("a late content response cannot replace the next app", async () => {
    let finish!: (response: Response) => void;
    vi.mocked(fetch).mockImplementationOnce(() => new Promise((resolve) => { finish = resolve; }));
    const { update } = panel();
    await waitFor(() => expect(fetch).toHaveBeenCalledTimes(1));
    update(other);
    await screen.findByTestId("frame");
    await act(async () => { finish(response()); });
    expect(frame?.artifactName).toBe("reports");
  });
});
