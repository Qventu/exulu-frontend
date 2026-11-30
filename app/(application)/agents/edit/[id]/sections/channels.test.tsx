// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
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

const HOOK = "https://api.example.com/hook";
// Like the backend: no channel row means no callback URL.
const state = (over: Partial<ChannelState> = {}): ChannelState => ({
  channel: null,
  canEnable: { ok: true },
  ...over,
  webhookUrl: "webhookUrl" in over ? over.webhookUrl! : over.channel ? HOOK : null,
});

const link = (over: Partial<ChannelLink> = {}): ChannelLink => ({
  id: "l1",
  identityMasked: "+49 *** 4567",
  userId: 1,
  userEmail: "kunde@example.com",
  linked_at: "2026-11-01T10:00:00Z",
  expires_at: "2026-12-01T10:00:00Z",
  last_seen_at: null,
  state: "valid",
  ...over,
});

const editor = (dirty = false) => ({ guest: { enabled: true }, dirty }) as any;

const tree = (entitled: boolean, dirty: boolean, workers = true) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <ConfigContext.Provider
      value={{ entitlements: { channels: entitled }, workers: { enabled: workers } } as any}
    >
      <ChannelsSection agent={{ id: "a1" } as any} editor={editor(dirty)} refs={{} as any} />
    </ConfigContext.Provider>
  </NextIntlClientProvider>
);

function mount(opts: { entitled?: boolean; dirty?: boolean; workers?: boolean } = {}) {
  const { entitled = true, dirty = false, workers = true } = opts;
  const utils = render(tree(entitled, dirty, workers));
  return { ...utils, setDirty: (d: boolean) => utils.rerender(tree(entitled, d, workers)) };
}

