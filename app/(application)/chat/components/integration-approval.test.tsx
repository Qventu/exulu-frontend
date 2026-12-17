// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

vi.mock("next/navigation", () => ({
  useRouter: () => ({ push: vi.fn(), replace: vi.fn(), refresh: vi.fn() }),
  usePathname: () => "/",
}));

const mocks = vi.hoisted(() => ({
  review: null as unknown,
  reviewState: "ready" as "ready" | "loading" | "error",
  refetchReview: vi.fn(),
  calls: [] as Array<{ op: string; variables: unknown }>,
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useQuery: vi.fn((query: unknown, options?: { skip?: boolean; variables?: unknown }) => {
      const op = (query as { definitions?: Array<{ name?: { value?: string } }> })?.definitions?.[0]?.name?.value ?? "";
      if (options?.skip) return { data: undefined, loading: false };
      if (op === "SkillRequestReview") {
        mocks.calls.push({ op, variables: options?.variables });
        if (mocks.reviewState === "loading") return { data: undefined, loading: true, refetch: mocks.refetchReview };
        if (mocks.reviewState === "error") return { data: undefined, loading: false, error: new Error("x"), refetch: mocks.refetchReview };
        return { data: { skillRequestReview: mocks.review }, loading: false, refetch: mocks.refetchReview };
      }
      return { data: undefined, loading: false };
    }),
  };
});

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext, type ConfigContextType } from "@/components/shell/config-context";
import { SidekickProvider } from "@/components/sidekick/sidekick-provider";
import { resetChangeTracking } from "@/lib/sidekick/change-tracking";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { SidekickOpCard } from "./sidekick-op-card";

const CONFIG = { backend: "http://backend", sidekick: { enabled: true, recommendedModel: null, agentId: "sk" } } as unknown as ConfigContextType;
const ADMIN = { id: 1, super_admin: true, role: { name: "admin", agents: "write" } };
const ID = "11111111-1111-4111-8111-111111111111";

function Tree({ children }: { children: React.ReactNode }) {
  return (
    <NextIntlClientProvider locale="en" messages={en}>
      <UserContext.Provider value={{ user: ADMIN }}>
        <ConfigContext.Provider value={CONFIG}>
          <SidekickProvider user={ADMIN}>{children}</SidekickProvider>
        </ConfigContext.Provider>
      </UserContext.Provider>
    </NextIntlClientProvider>
  );
}

const state = (over: Record<string, unknown> = {}) => ({
  action: "update_deal",
  description: "Update a deal",
  path: "/deals",
  fingerprint: "fp-update",
  method: "POST",
  host: "api.example.com",
  changesData: true,
  hostApproved: false,
  definitionApproved: false,
  keys: [{ name: "CRM_KEY", granted: false, stored: true }],
  ready: false,
  ...over,
});
const review = (actions: unknown[], approver = { hosts: true, keys: true }) => ({ actions, approver, waiting: { hosts: [], keys: [] } });

const decide = (input: Record<string, unknown>, extra: Record<string, unknown> = {}) =>
  ({
    type: "tool-sidekick_integration_decide",
    toolCallId: "c1",
    state: "approval-requested",
    input: { skill: ID, decision: "allow", fingerprints: { update_deal: "fp-update" }, ...input },
    approval: { id: "ap-1" },
    ...extra,
  }) as unknown as DynamicToolUIPart;

const renderCard = (p: DynamicToolUIPart, respond = vi.fn()) =>
  render(
    <Tree>
      <SidekickOpCard part={p} addToolApprovalResponse={respond} />
    </Tree>,
  );

beforeEach(() => {
  resetChangeTracking();
  mocks.review = review([state()]);
  mocks.reviewState = "ready";
  mocks.calls = [];
  mocks.refetchReview.mockClear();
});
afterEach(cleanup);

