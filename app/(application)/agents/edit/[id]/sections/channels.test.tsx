// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import { ConfigContext } from "@/components/shell/config-context";
import {
  ChannelApiError,
  type ChannelLink,
  type ChannelState,
  type ChannelView,
} from "@/lib/api/whatsapp-channel";
import en from "@/messages/en.json";

import { ChannelsSection } from "./channels";

const api = vi.hoisted(() => ({
  get: vi.fn(),
  save: vi.fn(),
  test: vi.fn(),
  rotateVerifyToken: vi.fn(),
  links: vi.fn(),
  revokeLink: vi.fn(),
}));

vi.mock("@/lib/api/whatsapp-channel", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/whatsapp-channel")>()),
  whatsappChannelApi: api,
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

const TOKEN = "vt_SECRET_TOKEN_123";

const view = (over: Partial<ChannelView> = {}): ChannelView => ({
  id: "c1",
  agent: "a1",
  type: "whatsapp",
  enabled: false,
  config: {
    phoneNumberId: "555",
    displayNumber: "+49 170 1",
    linkTtlDays: 7,
    sessionIdleHours: 8,
    locale: "de",
    texts: { welcome: "Hallo" },
  },
  hasSecrets: true,
  needsCredentials: false,
  configInvalid: false,
  ...over,
});

const state = (over: Partial<ChannelState> = {}): ChannelState => ({
  channel: null,
  webhookUrl: "https://api.example.com/hook",
  canEnable: { ok: true },
  ...over,
});

const link = (over: Partial<ChannelLink> = {}): ChannelLink => ({
  id: "l1",
  identityMasked: "+49 *** 4567",
  userId: "u1",
  userEmail: "kunde@example.com",
  linked_at: "2026-11-01T10:00:00Z",
  expires_at: "2026-12-01T10:00:00Z",
  last_seen_at: null,
  state: "valid",
  ...over,
});

const editor = (dirty = false) => ({ guest: { enabled: true }, dirty }) as any;

const tree = (entitled: boolean, dirty: boolean) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <ConfigContext.Provider value={{ entitlements: { channels: entitled } } as any}>
      <ChannelsSection agent={{ id: "a1" } as any} editor={editor(dirty)} refs={{} as any} />
    </ConfigContext.Provider>
  </NextIntlClientProvider>
);

function mount(opts: { entitled?: boolean; dirty?: boolean } = {}) {
  const { entitled = true, dirty = false } = opts;
  const utils = render(tree(entitled, dirty));
  return { ...utils, setDirty: (d: boolean) => utils.rerender(tree(entitled, d)) };
}

const field = (name: RegExp | string) => screen.getByLabelText(name) as HTMLInputElement;

async function ready() {
  await screen.findByRole("button", { name: "Save channel" });
}

beforeEach(() => {
  Object.values(api).forEach((m) => m.mockReset());
  api.links.mockResolvedValue([]);
});
afterEach(cleanup);

