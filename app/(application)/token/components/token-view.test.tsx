// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

const hook = vi.hoisted(() => ({
  state: {} as Record<string, unknown>,
}));

vi.mock("../hooks", () => ({
  usePersonalToken: () => hook.state,
}));
vi.mock("@/app/(application)/authenticated", async () => {
  const React = await import("react");
  return { UserContext: React.createContext(null) };
});
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { TokenView } from "./token-view";

const OLD = "old.token.value";
const NEW = "new.token.value";

const setHook = (token: string) => {
  hook.state = {
    status: "authenticated",
    token,
    loading: false,
    expiry: { kind: "days", days: 90 },
    renew: vi.fn(),
    renewing: false,
  };
};

const ui = () => (
  <NextIntlClientProvider locale="en" messages={enMessages}>
    <TokenView />
  </NextIntlClientProvider>
);

describe("TokenView after a renewal", () => {
  const writeText = vi.fn(async () => {});

  beforeEach(() => {
    writeText.mockClear();
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
  });
  afterEach(cleanup);

  it("masks the field again and copies the new token, not the revealed old one", async () => {
    setHook(OLD);
    const { rerender } = render(ui());

    fireEvent.click(screen.getByRole("button", { name: "Reveal" }));
    await screen.findByText(OLD);

    // The renewal replaces the token the hook hands out.
    setHook(NEW);
    rerender(ui());

    expect(screen.queryByText(OLD)).toBeNull();
    expect(screen.queryByText(NEW)).toBeNull();
    expect(screen.getByRole("button", { name: "Reveal" })).toBeTruthy();

    // The field's own copy action (the one with an aria-label) yields the new token.
    fireEvent.click(screen.getAllByLabelText("Copy token")[0]);
    await waitFor(() => expect(writeText).toHaveBeenCalledTimes(1));
    expect(writeText).toHaveBeenCalledWith(NEW);
  });
});
