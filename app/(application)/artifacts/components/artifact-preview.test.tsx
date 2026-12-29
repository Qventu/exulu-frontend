// @vitest-environment jsdom
import { act, cleanup, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import type { ArtifactListItem } from "../items";
import { testItem } from "../test-item";
import { IDENTITY_TIMEOUT_MS } from "@/components/artifacts/app-preview";
import { ArtifactPreview } from "./artifact-preview";

/**
 * The thumbnail on a favourite card: an HTML app renders scaled down in a
 * script-only sandbox (no popups, no forms, no identity), an image loads
 * straight from the content route, everything else shows its kind.
 */

const fetchMock = vi.fn();

const make = (
  filename: string,
  contentType: string,
  overrides: Parameters<typeof testItem>[2] = {},
): ArtifactListItem => testItem("report", filename, { contentType, ...overrides });

/**
 * Lets jsdom finish loading the srcdoc frame before a test plays the
 * artifact's part. A real artifact asks for identity while its document is
 * still parsing, so exactly one `load` follows the handshake; a test that
 * asks at an arbitrary moment can have jsdom's loads land after it, which the
 * frame rightly reads as a navigation and retires the port.
 */
const framesLoaded = () => new Promise((resolve) => setTimeout(resolve, 30));

function renderPreview(item: ArtifactListItem) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ArtifactPreview item={item} />
    </NextIntlClientProvider>,
  );
}