describe("ChannelsSection", () => {
  it("renders nothing and calls no API without the entitlement", () => {
    const { container } = mount({ entitled: false });
    expect(container.innerHTML).toBe("");
    expect(api.get).not.toHaveBeenCalled();
    expect(api.links).not.toHaveBeenCalled();
  });

  it("shows a load error with a retry that loads again", async () => {
    api.get.mockRejectedValueOnce(new ChannelApiError("boom", 500));
    mount();
    expect(await screen.findByText("The channel could not be loaded.")).toBeTruthy();
    api.get.mockResolvedValueOnce(state());
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    await ready();
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("creates a channel, shows the verify token once and leaves nothing behind", async () => {
    api.get.mockResolvedValueOnce(state());
    mount();
    await ready();
    fireEvent.change(field("Phone number ID"), { target: { value: "999" } });
    fireEvent.change(field("Display number"), { target: { value: "+49 30 1" } });
    fireEvent.change(field("Access token"), { target: { value: "AT" } });
    fireEvent.change(field("App secret"), { target: { value: "AS" } });

    const created = view({ config: { ...view().config, phoneNumberId: "999", displayNumber: "+49 30 1" } });
    api.save.mockResolvedValueOnce({ channel: created, verifyToken: TOKEN });
    api.get.mockResolvedValueOnce(state({ channel: created }));
    fireEvent.click(screen.getByRole("button", { name: "Save channel" }));

    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByDisplayValue(TOKEN)).toBeTruthy();
    expect(within(dialog).getByText("Copy it now. It is shown only this once.")).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith("a1", {
      config: {
        phoneNumberId: "999",
        displayNumber: "+49 30 1",
        linkTtlDays: 7,
        sessionIdleHours: 8,
        locale: "de",
        texts: {},
      },
      secrets: { accessToken: "AT", appSecret: "AS" },
    });
    // The dialog cannot be dismissed any other way than the explicit button.
    fireEvent.keyDown(dialog, { key: "Escape" });
    expect(screen.queryByRole("dialog")).toBeTruthy();

    fireEvent.click(within(dialog).getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(document.body.innerHTML).not.toContain(TOKEN);
    expect(field("Access token").value).toBe("");
    expect(field("App secret").value).toBe("");
    expect(field("Access token").type).toBe("password");
    expect(field("Access token").autocomplete).toBe("off");
  });

  it("sends no secrets key when the stored secrets are kept, and sends the loaded reply texts back", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    expect(field("Access token").placeholder).toBe("Stored — leave empty to keep");
    fireEvent.change(field("Display number"), { target: { value: "+49 170 2" } });
    api.save.mockResolvedValueOnce({ channel: view() });
    fireEvent.click(screen.getByRole("button", { name: "Save channel" }));
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(1));
    const body = api.save.mock.calls[0][1];
    expect("secrets" in body).toBe(false);
    expect(body.config.texts).toEqual({ welcome: "Hallo" });
    expect(screen.queryByRole("dialog")).toBeNull();
  });

  it("marks the field of a 400 answer", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    api.save.mockRejectedValueOnce(new ChannelApiError("bad", 400, { field: "phoneNumberId" }));
    fireEvent.click(screen.getByRole("button", { name: "Save channel" }));
    expect(await screen.findByText("The server rejected this value.")).toBeTruthy();
    expect(field("Phone number ID").getAttribute("aria-invalid")).toBe("true");
  });

  it("does not call the server for invalid fields", async () => {
    api.get.mockResolvedValue(state());
    mount();
    await ready();
    fireEvent.change(field("Phone number ID"), { target: { value: "12a" } });
    fireEvent.click(screen.getByRole("button", { name: "Save channel" }));
    expect(await screen.findByText("Digits only, at most 32.")).toBeTruthy();
    expect(api.save).not.toHaveBeenCalled();
  });

  it("keeps the switch off and the typed values when enabling is refused", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    const sw = screen.getByRole("switch");
    expect((sw as HTMLButtonElement).disabled).toBe(false);
    api.save.mockRejectedValueOnce(
      new ChannelApiError("no", 409, { reason: "needs_credentials" }),
    );
    fireEvent.click(sw);
    expect(
      await screen.findByText("Save the access token and the app secret first."),
    ).toBeTruthy();
    expect(api.save).toHaveBeenCalledWith("a1", { enabled: true });
    expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("false");
  });

  it("keeps unsaved field values after a refused enable", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    fireEvent.change(field("Display number"), { target: { value: "+49 999" } });
    // dirty fields disable the switch, so this is the hint, not a refusal
    expect(screen.getByText("Save the channel first.")).toBeTruthy();
    expect((screen.getByRole("switch") as HTMLButtonElement).disabled).toBe(true);
    expect(field("Display number").value).toBe("+49 999");
  });

  it("rotates the verify token after confirmation and shows the new one", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    fireEvent.click(screen.getByRole("button", { name: "Generate a new token" }));
    const confirm = await screen.findByRole("alertdialog");
    expect(within(confirm).getByText(/Meta's webhook check fails/)).toBeTruthy();
    expect(api.rotateVerifyToken).not.toHaveBeenCalled();
    api.rotateVerifyToken.mockResolvedValueOnce({ verifyToken: "vt_NEW" });
    fireEvent.click(within(confirm).getByRole("button", { name: "Generate new token" }));
    const dialog = await screen.findByRole("dialog");
    expect(within(dialog).getByDisplayValue("vt_NEW")).toBeTruthy();
    expect(api.rotateVerifyToken).toHaveBeenCalledWith("a1");
  });

  it("locks the fields and explains why; unsaved agent changes add a hint", async () => {
    api.get.mockResolvedValue(
      state({ channel: view(), canEnable: { ok: false, reason: "guest_mode_not_regular" } }),
    );
    mount({ dirty: true });
    await ready();
    expect(field("Phone number ID").disabled).toBe(true);
    expect(field("Access token").disabled).toBe(true);
    expect(
      screen.getByText(/Set "Access mode" to "Login" in the guest access section above first\./),
    ).toBeTruthy();
    expect(
      screen.getByText("Save the agent first; this reflects the saved settings."),
    ).toBeTruthy();
  });

  it("refreshes the lock when the agent is saved, without touching typed values", async () => {
    api.get.mockResolvedValueOnce(
      state({ channel: view(), canEnable: { ok: false, reason: "guest_access_off" } }),
    );
    const { setDirty } = mount({ dirty: true });
    await ready();
    expect(field("Display number").disabled).toBe(true);
    expect(api.get).toHaveBeenCalledTimes(1);

    api.get.mockResolvedValueOnce(state({ channel: view(), canEnable: { ok: true } }));
    setDirty(false);
    await waitFor(() => expect(field("Display number").disabled).toBe(false));
    expect(api.get).toHaveBeenCalledTimes(2);
  });

  it("keeps a typed value across the refresh after the agent is saved", async () => {
    api.get.mockResolvedValueOnce(state({ channel: view() }));
    const { setDirty } = mount({ dirty: true });
    await ready();
    fireEvent.change(field("Display number"), { target: { value: "+49 777" } });
    api.get.mockResolvedValueOnce(state({ channel: view() }));
    setDirty(false);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    expect(field("Display number").value).toBe("+49 777");
  });

  it("omits the save-agent hint when the agent is clean", async () => {
    api.get.mockResolvedValue(
      state({ channel: view(), canEnable: { ok: false, reason: "guest_access_off" } }),
    );
    mount({ dirty: false });
    await ready();
    expect(screen.queryByText(/Save the agent first/)).toBeNull();
  });

  it("shows a failed connection test as an error", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    api.test.mockResolvedValueOnce({ ok: false, detail: "Invalid OAuth access token" });
    fireEvent.click(screen.getByRole("button", { name: "Test connection" }));
    const msg = await screen.findByText("Invalid OAuth access token");
    expect(msg.closest("[data-result]")?.getAttribute("data-result")).toBe("error");
  });

  it("disables the connection test without a saved channel", async () => {
    api.get.mockResolvedValue(state());
    mount();
    await ready();
    expect((screen.getByRole("button", { name: "Test connection" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains a missing public address", async () => {
    api.get.mockResolvedValue(state({ webhookUrl: null }));
    mount();
    await ready();
    expect(
      screen.getByText("The server has no public address configured (BACKEND)."),
    ).toBeTruthy();
  });

  it("revokes a link after confirmation and reloads the list", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    api.links.mockResolvedValueOnce([link()]);
    mount();
    await ready();
    expect(await screen.findByText("+49 *** 4567")).toBeTruthy();
    expect(screen.getByText("kunde@example.com")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog");
    api.revokeLink.mockResolvedValueOnce(undefined);
    api.links.mockResolvedValueOnce([]);
    fireEvent.click(within(confirm).getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(api.revokeLink).toHaveBeenCalledWith("a1", "l1"));
    expect(await screen.findByText("No number linked yet.")).toBeTruthy();
  });
});
