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

// Found in a real session on 2026-12-17: the card is mounted while the model
// is still streaming the tool input, when there is no name or description
// yet, and it used to read them only once, at mount. The fields then stayed
// empty and the user had to type a name for a skill the model had named.
describe("SkillCard: fields follow a tool input that arrives after mount", () => {
  const streaming = { type: "tool-skill_create", toolCallId: "c2", state: "input-streaming", input: undefined } as unknown as DynamicToolUIPart;
  const partial = { type: "tool-skill_create", toolCallId: "c2", state: "input-streaming", input: { name: "Lead qua" } } as unknown as DynamicToolUIPart;
  const ready = {
    type: "tool-skill_create",
    toolCallId: "c2",
    state: "approval-requested",
    input: { name: "Lead qualify", description: "Grade a lead", files: [{ path: "SKILL.md", content: "x" }] },
    approval: { id: "ap2" },
  } as unknown as DynamicToolUIPart;
  const wrap = (part: DynamicToolUIPart) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
        <SkillCard part={part} agent={AGENT} sessionId="s1" addToolApprovalResponse={vi.fn()} />
      </UserContext.Provider>
    </NextIntlClientProvider>
  );

  test("name and description are filled once the input is complete", () => {
    const view = render(wrap(streaming));
    view.rerender(wrap(partial));
    view.rerender(wrap(ready));
    expect(screen.getByDisplayValue("Lead qualify")).toBeTruthy();
    expect(screen.getByDisplayValue("Grade a lead")).toBeTruthy();
  });

  test("a field the user has edited is not overwritten by a later render", async () => {
    const { fireEvent } = await import("@testing-library/react");
    const view = render(wrap(ready));
    fireEvent.change(screen.getByDisplayValue("Lead qualify"), { target: { value: "My own name" } });
    view.rerender(wrap({ ...ready } as DynamicToolUIPart));
    expect(screen.getByDisplayValue("My own name")).toBeTruthy();
    expect(screen.getByDisplayValue("Grade a lead")).toBeTruthy();
  });
});
