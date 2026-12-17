// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const lookups = vi.hoisted(() => ({ skipped: [] as boolean[] }));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((_query: unknown, options?: { skip?: boolean }) => {
      lookups.skipped.push(!!options?.skip);
      if (options?.skip) return { data: undefined, loading: false };
      return {
        data: { variablesPagination: { items: [{ id: "v1", name: "TAVILY_KEY", encrypted: true }, { id: "v2", name: "BRAVE_KEY", encrypted: true }] } },
        loading: false,
      };
    }),
  };
});

vi.mock("@/lib/api/client", () => ({ getToken: vi.fn(async () => "jwt-token") }));

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import en from "@/messages/en.json";

import { SidekickSecretCard } from "./sidekick-secret-card";

const config = (backend: string) => ({ backend, sidekick: { enabled: true, recommendedModel: null, agentId: "sk" } }) as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", variables: "write" } };
const NO_VARS = { id: 2, super_admin: false, role: { name: "member" } };

function Tree({ children, backend = "http://backend", user = ADMIN }: { children: React.ReactNode; backend?: string; user?: unknown }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={{ user }}>
        <ConfigContext.Provider value={config(backend)}>{children}</ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );
}

const part = (input: Record<string, unknown> = {}, extra: Record<string, unknown> = {}) =>
  ({
    type: "tool-sidekick_request_secret",
    toolCallId: "call-1",
    state: "approval-requested",
    input: { purpose: "Search the web", suggested_name: "SEARCH_KEY", provider_choices: ["tavily", "brave"], ...input },
    approval: { id: "ap-1" },
    ...extra,
  }) as unknown as DynamicToolUIPart;

const answer = (status: number, body: unknown) => ({ status, ok: status < 400, json: async () => body });
const fetchMock = vi.fn();

const renderCard = (p = part(), respond = vi.fn(), tree: { backend?: string; user?: unknown; sessionId?: string } = {}) => {
  const { sessionId = "sess-1", ...rest } = tree;
  render(
    <Tree {...rest}>
      <SidekickSecretCard part={p} sessionId={sessionId} addToolApprovalResponse={respond} />
    </Tree>,
  );
  return respond;
};
const keyInput = () => screen.getByLabelText("Key") as HTMLInputElement;
const type = (el: HTMLElement, value: string) => fireEvent.change(el, { target: { value } });
const save = () => screen.getByRole("button", { name: "Save key" }) as HTMLButtonElement;
const body = (call = 0) => JSON.parse(fetchMock.mock.calls[call][1].body as string);

beforeEach(() => {
  fetchMock.mockReset();
  lookups.skipped = [];
  vi.stubGlobal("fetch", fetchMock);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.clear();
});

