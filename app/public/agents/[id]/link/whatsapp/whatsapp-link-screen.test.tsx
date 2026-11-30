// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ChannelApiError } from "@/lib/api/whatsapp-channel";
import { toast } from "sonner";
import enMessages from "@/messages/en.json";

const api = vi.hoisted(() => ({
  customerLinks: vi.fn(),
  issueCode: vi.fn(),
  unlink: vi.fn(),
}));

vi.mock("@/lib/api/whatsapp-channel", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@/lib/api/whatsapp-channel")>()),
  whatsappChannelApi: api,
}));
vi.mock("qrcode", () => ({
  default: { toDataURL: vi.fn(async () => "data:image/png;base64,QR") },
}));
const auth = vi.hoisted(() => ({ signOut: vi.fn() }));
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
  signOut: auth.signOut,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { WhatsAppLinkScreen } from "./whatsapp-link-screen";

const WA = "https://wa.me/49123?text=AB12-CD34";
const issued = (over: object = {}) => ({
  code: "AB12-CD34",
  expiresInSeconds: 600,
  waUrl: WA,
  links: [],
  ...over,
});
const link = { id: "l1", identityMasked: "+49 *** 123", expires_at: "2027-01-15T00:00:00Z" };

async function flush() {
  await act(async () => {
    await vi.advanceTimersByTimeAsync(0);
  });
}
async function mount() {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WhatsAppLinkScreen agentId="agent-1" agentName="Newton" />
    </NextIntlClientProvider>,
  );
  await flush();
}
async function click(el: HTMLElement) {
  await act(async () => {
    fireEvent.click(el);
  });
  await flush();
}

