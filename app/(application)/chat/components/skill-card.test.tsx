// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, test, vi } from "vitest";

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn(() => ({ data: undefined, loading: false, refetch: vi.fn() })),
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import en from "@/messages/en.json";

import { SkillCard } from "./skill-card";

afterEach(cleanup);

const AGENT = { id: "a1", name: "Support", rights_mode: "private" } as never;
const PART = {
  type: "tool-skill_create",
  toolCallId: "c1",
  state: "approval-requested",
  input: { name: "Checklist", description: "d", files: [] },
  approval: { id: "ap" },
} as unknown as DynamicToolUIPart;

const card = (hideEnableOnAgent?: boolean) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <SkillCard part={PART} agent={AGENT} sessionId="s1" addToolApprovalResponse={vi.fn()} hideEnableOnAgent={hideEnableOnAgent} />
    </UserContext.Provider>
  </NextIntlClientProvider>
);

describe("SkillCard: enable on agent", () => {
  test("is offered to a user who may edit the agent", () => {
    render(card());
    expect(screen.getByText("Enable it on Support right away")).toBeTruthy();
  });

  test("is hidden when the host asks (the Sidekick panel)", () => {
    render(card(true));
    expect(screen.queryByText("Enable it on Support right away")).toBeNull();
  });
});