describe("SidekickSecretCard: saving", () => {
  test("posts the value to /sidekick/secret with session, tool call id, name and provider, then approves", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true, variable: "SEARCH_KEY" }));
    const respond = renderCard();
    expect(screen.getByText("Search the web")).toBeTruthy();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await waitFor(() => expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true }));
    expect(fetchMock).toHaveBeenCalledTimes(1);
    const [url, init] = fetchMock.mock.calls[0];
    expect(url).toBe("http://backend/sidekick/secret");
    expect(init.method).toBe("POST");
    expect(init.headers.Authorization).toBe("Bearer jwt-token");
    expect(body()).toEqual({ session: "sess-1", toolCallId: "call-1", name: "SEARCH_KEY", value: "tvly-secret", provider: "tavily", replace: false });
    // The approval answer carries nothing else: the backend logs the run request.
    expect(respond.mock.calls[0][0]).toEqual({ id: "ap-1", approved: true });
  });

  test("the password input is a password field the browser may not remember", () => {
    renderCard();
    expect(keyInput().type).toBe("password");
    expect(keyInput().autocomplete).toBe("new-password");
    expect(keyInput().getAttribute("data-1p-ignore")).not.toBeNull();
    expect(keyInput().getAttribute("data-lpignore")).toBe("true");
    expect(keyInput().getAttribute("data-form-type")).toBe("other");
  });

  test("the password input is empty after a successful save, and the value is not in localStorage", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true, variable: "SEARCH_KEY" }));
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await waitFor(() => expect(respond).toHaveBeenCalled());
    expect(screen.getByText("Key saved")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("tvly-secret");
    expect(JSON.stringify({ ...localStorage })).not.toContain("tvly-secret");
    expect(JSON.stringify({ ...sessionStorage })).not.toContain("tvly-secret");
  });

  test.each([
    [403, { ok: false, error: "no_access" }, "You cannot store keys on this instance"],
    [404, { ok: false, error: "not_pending" }, "This request has expired. Ask the Sidekick again."],
    [500, { ok: false }, "The key could not be saved. Try again."],
    [400, { ok: false, error: "invalid" }, "The key or its name is not valid"],
    [404, { ok: false, error: "unknown_variable" }, "This key no longer exists. Choose another one."],
  ])("does not approve when the server refuses (%i)", async (status, answerBody, message) => {
    fetchMock.mockResolvedValue(answer(status, answerBody));
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    expect(await screen.findByText(new RegExp(message))).toBeTruthy();
    expect(respond).not.toHaveBeenCalled();
  });

  test("a network failure does not approve and says so", async () => {
    fetchMock.mockRejectedValue(new Error("boom tvly-secret"));
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    expect(await screen.findByText("The key could not be saved. Try again.")).toBeTruthy();
    expect(document.body.innerHTML).not.toContain("boom");
    expect(respond).not.toHaveBeenCalled();
  });

  test("asks before replacing an existing name and sends replace: true after the confirmation", async () => {
    fetchMock.mockResolvedValueOnce(answer(409, { ok: false, error: "exists" })).mockResolvedValueOnce(answer(200, { ok: true, variable: "SEARCH_KEY" }));
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    expect(await screen.findByText("A key with this name already exists. Replace it?")).toBeTruthy();
    expect(respond).not.toHaveBeenCalled();
    expect(body(0).replace).toBe(false);
    fireEvent.click(screen.getByRole("button", { name: "Replace" }));
    await waitFor(() => expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true }));
    expect(body(1)).toEqual({ session: "sess-1", toolCallId: "call-1", name: "SEARCH_KEY", value: "tvly-secret", provider: "tavily", replace: true });
  });

  test("“Change the name” drops the question and keeps the typed key", async () => {
    fetchMock.mockResolvedValue(answer(409, { ok: false, error: "exists" }));
    renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await screen.findByText("A key with this name already exists. Replace it?");
    fireEvent.click(screen.getByRole("button", { name: "Change the name" }));
    expect(screen.queryByText("A key with this name already exists. Replace it?")).toBeNull();
    expect(keyInput().value).toBe("tvly-secret");
  });

  test("an invalid name disables Save key", () => {
    renderCard();
    type(keyInput(), "tvly-secret");
    expect(save().disabled).toBe(false);
    type(screen.getByLabelText("Name of the key"), "1 bad name");
    expect(save().disabled).toBe(true);
    expect(screen.getByText("Letters, digits and underscores; starts with a letter.")).toBeTruthy();
  });

  test("an empty key disables Save key", () => {
    renderCard();
    expect(save().disabled).toBe(true);
  });

  test("a second click while saving posts once", async () => {
    let finish: (v: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    fireEvent.click(screen.getByRole("button", { name: "Saving…" }));
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    finish(answer(500, { ok: false }));
    await screen.findByText("The key could not be saved. Try again.");
  });
});

