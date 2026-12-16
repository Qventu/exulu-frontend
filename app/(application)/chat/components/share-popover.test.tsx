// @vitest-environment jsdom
/**
 * SharePopover's copy-link control follows the shell's `hideShareLink`: a
 * host whose sessions have no URL of their own (the Sidekick panel) must not
 * offer the host page's address as "the conversation", while the
 * access-rights editor stays.
 */
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, test, vi } from "vitest";

import enMessages from "@/messages/en.json";
import type { AgentSession } from "@/types/models/agent-session";

import { ChatShellContext, type ChatShellContextValue } from "./chat-shell";
import { SharePopover } from "./share-popover";

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useMutation: () => [vi.fn(), { loading: false }],
}));
// The editor's internals (user/role pickers, their queries) are not under test.
vi.mock("@/components/rbac", () => ({
  RBACControl: () => <div data-testid="rbac-control" />,
}));

const SESSION = {
  id: "s-1",
  title: "Support agent",
  agent: "agent-1",
  rights_mode: "private",
  RBAC: { users: [], roles: [] },
} as unknown as AgentSession;

const shell = (hideShareLink?: boolean) =>
  ({
    agent: { id: "agent-1" },
    historySheetOpen: false,
    setHistorySheetOpen: () => {},
    railCollapsed: true,
    setRailCollapsed: () => {},
    toggleHistory: () => {},
    newChatNonce: 0,
    startNewChat: () => {},
    beginLazyCreate: () => () => {},
    ...(hideShareLink === undefined ? {} : { hideShareLink }),
  }) as unknown as ChatShellContextValue;

function renderShare(value: ChatShellContextValue) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ChatShellContext.Provider value={value}>
        <SharePopover session={SESSION} open onOpenChange={() => {}} />
      </ChatShellContext.Provider>
    </NextIntlClientProvider>,
  );
}

const copyLabel = enMessages.chat.share.copyLink;
const accessLabel = enMessages.chat.share.access;

afterEach(cleanup);

describe("SharePopover copy link", () => {
  test("is offered when the host does not hide it", () => {
    renderShare(shell());
    expect(screen.getByRole("button", { name: copyLabel })).toBeTruthy();
    expect(screen.getByRole("button", { name: accessLabel })).toBeTruthy();
  });

  test("is absent with hideShareLink, and the access editor stays", () => {
    renderShare(shell(true));
    expect(screen.queryByRole("button", { name: copyLabel })).toBeNull();
    expect(
      screen.queryByRole("textbox", { name: enMessages.chat.share.linkLabel }),
    ).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: accessLabel }));
    expect(screen.getByTestId("rbac-control")).toBeTruthy();
  });
});