describe("ArtifactPreview", () => {
  beforeEach(() => {
    fetchMock.mockReset();
    vi.stubGlobal("fetch", fetchMock);
  });
  afterEach(() => {
    cleanup();
    vi.unstubAllGlobals();
  });

  it("renders an HTML app scaled down in a script-only sandbox, fetched through the content route", async () => {
    fetchMock.mockResolvedValue({
      ok: true,
      text: async () => "<html><body>hi</body></html>",
    });
    const { container } = renderPreview(make("report.html", "text/html"));
    await waitFor(() =>
      expect(container.querySelector("iframe")).not.toBeNull(),
    );
    expect(fetchMock).toHaveBeenCalledWith(
      "/artifacts/report/content?preview=1",
      expect.objectContaining({ credentials: "same-origin" }),
    );
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    expect(frame.getAttribute("sandbox")).toBe("allow-scripts");
    expect(frame.getAttribute("srcdoc")).toContain("hi");
    expect(frame.getAttribute("tabindex")).toBe("-1");
    expect(frame.getAttribute("aria-hidden")).toBe("true");
  });

  it("answers a login-required app's identity handshake, so the thumbnail is the app and not its sign-in placeholder", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith("/identity")
        ? { ok: true, status: 200, json: async () => ({ token: "jwt-abc", backendOrigin: "http://backend.test", user: { email: null, name: null } }) }
        : { ok: true, text: async () => "<html><body>app</body></html>" },
    );
    const { container } = renderPreview(make("report.html", "text/html"));
    await waitFor(() => expect(container.querySelector("iframe")).not.toBeNull());
    await framesLoaded();
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow as unknown as { postMessage(message: unknown, origin: string, transfer?: Transferable[]): void }, "postMessage").mockImplementation(() => {});
    window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));

    // The handoff carries a port and no credential; the grant comes over the port.
    expect(post.mock.calls[0]![0]).toEqual({ type: "exulu:identity:channel", v: 1 });
    const port = (post.mock.calls[0]![2] as Transferable[])[0] as MessagePort;
    const received: any[] = [];
    port.onmessage = (event) => received.push(event.data);
    port.start();
    await waitFor(() => expect(received.some((m) => m?.type === "exulu:identity:grant")).toBe(true));
    // No panel, no slots: a thumbnail offers no agent.
    expect(received.find((m) => m?.type === "exulu:host:info")).toEqual({ type: "exulu:host:info", v: 2, panel: false, slots: [] });
    expect(fetchMock).toHaveBeenCalledWith("/artifacts/report/identity", expect.anything());
    // Still the app, still inert.
    expect(container.querySelector("iframe")).not.toBeNull();
    expect(container.querySelector("[inert]")).not.toBeNull();
  });

  it("falls back to the kind icon when the identity handshake is refused", async () => {
    fetchMock.mockImplementation(async (url: string) =>
      String(url).endsWith("/identity") ? { ok: false, status: 403 } : { ok: true, text: async () => "<html><body>app</body></html>" },
    );
    const { container } = renderPreview(make("report.html", "text/html"));
    await waitFor(() => expect(container.querySelector("iframe")).not.toBeNull());
    await framesLoaded();
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    vi.spyOn(frame.contentWindow as unknown as { postMessage(message: unknown, origin: string, transfer?: Transferable[]): void }, "postMessage").mockImplementation(() => {});
    window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));
    await waitFor(() => expect(container.querySelector("iframe")).toBeNull());
    expect(screen.getByText(enMessages.artifacts.typeApp)).toBeDefined();
  });

  it("falls back to the kind icon when the identity answer does not come in time", async () => {
    vi.useFakeTimers();
    try {
      fetchMock.mockImplementation((url: string) =>
        String(url).endsWith("/identity") ? new Promise(() => {}) : Promise.resolve({ ok: true, text: async () => "<html><body>app</body></html>" }),
      );
      const { container } = renderPreview(make("report.html", "text/html"));
      // Flush the resolved content fetch and the frame's message listener
      // before sending the request. The iframe can exist before effects run.
      await act(async () => { await vi.advanceTimersByTimeAsync(0); });
      expect(container.querySelector("iframe")).not.toBeNull();
      const frame = container.querySelector("iframe") as HTMLIFrameElement;
      vi.spyOn(frame.contentWindow as unknown as { postMessage(message: unknown, origin: string, transfer?: Transferable[]): void }, "postMessage").mockImplementation(() => {});
      act(() => {
        window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));
      });
      expect(fetchMock).toHaveBeenCalledWith("/artifacts/report/identity", expect.anything());
      act(() => {
        vi.advanceTimersByTime(IDENTITY_TIMEOUT_MS - 1);
      });
      expect(container.querySelector("iframe")).not.toBeNull();
      act(() => {
        vi.advanceTimersByTime(1);
      });
      expect(container.querySelector("iframe")).toBeNull();
    } finally {
      vi.useRealTimers();
    }
  });

  it("does not answer an identity request from a public or password app", async () => {
    fetchMock.mockResolvedValue({ ok: true, text: async () => "<html><body>app</body></html>" });
    const { container } = renderPreview(make("report.html", "text/html", { authMode: "public" }));
    await waitFor(() => expect(container.querySelector("iframe")).not.toBeNull());
    const frame = container.querySelector("iframe") as HTMLIFrameElement;
    const post = vi.spyOn(frame.contentWindow as unknown as { postMessage(message: unknown, origin: string, transfer?: Transferable[]): void }, "postMessage").mockImplementation(() => {});
    window.dispatchEvent(new MessageEvent("message", { data: { type: "exulu:identity:request", v: 1 }, source: frame.contentWindow }));
    await new Promise((resolve) => setTimeout(resolve, 0));
    expect(post).not.toHaveBeenCalled();
    expect(fetchMock).toHaveBeenCalledTimes(1); // the content, flagged as a preview — and nothing else
    expect(fetchMock.mock.calls[0]![0]).toBe("/artifacts/report/content?preview=1");
  });

  it("shows a template by its kind and never boots it", () => {
    const { container } = renderPreview(make("mail.html", "text/html", { kind: "template" }));
    expect(screen.getByText(enMessages.artifacts.typeTemplate)).toBeDefined();
    expect(container.querySelector("iframe")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("falls back to the kind icon when the app cannot be fetched", async () => {
    fetchMock.mockResolvedValue({ ok: false, status: 403 });
    const { container } = renderPreview(make("report.html", "text/html"));
    await waitFor(() =>
      expect(screen.getByText(enMessages.artifacts.typeApp)).toBeDefined(),
    );
    expect(container.querySelector("iframe")).toBeNull();
  });

  it("shows an image straight from the content route", () => {
    const { container } = renderPreview(make("chart.png", "image/png"));
    const img = container.querySelector("img") as HTMLImageElement;
    expect(img.getAttribute("src")).toBe("/artifacts/report/content?preview=1");
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("is a low strip that keeps the top of the page", () => {
    const { container } = renderPreview(make("chart.png", "image/png"));
    expect((container.firstElementChild as HTMLElement).className).toContain("aspect-[16/7]");
    // An image is cropped from the bottom, like the scaled app frame.
    expect((container.querySelector("img") as HTMLImageElement).className).toContain("object-top");
  });

  it("shows a PDF as its kind, without loading anything", () => {
    const { container } = renderPreview(make("deck.pdf", "application/pdf"));
    expect(screen.getByText(enMessages.artifacts.typePdf)).toBeDefined();
    expect(container.querySelector("iframe")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("never loads an expired artifact", () => {
    const { container } = renderPreview(
      make("report.html", "text/html", { expired: true }),
    );
    expect(screen.getByText(enMessages.artifacts.expired)).toBeDefined();
    expect(container.querySelector("iframe")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
