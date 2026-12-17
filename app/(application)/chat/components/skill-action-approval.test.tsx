// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  review: null as unknown,
  state: "ready" as "ready" | "loading" | "error",
  calls: [] as Array<{ op: string; variables: unknown }>,
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((query: unknown, options?: { skip?: boolean; variables?: unknown }) => {
      const op = (query as { definitions?: Array<{ name?: { value?: string } }> })?.definitions?.[0]?.name?.value ?? "";
      if (options?.skip) return { data: undefined, loading: false };
      mocks.calls.push({ op, variables: options?.variables });
      if (op !== "SkillRequestReviewByName") return { data: undefined, loading: false };
      if (mocks.state === "loading") return { data: undefined, loading: true };
      if (mocks.state === "error") return { data: undefined, loading: false, error: new Error("x") };
      return { data: { skillRequestReview: mocks.review }, loading: false };
    }),
  };
});

import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { ToolCallApproval } from "./tool-call-approval";

const ID = "11111111-1111-4111-8111-111111111111";
const AGENT = { id: "a1", name: "Support", skills: [{ id: ID, name: "crm" }] } as never;

const action = (over: Record<string, unknown> = {}) => ({
  action: "update_deal",
  description: "Update a deal",
  path: "/deals",
  fingerprint: "fp",
  method: "POST",
  host: "api.example.com",
  changesData: true,
  hostApproved: true,
  definitionApproved: true,
  keys: [],
  ready: true,
  ...over,
});

const part = (input: Record<string, unknown> = {}) =>
  ({
    type: "tool-run_skill_action",
    toolCallId: "c1",
    state: "approval-requested",
    input: { skill: "crm", action: "update_deal", inputs: { deal_id: "42", note: "x".repeat(300) }, ...input },
    approval: { id: "ap1" },
  }) as never;

const renderCard = (p: unknown, agent: unknown = AGENT, locale: "en" | "de" = "en", add = vi.fn(), forChat = vi.fn()) =>
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "de" ? de : en}>
      <ToolCallApproval part={p as never} addToolApprovalResponse={add} onApproveForChat={forChat} />
    </NextIntlClientProvider>,
  );

beforeEach(() => {
  mocks.review = { actions: [action()], approver: { hosts: true, keys: true }, waiting: { hosts: [], keys: [] } };
  mocks.state = "ready";
  mocks.calls = [];
});
afterEach(cleanup);

describe("run_skill_action approval card", () => {
  test("says it changes data, where, and which values are sent", () => {
    renderCard(part());
    expect(screen.getByText("Change data in another system?")).toBeTruthy();
    expect(screen.getByText("Update a deal")).toBeTruthy();
    expect(screen.getByText("Changes data at api.example.com")).toBeTruthy();
    expect(screen.getByText("POST api.example.com/deals")).toBeTruthy();
    expect(screen.getByText("crm")).toBeTruthy();
    expect(screen.getByText("deal_id")).toBeTruthy();
    expect(screen.getByText("42")).toBeTruthy();
    // Long values are shown whole.
    expect(screen.getByText("x".repeat(300))).toBeTruthy();
    expect(mocks.calls).toContainEqual({ op: "SkillRequestReviewByName", variables: { skillName: "crm" } });
  });

  test("offers Allow once and Deny only, never “Allow for this chat”", () => {
    const add = vi.fn();
    const forChat = vi.fn();
    renderCard(part(), AGENT, "en", add, forChat);
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Allow once" }));
    expect(add).toHaveBeenCalledWith({ id: "ap1", approved: true });
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(add).toHaveBeenCalledWith({ id: "ap1", approved: false });
    expect(forChat).not.toHaveBeenCalled();
  });

  test("asks the backend by the skill's name, whatever the agent carries", () => {
    renderCard(part({ skill: "other" }), { id: "a1", skills: [] });
    expect(mocks.calls).toContainEqual({ op: "SkillRequestReviewByName", variables: { skillName: "other" } });
  });

  test("a POST declared read-only carries the marker; one that changes data does not", () => {
    mocks.review = { actions: [action({ declaredReadOnly: true, changesData: false })], approver: { hosts: true, keys: true }, waiting: { hosts: [], keys: [] } };
    renderCard(part());
    expect(screen.getByText("Declared read-only: check that it changes nothing")).toBeTruthy();
    cleanup();
    mocks.review = { actions: [action({ declaredReadOnly: false })], approver: { hosts: true, keys: true }, waiting: { hosts: [], keys: [] } };
    renderCard(part());
    expect(screen.queryByText("Declared read-only: check that it changes nothing")).toBeNull();
  });

  test("an older server without the field: a POST that does not change data is marked", () => {
    mocks.review = { actions: [action({ changesData: false })], approver: { hosts: true, keys: true }, waiting: { hosts: [], keys: [] } };
    renderCard(part());
    expect(screen.getByText("Declared read-only: check that it changes nothing")).toBeTruthy();
  });

  test("a failed lookup says so", () => {
    mocks.state = "error";
    renderCard(part());
    expect(screen.getByText("The address could not be looked up. Check the values below.")).toBeTruthy();
  });

  test("an action the review does not list says so", () => {
    renderCard(part({ action: "unknown" }));
    expect(screen.getByText("The address could not be looked up. Check the values below.")).toBeTruthy();
  });

  test("hidden characters in the action and the values are made visible", () => {
    mocks.review = { actions: [action({ action: "up‮date" })], approver: { hosts: true, keys: true }, waiting: { hosts: [], keys: [] } };
    renderCard(part({ action: "up‮date", inputs: { "na​me": "a‮b" } }));
    expect(screen.getByText("a‹U+202E›b")).toBeTruthy();
    expect(screen.getByText("na‹U+200B›me")).toBeTruthy();
  });

  test("speaks German", () => {
    renderCard(part(), AGENT, "de");
    expect(screen.getByText("Daten in einem anderen System ändern?")).toBeTruthy();
    expect(screen.getByText("Ändert Daten bei api.example.com")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Für diesen Chat erlauben" })).toBeNull();
  });

  test("other tools keep the generic card, with Allow for this chat", () => {
    renderCard({ type: "tool-bash", toolCallId: "c2", state: "approval-requested", input: { command: "ls" }, approval: { id: "ap2" } });
    expect(screen.getByRole("button", { name: "Allow for this chat" })).toBeTruthy();
  });
});