describe("approve an integration: the card", () => {
  test("shows what is approved, with Allow and Deny and no “allow for this chat”", () => {
    const respond = vi.fn();
    renderCard(decide({}), respond);
    expect(screen.getByText("Approve an integration")).toBeTruthy();
    expect(screen.getByText("Update a deal")).toBeTruthy();
    expect(screen.getByText("POST api.example.com/deals")).toBeTruthy();
    expect(screen.getByText("Changes data at api.example.com")).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Allow for this chat" })).toBeNull();
    const allow = screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement;
    expect(allow.disabled).toBe(false);
    fireEvent.click(allow);
    expect(respond).toHaveBeenCalledWith({
      id: "ap-1",
      approved: true,
      reason: JSON.stringify({ v: 1, kind: "integration_review", reviewed: { update_deal: "fp-update" } }),
    });
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenLastCalledWith({ id: "ap-1", approved: false });
  });

  test("the reason on Allow carries exactly the displayed fingerprints", () => {
    mocks.review = review([state(), state({ action: "other", fingerprint: "fp-other" })]);
    const respond = vi.fn();
    renderCard(decide({ fingerprints: { update_deal: "fp-update", other: "fp-other" } }), respond);
    fireEvent.click(screen.getByRole("button", { name: "Allow" }));
    const reason = JSON.parse(respond.mock.calls[0][0].reason);
    expect(reason).toEqual({ v: 1, kind: "integration_review", reviewed: { update_deal: "fp-update", other: "fp-other" } });
  });

  test("queries the review by the skill's id", () => {
    renderCard(decide({}));
    expect(mocks.calls).toContainEqual({ op: "SkillRequestReview", variables: { skillId: ID } });
    expect(mocks.calls.some((c) => c.op === "ChatSkillByName")).toBe(false);
  });

  test("a skill named by name is asked for by exact name in one round trip", () => {
    renderCard(decide({ skill: "crm" }));
    expect(mocks.calls).toEqual([{ op: "SkillRequestReview", variables: { skillName: "crm" } }]);
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("a name the backend does not know has no review: Allow stays off, Deny works", () => {
    mocks.review = null;
    renderCard(decide({ skill: "ghost" }));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Deny" }) as HTMLButtonElement).disabled).toBe(false);
    expect(screen.getByText("This skill has no request actions to approve.")).toBeTruthy();
  });

  test("an answer that is not a review is a failed lookup, not a crash", () => {
    mocks.review = { actions: "junk" };
    renderCard(decide({}));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
  });

  test("Allow is off while the review loads", () => {
    mocks.reviewState = "loading";
    renderCard(decide({}));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Deny" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("Allow is off when the review failed, and Try again asks again", () => {
    mocks.reviewState = "error";
    renderCard(decide({}));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(mocks.refetchReview).toHaveBeenCalled();
  });

  test("Allow is off when what is shown differs from what the call approves", () => {
    renderCard(decide({ fingerprints: { update_deal: "fp-OLD" } }));
    expect(screen.getByText("This skill changed after it was listed. Ask the Sidekick to list what is waiting again.")).toBeTruthy();
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("an action shown but not named in the call, or named but not shown, is a mismatch", () => {
    mocks.review = review([state(), state({ action: "other", fingerprint: "fp-other" })]);
    renderCard(decide({}));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
    cleanup();
    mocks.review = review([state()]);
    renderCard(decide({ fingerprints: { update_deal: "fp-update", gone: "fp-gone" } }));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("no fingerprints at all approves nothing: Allow stays off", () => {
    mocks.review = review([]);
    renderCard(decide({ fingerprints: {} }));
    expect((screen.getByRole("button", { name: "Allow" }) as HTMLButtonElement).disabled).toBe(true);
  });

  test("a super admin's approval says addresses and keys", () => {
    renderCard(decide({}));
    expect(screen.getByText("When you allow this, new addresses are approved and the keys are granted.")).toBeTruthy();
  });

  test("a person who may only manage keys is told new addresses still need a super admin", () => {
    mocks.review = review([state()], { hosts: false, keys: true });
    renderCard(decide({}));
    expect(screen.getByText("When you allow this, the keys are granted. New addresses still need a super admin.")).toBeTruthy();
  });

  test("hidden characters in the skill name are made visible", () => {
    renderCard(decide({ skill: "crm‮evil" }));
    expect(screen.getByText(/crm‹U\+202E›evil/)).toBeTruthy();
  });

  test("a deny decision is a plain card: no review is asked, Confirm approves the call without a reason, Deny denies it", () => {
    mocks.review = review([state(), state({ action: "other", fingerprint: "fp-other" })]);
    const respond = vi.fn();
    renderCard(decide({ decision: "deny", fingerprints: { update_deal: "fp-OLD" } }), respond);
    expect(screen.getByText("The Sidekick proposes to leave this unapproved.")).toBeTruthy();
    expect(screen.getByText("This turns the requests down. Nothing is approved.")).toBeTruthy();
    expect(screen.queryByRole("alert")).toBeNull();
    expect(screen.queryByRole("button", { name: "Allow" })).toBeNull();
    expect(mocks.calls).toEqual([]);
    fireEvent.click(screen.getByRole("button", { name: "Confirm" }));
    expect(respond).toHaveBeenCalledWith({ id: "ap-1", approved: true });
    expect(respond.mock.calls[0][0]).not.toHaveProperty("reason");
    fireEvent.click(screen.getByRole("button", { name: "Deny" }));
    expect(respond).toHaveBeenLastCalledWith({ id: "ap-1", approved: false });
  });

  test("the deny card speaks German", () => {
    render(
      <NextIntlClientProvider locale="de" messages={de}>
        <UserContext.Provider value={{ user: ADMIN }}>
          <ConfigContext.Provider value={CONFIG}>
            <SidekickProvider user={ADMIN}>
              <SidekickOpCard part={decide({ decision: "deny" })} addToolApprovalResponse={vi.fn()} />
            </SidekickProvider>
          </ConfigContext.Provider>
        </UserContext.Provider>
      </NextIntlClientProvider>,
    );
    expect(screen.getByText("Der Sidekick schlägt vor, dies nicht freizugeben.")).toBeTruthy();
    expect(screen.getByRole("button", { name: "Bestätigen" })).toBeTruthy();
  });
});

describe("approve an integration: the result", () => {
  const done = (output: unknown) =>
    ({ type: "tool-sidekick_integration_decide", toolCallId: "c1", state: "output-available", input: {}, output }) as unknown as DynamicToolUIPart;

  test("shows what changed, what still waits, and opens the skill", () => {
    renderCard(
      done({
        type: "sidekick_changed",
        action: "updated",
        resource: { type: "skill", id: ID, label: "crm" },
        changed: ["hosts", "keys"],
        requests: review([state({ hostApproved: true, definitionApproved: true, keys: [{ name: "CRM_KEY", granted: true, stored: false }] })]),
        result: 'The actions of "crm" were reviewed.',
      }),
    );
    expect(screen.getByText("Reviewed: crm")).toBeTruthy();
    expect(screen.getByText("New addresses approved")).toBeTruthy();
    expect(screen.getByText("Keys granted")).toBeTruthy();
    expect(screen.getByText("update_deal: the key CRM_KEY has not been stored yet.")).toBeTruthy();
    const link = screen.getByRole("link", { name: "Open skill" });
    expect(link.getAttribute("href")).toBe(`/skills/${ID}`);
  });

  test("an approval that changed nothing is neutral and keeps the backend's words", () => {
    renderCard(done({ type: "sidekick_unchanged", result: "There was nothing you could approve here." }));
    expect(screen.getByText("Nothing was approved.")).toBeTruthy();
    expect(screen.getByText("There was nothing you could approve here.")).toBeTruthy();
  });

  test("the backend's words are shown with hidden characters made visible", () => {
    renderCard(done({ type: "sidekick_unchanged", result: "Nothing\u{E0041} was\u00AD approved." }));
    expect(screen.getByText("Nothing‹U+E0041› was‹U+00AD› approved.")).toBeTruthy();
    cleanup();
    renderCard(
      done({ type: "sidekick_changed", action: "updated", resource: { type: "skill", id: ID, label: "crm" }, changed: ["hosts"], result: "Reviewed\u{E0041}\u00AD." }),
    );
    expect(screen.getByText("Reviewed‹U+E0041›‹U+00AD›.")).toBeTruthy();
  });

  test("a skill that changed meanwhile approves nothing", () => {
    renderCard(done({ type: "sidekick_changed_meanwhile", result: "The skill changed. Nothing was approved." }));
    expect(screen.getByText("The skill changed after it was listed. Nothing was approved.")).toBeTruthy();
    expect(screen.getByText("The skill changed. Nothing was approved.")).toBeTruthy();
  });

  test("no access and errors render as for the other Sidekick cards", () => {
    renderCard(done({ type: "sidekick_no_access", result: "You cannot approve." }));
    expect(screen.getByText("Not done: you don't have access to this.")).toBeTruthy();
    cleanup();
    renderCard(done({ type: "sidekick_error", result: "Boom." }));
    expect(screen.getByText("This could not be done.")).toBeTruthy();
  });
});
