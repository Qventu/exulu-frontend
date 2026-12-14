// @vitest-environment jsdom
import { MockedProvider } from "@apollo/client/testing";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import { UserContext } from "@/app/(application)/authenticated";
import { GET_PINNED_CHATS, SET_CHAT_PINNED } from "../queries";
import { ChatPinsProvider } from "./chat-pins";
import { SessionRow } from "./session-row";

vi.mock("next/navigation", () => ({
  usePathname: () => "/chat/a/new",
  useRouter: () => ({ push: vi.fn() }),
}));
vi.mock("./chat-shell", () => ({ useChatShell: () => ({ startNewChat: vi.fn() }) }));
vi.mock("@/lib/demo/flag", () => ({ isDemoMode: () => false }));
vi.mock("@/components/primitives/overflow-menu", () => ({
  OverflowMenu: ({ items }: { items: { label: string; onSelect: () => void }[] }) => (
    <>{items.map((item) => <button key={item.label} onClick={item.onSelect}>{item.label}</button>)}</>
  ),
}));
vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));
import { toast } from "sonner";

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const shared = {
  id: "s1", agent: "a", title: "Budget", created_by: 3, user: 3,
  rights_mode: "users", RBAC: { type: "users", users: [{ id: "7", rights: "read" }], roles: [] },
  createdAt: "2026-01-01", updatedAt: "2026-02-01", project: null, session_items: [],
  generating_since: null, waiting_for_approval: false, last_answer_at: null, last_seen_at: null,
};
const list = (pinned: boolean) => ({
  request: { query: GET_PINNED_CHATS, variables: { agentId: "a" } },
  result: { data: { myPinnedChats: pinned ? [shared] : [] } },
});
const save = (pinned: boolean, success = true) => ({
  request: { query: SET_CHAT_PINNED, variables: { id: "s1", pinned } },
  result: { data: { setChatPinned: success } },
});

function show(mocks: Array<ReturnType<typeof list | typeof save>>, internal = true) {
  const row = <SessionRow agentId="a" session={shared as never} mutations={{} as never} />;
  return render(
    <MockedProvider mocks={mocks} addTypename={false}>
      <UserContext.Provider value={{ user: { id: 7 } } as never}>
        <NextIntlClientProvider locale="en" messages={en} timeZone="UTC">
          {internal ? <ChatPinsProvider agentId="a">{row}</ChatPinsProvider> : row}
        </NextIntlClientProvider>
      </UserContext.Provider>
    </MockedProvider>,
  );
}

describe("personal chat pins", () => {
  it("allows pinning and unpinning a read-only share without rename or delete", async () => {
    show([list(false), save(true), list(true), save(false), list(false)]);
    fireEvent.click(await screen.findByText("Pin chat"));
    fireEvent.click(await screen.findByText("Unpin chat"));
    expect(await screen.findByText("Pin chat")).toBeTruthy();
    expect(screen.queryByText("Rename")).toBeNull();
    expect(screen.queryByText("Delete")).toBeNull();
  });

  it("does not claim success when access was revoked before pinning", async () => {
    show([list(false), save(true, false), list(false)]);
    fireEvent.click(await screen.findByText("Pin chat"));
    await vi.waitFor(() => expect(toast.error).toHaveBeenCalled());
    expect(screen.queryByText("Unpin chat")).toBeNull();
  });

  it("leaves other chat surfaces without personal pin controls", () => {
    show([], false);
    expect(screen.queryByText("Pin chat")).toBeNull();
    expect(screen.queryByText("Unpin chat")).toBeNull();
  });
});