describe("WhatsAppLinkScreen", () => {
  beforeEach(() => {
    vi.useFakeTimers();
    Object.values(api).forEach((f) => f.mockReset());
    vi.mocked(toast.error).mockClear();
  });
  afterEach(() => {
    cleanup();
    vi.useRealTimers();
  });

  it("says so and offers no code button when the channel is unavailable", async () => {
    api.customerLinks.mockResolvedValue({ available: false, links: [] });
    await mount();
    expect(screen.getByText("WhatsApp is not available for this assistant.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show my code" })).toBeNull();
  });

  it("shows a load failure with retry instead of an empty list", async () => {
    api.customerLinks.mockRejectedValueOnce(new ChannelApiError("boom", 500));
    await mount();
    expect(screen.getByText("Your linked numbers could not be loaded.")).toBeTruthy();
    expect(screen.queryByText("No number linked yet.")).toBeNull();
    api.customerLinks.mockResolvedValueOnce({ available: true, links: [link] });
    await click(screen.getByRole("button", { name: "Try again" }));
    expect(api.customerLinks).toHaveBeenCalledTimes(2);
    expect(screen.getByText("+49 *** 123")).toBeTruthy();
    expect(screen.queryByText("Your linked numbers could not be loaded.")).toBeNull();
  });

  it("puts the agent name in the heading", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    await mount();
    expect(screen.getByRole("heading", { level: 1 }).textContent).toContain("Newton");
  });

  it("keeps the list but drops the code button when unavailable with links", async () => {
    api.customerLinks.mockResolvedValue({ available: false, links: [link] });
    await mount();
    expect(screen.getByText("+49 *** 123")).toBeTruthy();
    expect(screen.getByText("WhatsApp is not available for this assistant.")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Show my code" })).toBeNull();
  });

  it("shows the code, the wa.me link, the QR image and the countdown", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued());
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    expect(screen.getByText("AB12-CD34")).toBeTruthy();
    const open = screen.getByRole("link", { name: "Open WhatsApp" });
    expect(open.getAttribute("href")).toBe(WA);
    expect(open.getAttribute("rel")).toContain("noopener");
    const img = screen.getByRole("img") as HTMLImageElement;
    expect(img.src).toBe("data:image/png;base64,QR");
    expect(img.alt).not.toBe("");
    expect(screen.getByText("Valid for 10:00")).toBeTruthy();
  });

  it("counts down from the stored expiry", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued());
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(65_000);
    });
    expect(screen.getByText("Valid for 8:55")).toBeTruthy();
  });

  it("shows the manual hint and no link or image without a waUrl", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued({ waUrl: null }));
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    expect(screen.getByText("AB12-CD34")).toBeTruthy();
    expect(screen.getByText("Send the code as a WhatsApp message to the number of Newton.")).toBeTruthy();
    expect(screen.queryByRole("link", { name: "Open WhatsApp" })).toBeNull();
    expect(screen.queryByRole("img")).toBeNull();
  });

  it("replaces the code with an expiry notice after the validity ends", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued());
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(600_000);
    });
    expect(screen.queryByText("AB12-CD34")).toBeNull();
    expect(screen.getByText("This code has expired.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Get a new code" })).toBeTruthy();
  });

  it("issues only one code on a double click", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued());
    await mount();
    const button = screen.getByRole("button", { name: "Show my code" });
    await act(async () => {
      fireEvent.click(button);
      fireEvent.click(button);
    });
    await flush();
    expect(api.issueCode).toHaveBeenCalledTimes(1);
  });

  it("shows the rate-limit sentence on 429 and keeps the list", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [link] });
    api.issueCode.mockRejectedValue(new ChannelApiError("slow down", 429));
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    expect(screen.getByText("Too many codes requested. Try again in a few minutes.")).toBeTruthy();
    expect(screen.getByText("+49 *** 123")).toBeTruthy();
  });

  it("unlinks after confirmation and removes the row", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [link] });
    api.unlink.mockResolvedValue(undefined);
    await mount();
    await click(screen.getByRole("button", { name: "Unlink" }));
    expect(screen.getByText("Unlink +49 *** 123?")).toBeTruthy();
    const confirm = screen.getAllByRole("button", { name: "Unlink" }).at(-1)!;
    await click(confirm);
    expect(api.unlink).toHaveBeenCalledWith("agent-1", "l1");
    expect(screen.queryByText("+49 *** 123")).toBeNull();
  });

  it("keeps the row and reports when unlinking fails", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [link] });
    api.unlink.mockRejectedValue(new ChannelApiError("boom", 500));
    await mount();
    await click(screen.getByRole("button", { name: "Unlink" }));
    await click(screen.getAllByRole("button", { name: "Unlink" }).at(-1)!);
    expect(screen.getByText("+49 *** 123")).toBeTruthy();
    expect(toast.error).toHaveBeenCalledWith("That did not work. Try again.");
  });

  describe("while a code is shown", () => {
    const added = { id: "l2", identityMasked: "+49 *** 999", expires_at: "2027-02-01T00:00:00Z" };

    it("drops the code and confirms when a new link appears", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued());
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      api.customerLinks.mockResolvedValue({ available: true, links: [added] });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(screen.queryByText("AB12-CD34")).toBeNull();
      expect(screen.queryByRole("img")).toBeNull();
      expect(screen.getByText("Your number +49 *** 999 is now linked.")).toBeTruthy();
      expect(screen.getByText("+49 *** 999", { selector: "p.font-mono" })).toBeTruthy();
    });

    it("keeps the code after several polls without a change", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [link] });
      api.issueCode.mockResolvedValue(issued({ links: [link] }));
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(16_000);
      });
      expect(api.customerLinks).toHaveBeenCalledTimes(4);
      expect(screen.getByText("AB12-CD34")).toBeTruthy();
      expect(screen.queryByText(/is now linked/)).toBeNull();
    });

    it("re-reads the links when the page becomes visible or gets focus", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued());
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      api.customerLinks.mockResolvedValue({ available: true, links: [added] });
      await act(async () => {
        window.dispatchEvent(new Event("focus"));
      });
      await flush();
      expect(api.customerLinks).toHaveBeenCalledTimes(2);
      expect(screen.getByText("Your number +49 *** 999 is now linked.")).toBeTruthy();
    });

    it("stops polling on unmount", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued());
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      cleanup();
      expect(vi.getTimerCount()).toBe(0);
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(api.customerLinks).toHaveBeenCalledTimes(1);
    });

    it("stops polling when the code expires", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued({ expiresInSeconds: 3 }));
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(3_000);
      });
      expect(screen.queryByText("AB12-CD34")).toBeNull();
      await act(async () => {
        await vi.advanceTimersByTimeAsync(20_000);
      });
      expect(api.customerLinks).toHaveBeenCalledTimes(1);
    });

    it("keeps the code when a manual retry of the list finishes afterwards", async () => {
      api.customerLinks.mockRejectedValueOnce(new ChannelApiError("boom", 500));
      api.issueCode.mockResolvedValue(issued());
      await mount();
      let resolveRetry: (v: unknown) => void = () => {};
      api.customerLinks.mockImplementationOnce(() => new Promise((r) => (resolveRetry = r)));
      await click(screen.getByRole("button", { name: "Try again" }));
      await click(screen.getByRole("button", { name: "Show my code" }));
      await act(async () => {
        resolveRetry({ available: true, links: [] });
      });
      await flush();
      expect(screen.getByText("AB12-CD34")).toBeTruthy();
    });

    it("confirms a renewed link: a known number with a later expiry", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [link] });
      api.issueCode.mockResolvedValue(issued({ links: [link] }));
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      api.customerLinks.mockResolvedValue({
        available: true,
        links: [{ ...link, expires_at: "2027-03-01T00:00:00Z" }],
      });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(screen.queryByText("AB12-CD34")).toBeNull();
      expect(screen.getByText("Your number +49 *** 123 is now linked.")).toBeTruthy();
    });

    it("keeps the code for a known number with the same expiry", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [link] });
      api.issueCode.mockResolvedValue(issued({ links: [link] }));
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      api.customerLinks.mockResolvedValue({ available: true, links: [{ ...link }] });
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(api.customerLinks).toHaveBeenCalledTimes(2);
      expect(screen.getByText("AB12-CD34")).toBeTruthy();
    });

    describe("in a hidden tab", () => {
      let hidden = false;
      beforeEach(() => {
        hidden = false;
        Object.defineProperty(document, "hidden", { configurable: true, get: () => hidden });
      });
      afterEach(() => {
        delete (document as { hidden?: boolean }).hidden;
      });

      it("does not poll while hidden and polls once on becoming visible", async () => {
        api.customerLinks.mockResolvedValue({ available: true, links: [] });
        api.issueCode.mockResolvedValue(issued());
        await mount();
        await click(screen.getByRole("button", { name: "Show my code" }));
        hidden = true;
        await act(async () => {
          document.dispatchEvent(new Event("visibilitychange"));
          await vi.advanceTimersByTimeAsync(20_000);
        });
        expect(api.customerLinks).toHaveBeenCalledTimes(1);
        hidden = false;
        await act(async () => {
          document.dispatchEvent(new Event("visibilitychange"));
        });
        await flush();
        expect(api.customerLinks).toHaveBeenCalledTimes(2);
      });
    });

    it("drops an expired code when the page becomes visible again", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued());
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      vi.setSystemTime(Date.now() + 601_000);
      await act(async () => {
        document.dispatchEvent(new Event("visibilitychange"));
      });
      await flush();
      expect(screen.queryByText("AB12-CD34")).toBeNull();
      expect(screen.getByRole("button", { name: "Get a new code" })).toBeTruthy();
    });
  });

  it("still offers a code when an older backend has no links route (404)", async () => {
    api.customerLinks.mockRejectedValue(new ChannelApiError("Not found", 404));
    api.issueCode.mockResolvedValue(issued());
    await mount();
    expect(screen.queryByText("WhatsApp is not available for this assistant.")).toBeNull();
    expect(screen.queryByText("No number linked yet.")).toBeNull();
    expect(screen.getByText("Your linked numbers could not be loaded.")).toBeTruthy();
    await click(screen.getByRole("button", { name: "Show my code" }));
    expect(api.issueCode).toHaveBeenCalledWith("agent-1");
    expect(screen.getByText("AB12-CD34")).toBeTruthy();
  });

  describe("an expired session", () => {
    const assign = vi.fn();
    const original = window.location;
    beforeEach(() => {
      assign.mockClear();
      auth.signOut.mockReset();
      Object.defineProperty(window, "location", {
        configurable: true,
        value: { ...original, href: original.href, assign },
      });
    });
    afterEach(() => {
      Object.defineProperty(window, "location", { configurable: true, value: original });
    });
    // Signing out first: the sign-in page would send a still signed-in user
    // straight back here, over and over.
    const signedOut = { callbackUrl: "/public/agents/agent-1/auth?next=whatsapp-link" };

    it("signs out once when loading the links answers 401", async () => {
      api.customerLinks.mockRejectedValue(new ChannelApiError("expired", 401));
      await mount();
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(auth.signOut).toHaveBeenCalledWith(signedOut);
      expect(assign).not.toHaveBeenCalled();
    });

    it("signs out only once for several 401s in a row", async () => {
      api.customerLinks.mockResolvedValue({ available: true, links: [link] });
      api.issueCode.mockRejectedValue(new ChannelApiError("expired", 401));
      api.unlink.mockRejectedValue(new ChannelApiError("expired", 401));
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      expect(screen.queryByText("That did not work. Try again.")).toBeNull();
      await click(screen.getByRole("button", { name: "Show my code" }));
      await click(screen.getByRole("button", { name: "Unlink" }));
      await click(screen.getAllByRole("button", { name: "Unlink" }).at(-1)!);
      expect(api.issueCode).toHaveBeenCalledTimes(2);
      expect(api.unlink).toHaveBeenCalledTimes(1);
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(auth.signOut).toHaveBeenCalledWith(signedOut);
      expect(toast.error).not.toHaveBeenCalled();
      expect(assign).not.toHaveBeenCalled();
    });

    it("signs out when a poll answers 401", async () => {
      api.customerLinks.mockResolvedValueOnce({ available: true, links: [] });
      api.issueCode.mockResolvedValue(issued());
      await mount();
      await click(screen.getByRole("button", { name: "Show my code" }));
      api.customerLinks.mockRejectedValue(new ChannelApiError("expired", 401));
      await act(async () => {
        await vi.advanceTimersByTimeAsync(5_000);
      });
      expect(auth.signOut).toHaveBeenCalledTimes(1);
      expect(auth.signOut).toHaveBeenCalledWith(signedOut);
      expect(assign).not.toHaveBeenCalled();
    });
  });

  it("keeps the linked numbers reachable in the no-access view", async () => {
    api.customerLinks.mockResolvedValue({ available: true, links: [link] });
    api.issueCode.mockRejectedValue(new ChannelApiError("no", 403));
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    expect(screen.getByText("Your account has no access to this assistant.")).toBeTruthy();
    expect(screen.getByText("+49 *** 123")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Unlink" })).toBeTruthy();
  });

  it("marks a link whose validity has passed as expired", async () => {
    const old = { id: "l3", identityMasked: "+49 *** 555", expires_at: "2020-01-01T00:00:00Z" };
    api.customerLinks.mockResolvedValue({ available: true, links: [old, link] });
    await mount();
    expect(screen.getByText("expired")).toBeTruthy();
    expect(screen.getAllByText(/^valid until/)).toHaveLength(1);
  });

  it("never puts the code in an href other than wa.me, nor in the page URL", async () => {
    const before = window.location.href;
    api.customerLinks.mockResolvedValue({ available: true, links: [] });
    api.issueCode.mockResolvedValue(issued());
    await mount();
    await click(screen.getByRole("button", { name: "Show my code" }));
    const hrefs = Array.from(document.querySelectorAll("[href]")).map((e) => e.getAttribute("href")!);
    for (const h of hrefs.filter((h) => h.includes("AB12-CD34"))) expect(h).toBe(WA);
    expect(window.location.href).toBe(before);
  });
});
