// @vitest-environment jsdom
import { cleanup, render } from "@testing-library/react";
import { afterEach, describe, expect, test, vi } from "vitest";

import { ArtifactFrame, PREVIEW_SANDBOX, type IdentityPhase } from "./artifact-frame";

/**
 * The frame's preview mode — the thumbnail of a favourite card on the
 * Artifacts page. It reuses the viewer's identity handshake so a
 * login-required app renders its real first screen, and must stay strictly
 * narrower than a viewer everywhere else: no popups, no panel, no slots.
 * The handshake itself is pinned by artifact-frame.test.tsx; this file pins
 * only what `preview` changes, and that the viewer's frame is unchanged.
 */

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const GRANT_BODY = { token: "jwt-abc", backendOrigin: "http://backend.test", user: { email: "a@b.test", name: "A B" } };

function stubFetch(ok = true) {
  const fetchMock = vi.fn(async () => ({ ok, status: ok ? 200 : 403, json: async () => GRANT_BODY }) as any);
  vi.stubGlobal("fetch", fetchMock);
  return fetchMock;
}

const flush = () => new Promise((resolve) => setTimeout(resolve, 0));

function renderPreview(grantIdentity: boolean, onIdentity?: (phase: IdentityPhase) => void) {
  const result = render(
    <ArtifactFrame html="<p>hi</p>" title="Preview" artifactName="my-artifact" grantIdentity={grantIdentity} preview={{ style: { width: 1024 }, onIdentity }} className="x" />,
  );
  return result.container.querySelector("iframe") as HTMLIFrameElement;
}

/** Drives the handshake as the artifact would and collects what the host posts on the port. */
function handshake(frame: HTMLIFrameElement) {
  const win = frame.contentWindow as unknown as { postMessage(message: any, targetOrigin: string, transfer?: Transferable[]): void };
  const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
  window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));
  const port = (post.mock.calls[0]![2] as Transferable[])[0] as MessagePort;
  const received: any[] = [];
  port.onmessage = (event) => received.push(event.data);
  port.start();
  const until = async (type: string) => {
    for (let turn = 0; turn < 200 && !received.some((m) => m?.type === type); turn += 1) await flush();
    return received.filter((m) => m?.type === type);
  };
  return { post, port, received, until };
}

describe("ArtifactFrame preview mode", () => {
  test("is sandboxed to scripts only and taken out of interaction", () => {
    const frame = renderPreview(true);
    expect(PREVIEW_SANDBOX).toBe("allow-scripts");
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    // Explicitly: nothing that opens a window, navigates the top, submits,
    // downloads, shows a modal, or gives the frame an origin.
    for (const flag of ["allow-popups", "allow-popups-to-escape-sandbox", "allow-top-navigation", "allow-top-navigation-by-user-activation", "allow-forms", "allow-downloads", "allow-modals", "allow-same-origin"]) {
      expect(frame.getAttribute("sandbox")).not.toContain(flag);
    }
    expect(frame.getAttribute("tabindex")).toBe("-1");
    expect(frame.getAttribute("aria-hidden")).toBe("true");
    expect(frame.getAttribute("scrolling")).toBe("no");
    expect(frame.style.width).toBe("1024px");
  });

  test("the viewer's frame keeps its own sandbox and attributes", () => {
    const { container } = render(<ArtifactFrame html="<p>hi</p>" title="app" artifactName="my-artifact" grantIdentity />);
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads allow-modals");
    expect(frame.hasAttribute("tabindex")).toBe(false);
    expect(frame.hasAttribute("aria-hidden")).toBe(false);
    expect(frame.hasAttribute("scrolling")).toBe(false);
  });

  test("answers the identity handshake like the viewer, announcing no panel and no slots", async () => {
    const fetchMock = stubFetch();
    const phases: IdentityPhase[] = [];
    const frame = renderPreview(true, (phase) => phases.push(phase));
    const { post, until, received } = handshake(frame);

    // The only message aimed at the window is the credential-free handoff.
    expect(post).toHaveBeenCalledTimes(1);
    expect(post.mock.calls[0]![0]).toEqual({ type: "exulu:identity:channel", v: 1 });

    const [grant] = await until("exulu:identity:grant");
    expect(grant).toMatchObject({ token: "jwt-abc", backendOrigin: "http://backend.test" });
    expect(fetchMock).toHaveBeenCalledWith("/artifacts/my-artifact/identity", expect.objectContaining({ cache: "no-store" }));
    // Host info precedes the grant on the port and says: no panel here.
    expect(received.find((m) => m?.type === "exulu:host:info")).toEqual({ type: "exulu:host:info", v: 2, panel: false, slots: [] });
    expect(received.some((m) => m?.type === "exulu:panel:viewport")).toBe(false);
    expect(phases).toEqual(["requested", "granted"]);
  });

  test("refuses every request to open an agent panel", async () => {
    stubFetch();
    const frame = renderPreview(true);
    const { port, until } = handshake(frame);
    await until("exulu:identity:grant");
    port.postMessage({ type: "exulu:panel:open", v: 2, slot: "analyse", prompt: "hello" });
    const [ack] = await until("exulu:panel:open:ack");
    expect(ack).toEqual({ type: "exulu:panel:open:ack", v: 2, slot: "analyse", accepted: false, reason: "no-panel" });
  });

  test("reports a refused identity so the card can fall back, and posts no token", async () => {
    stubFetch(false);
    const phases: IdentityPhase[] = [];
    const frame = renderPreview(true, (phase) => phases.push(phase));
    const { until, received } = handshake(frame);
    const [refusal] = await until("exulu:identity:denied");
    expect(refusal).toMatchObject({ reason: "unavailable" });
    expect(received.some((m) => m?.type === "exulu:identity:grant")).toBe(false);
    expect(phases).toEqual(["requested", "denied"]);
  });

  test("never answers the handshake for a share that is not login-required", async () => {
    const fetchMock = stubFetch();
    const phases: IdentityPhase[] = [];
    const frame = renderPreview(false, (phase) => phases.push(phase));
    const win = frame.contentWindow as unknown as { postMessage(message: any, targetOrigin: string, transfer?: Transferable[]): void };
    const post = vi.spyOn(win, "postMessage").mockImplementation(() => {});
    window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));
    await flush();
    expect(post).not.toHaveBeenCalled();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(phases).toEqual([]);
  });
});