describe("SidekickSecretCard: a stored key", () => {
  test("“use a stored key” posts existing: true and no value", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true, variable: "BRAVE_KEY" }));
    const respond = renderCard(part({ existing_variable_ok: true }));
    fireEvent.click(screen.getByRole("switch", { name: "Use a key that is already stored" }));
    expect(screen.queryByLabelText("Key")).toBeNull();
    fireEvent.change(screen.getByLabelText("Stored key"), { target: { value: "BRAVE_KEY" } });
    fireEvent.click(save());
    await waitFor(() => expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true }));
    const sent = body();
    expect(sent).toEqual({ session: "sess-1", toolCallId: "call-1", name: "BRAVE_KEY", existing: true, provider: "tavily", replace: false });
    expect("value" in sent).toBe(false);
  });

  test("the switch is absent without the variables read right, or when the tool does not offer it", () => {
    renderCard(part({ existing_variable_ok: true }), vi.fn(), { user: NO_VARS });
    expect(screen.queryByRole("switch")).toBeNull();
    cleanup();
    renderCard(part({ existing_variable_ok: false }));
    expect(screen.queryByRole("switch")).toBeNull();
  });

  test("Save key stays off until a stored key is chosen", () => {
    renderCard(part({ existing_variable_ok: true }));
    fireEvent.click(screen.getByRole("switch"));
    expect(save().disabled).toBe(true);
  });
});

