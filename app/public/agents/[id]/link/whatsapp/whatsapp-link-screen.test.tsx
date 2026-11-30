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
vi.mock("next-auth/react", () => ({
  SessionProvider: ({ children }: { children: React.ReactNode }) => <>{children}</>,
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
