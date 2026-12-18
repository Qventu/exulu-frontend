// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ list: [] as unknown, enabled: [] as boolean[] }));
vi.mock("@/lib/connectors", async (orig) => ({
  ...(await orig<typeof import("@/lib/connectors")>()),
  useConnectors: (enabled: boolean) => {
    mocks.enabled.push(enabled);
    return { list: enabled ? mocks.list : [], status: "ready" };
  },
}));

import { UserContext } from "@/app/(application)/authenticated";
import { parseConnectorsResponse } from "@/lib/connectors";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { WaitingNotice } from "./waiting-notice";

const connector = (name: string, waitsFor: string[]) => ({ id: `id-${name}`, name, description: "", ready: waitsFor.length === 0, waitsFor, connected: false, tools: [] });
const setList = (...connectors: unknown[]) => {
  mocks.list = parseConnectorsResponse({ ok: true, connectors });
};
const show = (user: unknown, onAsk = vi.fn(), locale: "en" | "de" = "en") => {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : de}>
      <UserContext.Provider value={user === undefined ? null : { user }}>
        <WaitingNotice onAsk={onAsk} />
      </UserContext.Provider>
    </NextIntlClientProvider>,
  );
  return onAsk;
};
const superAdmin = { id: 1, super_admin: true };

beforeEach(() => {
  mocks.enabled = [];
  setList(connector("hubspot", ["review"]));
});
afterEach(cleanup);

describe("the notice for a connector that waits for a super admin", () => {
  it("names the connector and fills the composer with a request; it sends nothing itself", () => {
    const onAsk = show(superAdmin);
    expect(screen.getByRole("note").textContent).toContain("The connector “hubspot” waits for you.");
    fireEvent.click(screen.getByRole("button", { name: "Show me" }));
    expect(onAsk).toHaveBeenCalledTimes(1);
    expect(onAsk).toHaveBeenCalledWith("What does the connector “hubspot” wait for? Show me the card so I can take the step.");
  });

  it("counts several and asks for all of them", () => {
    setList(connector("hubspot", ["review"]), connector("wiki", ["address", "app_details"]), connector("ready", []));
    const onAsk = show(superAdmin);
    expect(screen.getByRole("note").textContent).toContain("2 connectors wait for you.");
    fireEvent.click(screen.getByRole("button", { name: "Show me" }));
    expect(onAsk).toHaveBeenCalledWith("Which connectors wait for me? Show me the cards one after the other.");
  });

  it("stays away when nothing waits for a super admin: ready, or waiting for app details or a sign-in", () => {
    setList(connector("ready", []), connector("app", ["app_details"]), connector("signin", ["first_sign_in"]));
    show(superAdmin);
    expect(screen.queryByRole("note")).toBeNull();
  });

  it.each([
    ["no user", undefined],
    ["an ordinary user", { id: 2 }],
    ["a role called admin without the flag", { id: 3, super_admin: false, role: { name: "admin" } }],
  ])("shows nothing to %s and does not ask for the list", (_name, user) => {
    show(user);
    expect(screen.queryByRole("note")).toBeNull();
    expect(mocks.enabled.every((e) => e === false)).toBe(true);
  });

  it("is German and formal", () => {
    const onAsk = show(superAdmin, vi.fn(), "de");
    expect(screen.getByRole("note").textContent).toContain("Der Konnektor „hubspot“ wartet auf Sie.");
    fireEvent.click(screen.getByRole("button", { name: "Anzeigen" }));
    expect(onAsk.mock.calls[0][0]).toContain("Zeigen Sie mir die Karte");
  });
});