describe("SidekickSecretCard: deny, origin, states", () => {
  test("Deny answers approved: false and posts nothing", () => {
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("an invalid backend address blocks the form", () => {
    renderCard(part(), vi.fn(), { backend: "not a url" });
    expect(screen.getByText("The key cannot be sent to this address.")).toBeTruthy();
    expect(screen.queryByLabelText("Key")).toBeNull();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  test("streaming input shows a preparing line", () => {
    renderCard(part({}, { state: "input-streaming", approval: undefined }));
    expect(screen.getByText("Preparing…")).toBeTruthy();
    expect(screen.queryByLabelText("Key")).toBeNull();
  });

  test("a denied call shows the denied line", () => {
    renderCard(part({}, { state: "output-denied", approval: { id: "ap-1", approved: false } }));
    expect(screen.getByText("Not done: you denied it.")).toBeTruthy();
  });

  test("a stored output is one line naming the variable", () => {
    renderCard(part({}, { state: "output-available", output: { type: "sidekick_secret_stored", stored: true, variable: "SEARCH_KEY", result: "ok" } }));
    expect(screen.getByText("Key stored as SEARCH_KEY")).toBeTruthy();
    expect(screen.queryByLabelText("Key")).toBeNull();
  });

  test("a not-stored and a no-access output show the result text", () => {
    renderCard(part({}, { state: "output-available", output: { type: "sidekick_secret_not_stored", stored: false, result: "The person did not provide a key." } }));
    expect(screen.getByText("The person did not provide a key.")).toBeTruthy();
    cleanup();
    renderCard(part({}, { state: "output-available", output: { type: "sidekick_no_access", result: "Needs the variables right." } }));
    expect(screen.getByText("Needs the variables right.")).toBeTruthy();
  });

  test("a preliminary output counts as not finished", () => {
    renderCard(part({}, { state: "output-available", preliminary: true, output: { type: "sidekick_secret_stored", stored: true, variable: "X", result: "" } }));
    expect(screen.queryByText("Key stored as X")).toBeNull();
    expect(screen.getByText("Asking for a key…")).toBeTruthy();
  });

  test("an approved, running call shows the working line", () => {
    renderCard(part({}, { state: "approval-responded", approval: { id: "ap-1", approved: true } }));
    expect(screen.getByText("Asking for a key…")).toBeTruthy();
  });
});

describe("SidekickSecretCard: review fixes", () => {
  test("a card that mounted while streaming shows the full name and posts the shown provider", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true, variable: "SEARCH_KEY" }));
    const respond = vi.fn();
    const view = (p: DynamicToolUIPart) => (
      <Tree>
        <SidekickSecretCard part={p} sessionId="sess-1" addToolApprovalResponse={respond} />
      </Tree>
    );
    const { rerender } = render(view(part({ purpose: "Sea", suggested_name: "SEA", provider_choices: undefined }, { state: "input-streaming", approval: undefined })));
    rerender(view(part()));
    expect((screen.getByLabelText("Name of the key") as HTMLInputElement).value).toBe("SEARCH_KEY");
    expect((screen.getByLabelText("Provider") as HTMLSelectElement).value).toBe("tavily");
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await waitFor(() => expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true }));
    expect(body()).toMatchObject({ name: "SEARCH_KEY", provider: "tavily" });
  });

  test("Deny is disabled while a save is in flight and a late 200 never approves after a deny", async () => {
    let finish: (v: unknown) => void = () => {};
    fetchMock.mockReturnValue(new Promise((resolve) => (finish = resolve)));
    const respond = renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await waitFor(() => expect(fetchMock).toHaveBeenCalledTimes(1));
    const deny = screen.getByRole("button", { name: "Deny" }) as HTMLButtonElement;
    expect(deny.disabled).toBe(true);
    fireEvent.click(deny);
    expect(respond).not.toHaveBeenCalled();
    finish(answer(200, { ok: true, variable: "SEARCH_KEY" }));
    await waitFor(() => expect(respond).toHaveBeenCalledTimes(1));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
  });

  test("without the variables write right the key form is replaced by the no-access text, Deny stays", () => {
    const respond = renderCard(part(), vi.fn(), { user: { id: 3, super_admin: false, role: { name: "r", variables: "read" } } });
    expect(screen.getByText(/You cannot store keys on this instance/)).toBeTruthy();
    expect(screen.queryByLabelText("Key")).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: false });
  });

  test("the provider options use the display names", () => {
    renderCard();
    expect(screen.getByRole("option", { name: "Brave Search" })).toBeTruthy();
    expect(screen.getByRole("option", { name: "Tavily" })).toBeTruthy();
  });

  test("a reader may still use a stored key when the tool allows it", async () => {
    fetchMock.mockResolvedValue(answer(200, { ok: true, variable: "BRAVE_KEY" }));
    const respond = renderCard(part({ existing_variable_ok: true }), vi.fn(), { user: { id: 3, super_admin: false, role: { name: "r", variables: "read" } } });
    // Neutral text instead of the red no-access line, because a stored key can be chosen.
    expect(screen.getByText("You can choose a key that is already stored. Only a person whose role may manage variables can add a new one.")).toBeTruthy();
    expect(screen.queryByText(/You cannot store keys on this instance/)).toBeNull();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByLabelText("Key")).toBeNull();
    expect((screen.getByRole("switch") as HTMLButtonElement).getAttribute("aria-checked")).toBe("true");
    fireEvent.change(screen.getByLabelText("Stored key"), { target: { value: "BRAVE_KEY" } });
    fireEvent.click(save());
    await waitFor(() => expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true }));
    expect(body().existing).toBe(true);
  });

  test("after not_pending the form stays disabled even when the name is edited; only Deny remains", async () => {
    fetchMock.mockResolvedValue(answer(404, { ok: false, error: "not_pending" }));
    renderCard();
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    await screen.findByText("This request has expired. Ask the Sidekick again.");
    expect(screen.queryByLabelText("Key")).toBeNull();
    expect(screen.queryByRole("button", { name: "Save key" })).toBeNull();
    expect(screen.getByRole("button", { name: "Deny" })).toBeTruthy();
  });

  test("an empty session id is not posted", async () => {
    const respond = renderCard(part(), vi.fn(), { sessionId: "" });
    type(keyInput(), "tvly-secret");
    fireEvent.click(save());
    expect(await screen.findByText("The key could not be saved. Try again.")).toBeTruthy();
    expect(fetchMock).not.toHaveBeenCalled();
    expect(respond).not.toHaveBeenCalled();
  });
});