/** A promise the test settles by hand. */
function deferred<T>() {
  let resolve!: (v: T) => void;
  let reject!: (e: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

const saveButton = () => screen.getByRole("button", { name: "Save channel" }) as HTMLButtonElement;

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
    for (const name of ["Access token", "App secret"]) {
      expect(field(name).type).toBe("password");
      expect(field(name).getAttribute("autocomplete")).toBe("new-password");
      expect(field(name).hasAttribute("data-1p-ignore")).toBe(true);
      expect(field(name).getAttribute("data-lpignore")).toBe("true");
    }
  });

  it("sends no secrets key when the stored secrets are kept, and sends the loaded reply texts back", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    expect(field("Access token").placeholder).toBe("Stored — leave empty to keep");
    fireEvent.change(field("Display number"), { target: { value: "+49 170 2" } });
    // Whitespace only never overwrites a stored secret.
    fireEvent.change(field("Access token"), { target: { value: "   " } });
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
    expect(
      within(screen.getByRole("switch").parentElement!).getByText("Save the channel first."),
    ).toBeTruthy();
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
    expect(screen.getByRole("status").textContent).toContain("Invalid OAuth access token");
  });

  it("disables the connection test while the fields have unsaved changes", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    const button = screen.getByRole("button", { name: "Test connection" }) as HTMLButtonElement;
    expect(button.disabled).toBe(false);
    fireEvent.change(field("Access token"), { target: { value: "NEW" } });
    expect(button.disabled).toBe(true);
    expect(within(button.parentElement!).getByText("Save the channel first.")).toBeTruthy();
  });

  it("disables the connection test without a saved channel", async () => {
    api.get.mockResolvedValue(state());
    mount();
    await ready();
    expect((screen.getByRole("button", { name: "Test connection" }) as HTMLButtonElement).disabled).toBe(true);
  });

  it("explains a missing public address", async () => {
    api.get.mockResolvedValue(state({ channel: view(), webhookUrl: null }));
    mount();
    await ready();
    expect(
      screen.getByText("The server has no public address configured (BACKEND)."),
    ).toBeTruthy();
  });

  it("tells a new channel that the callback URL comes with the first save", async () => {
    api.get.mockResolvedValue(state());
    mount();
    await ready();
    expect(screen.getByText("The callback URL appears after you save the channel.")).toBeTruthy();
    expect(screen.queryByText(/no public address/)).toBeNull();
    expect(screen.queryByLabelText("Callback URL")).toBeNull();
  });

  it("shows the callback URL of a saved channel", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    expect(field("Callback URL").value).toBe(HOOK);
    expect(screen.queryByText(/after you save the channel/)).toBeNull();
  });

  it("disables Save while a toggle runs and keeps the newer config afterwards", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    const toggle = deferred<{ channel: ChannelView }>();
    api.save.mockReturnValueOnce(toggle.promise);
    fireEvent.click(screen.getByRole("switch"));
    expect(saveButton().disabled).toBe(true);
    // A late answer carrying an older config only switches the channel on.
    toggle.resolve({
      channel: view({
        enabled: true,
        config: { ...view().config, displayNumber: "+49 OLD", texts: { old: "x" } },
      }),
    });
    await waitFor(() => expect(screen.getByRole("switch").getAttribute("aria-checked")).toBe("true"));
    expect(saveButton().disabled).toBe(false);
    expect(field("Display number").value).toBe("+49 170 1");
    expect(screen.queryByText("Save the channel first.")).toBeNull();
    api.save.mockResolvedValueOnce({ channel: view({ enabled: true }) });
    fireEvent.click(saveButton());
    await waitFor(() => expect(api.save).toHaveBeenCalledTimes(2));
    expect(api.save.mock.calls[1][1].config.texts).toEqual({ welcome: "Hallo" });
  });

  it("disables Save while a token rotation runs", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    const rotate = deferred<{ verifyToken: string }>();
    api.rotateVerifyToken.mockReturnValueOnce(rotate.promise);
    fireEvent.click(screen.getByRole("button", { name: "Generate a new token" }));
    const confirm = await screen.findByRole("alertdialog");
    fireEvent.click(within(confirm).getByRole("button", { name: "Generate new token" }));
    await waitFor(() => expect(saveButton().disabled).toBe(true));
    rotate.resolve({ verifyToken: "vt_X" });
    const dialog = await screen.findByRole("dialog");
    fireEvent.click(within(dialog).getByRole("button", { name: "I have copied it" }));
    await waitFor(() => expect(saveButton().disabled).toBe(false));
  });

  it("asks for both secrets again when the stored ones can no longer be read", async () => {
    api.get.mockResolvedValue(state({ channel: view({ hasSecrets: true, needsCredentials: true }) }));
    mount();
    await ready();
    expect(field("Access token").placeholder).not.toBe("Stored — leave empty to keep");
    expect(field("App secret").placeholder).not.toBe("Stored — leave empty to keep");
    expect(
      screen.getByText(
        "The stored credentials can no longer be read. Enter the access token and the app secret again.",
      ),
    ).toBeTruthy();
    fireEvent.click(saveButton());
    expect(await screen.findAllByText("This field is required.")).toHaveLength(2);
    expect(api.save).not.toHaveBeenCalled();
  });

  it("keeps the section when the refresh after the agent save fails", async () => {
    api.get.mockResolvedValueOnce(state({ channel: view() }));
    const { setDirty } = mount({ dirty: true });
    await ready();
    fireEvent.change(field("Display number"), { target: { value: "+49 777" } });
    api.get.mockRejectedValueOnce(new ChannelApiError("boom", 500));
    setDirty(false);
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
    await act(async () => {});
    expect(screen.queryByText("The channel could not be loaded.")).toBeNull();
    expect(field("Display number").value).toBe("+49 777");
  });

  describe("an agent save during the first load", () => {
    it("keeps the first load's values", async () => {
      const first = deferred<ChannelState>();
      api.get.mockReturnValueOnce(first.promise);
      api.get.mockResolvedValue(state({ channel: view() }));
      const { setDirty } = mount({ dirty: true });
      setDirty(false);
      await act(async () => {});
      first.resolve(state({ channel: view() }));
      await ready();
      await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
      expect(field("Phone number ID").value).toBe("555");
      expect(field("Display number").value).toBe("+49 170 1");
    });

    it("shows the load error with retry when the first load fails and the refresh fails too", async () => {
      const first = deferred<ChannelState>();
      api.get.mockReturnValueOnce(first.promise);
      api.get.mockRejectedValueOnce(new ChannelApiError("boom", 500));
      const { setDirty } = mount({ dirty: true });
      setDirty(false);
      await act(async () => {});
      first.reject(new ChannelApiError("boom", 500));
      expect(await screen.findByText("The channel could not be loaded.")).toBeTruthy();
      await act(async () => {});
      expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
      expect(screen.queryByText("Loading channel…")).toBeNull();
    });

    it("shows the loaded values when the first load succeeds and the refresh fails", async () => {
      const first = deferred<ChannelState>();
      api.get.mockReturnValueOnce(first.promise);
      api.get.mockRejectedValueOnce(new ChannelApiError("boom", 500));
      const { setDirty } = mount({ dirty: true });
      setDirty(false);
      await act(async () => {});
      first.resolve(state({ channel: view() }));
      await ready();
      await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
      await act(async () => {});
      expect(field("Phone number ID").value).toBe("555");
      expect(screen.queryByText("The channel could not be loaded.")).toBeNull();
    });
  });

  it("refreshes after the agent save only once a running toggle has finished", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    const { setDirty } = mount({ dirty: true });
    await ready();
    const toggle = deferred<{ channel: ChannelView }>();
    api.save.mockReturnValueOnce(toggle.promise);
    fireEvent.click(screen.getByRole("switch"));
    setDirty(false);
    await act(async () => {});
    expect(api.get).toHaveBeenCalledTimes(1);
    toggle.resolve({ channel: view({ enabled: true }) });
    await waitFor(() => expect(api.get).toHaveBeenCalledTimes(2));
  });

  it("offers a retry when the linked numbers cannot be loaded", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    api.links.mockReset();
    api.links.mockRejectedValueOnce(new ChannelApiError("boom", 500));
    mount();
    await ready();
    expect(await screen.findByText("The linked numbers could not be loaded.")).toBeTruthy();
    api.links.mockResolvedValueOnce([
      link({ userEmail: null, last_seen_at: "2026-11-20T10:00:00Z" }),
    ]);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    const number = await screen.findByText("+49 *** 4567");
    const cells = number.closest("tr")!.querySelectorAll("td");
    expect(cells[1].textContent).toBe("—");
    expect(screen.queryByText("The linked numbers could not be loaded.")).toBeNull();
  });

  it("warns that the channel will not answer without workers", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount({ workers: false });
    await ready();
    expect(screen.getByText(/will not answer until background workers run/)).toBeTruthy();
  });

  it("does not warn about workers when they run", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    mount();
    await ready();
    expect(screen.queryByText(/background workers/)).toBeNull();
  });

  it("revokes a link after confirmation and reloads the list", async () => {
    api.get.mockResolvedValue(state({ channel: view() }));
    api.links.mockResolvedValueOnce([link()]);
    mount();
    await ready();
    const number = await screen.findByText("+49 *** 4567");
    expect(number.closest("tr")!.querySelectorAll("td")[1].textContent).toBe("kunde@example.com");
    fireEvent.click(screen.getByRole("button", { name: "Revoke" }));
    const confirm = await screen.findByRole("alertdialog");
    api.revokeLink.mockResolvedValueOnce(undefined);
    api.links.mockResolvedValueOnce([]);
    fireEvent.click(within(confirm).getByRole("button", { name: "Revoke" }));
    await waitFor(() => expect(api.revokeLink).toHaveBeenCalledWith("a1", "l1"));
    expect(await screen.findByText("No number linked yet.")).toBeTruthy();
  });
});
