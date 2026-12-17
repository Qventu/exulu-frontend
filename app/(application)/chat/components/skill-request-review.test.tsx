// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  review: null as unknown,
  reviewError: false,
  queryVars: [] as unknown[],
  files: vi.fn(),
  file: vi.fn(),
  respond: vi.fn(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn((_q: unknown, options?: { skip?: boolean; variables?: unknown }) => {
      if (options?.skip) return { data: undefined, loading: false };
      mocks.queryVars.push(options?.variables);
      if (mocks.reviewError) return { data: undefined, loading: false, error: new Error("no") };
      return { data: { skillRequestReview: mocks.review }, loading: false };
    }),
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});
vi.mock("@/lib/api/skills", () => ({ skillsApi: { files: mocks.files, file: mocks.file } }));

import { UserContext } from "@/app/(application)/authenticated";
import en from "@/messages/en.json";

import { SkillCard } from "./skill-card";

afterEach(() => {
  cleanup();
  mocks.review = null;
  mocks.reviewError = false;
  mocks.queryVars = [];
});
beforeEach(() => {
  mocks.respond.mockClear();
  mocks.files.mockReset();
  mocks.file.mockReset();
});

const state = (over: Record<string, unknown> = {}) => ({
  action: "find_contact",
  method: "GET",
  host: "api.example.com",
  changesData: false,
  hostApproved: true,
  definitionApproved: true,
  keys: [{ name: "CRM_KEY", granted: true, stored: true }],
  ready: true,
  ...over,
});
const review = (actions: unknown[], approver = { hosts: true, keys: true }, waiting = { hosts: [], keys: [] }) => ({ actions, approver, waiting });

const YAML = "actions:\n  find_contact:\n    request:\n      method: GET\n";
const part = (input: Record<string, unknown>, kind = "create", extra: Record<string, unknown> = {}) =>
  ({ type: `tool-skill_${kind}`, toolCallId: "c1", state: "approval-requested", input, approval: { id: "ap" }, ...extra }) as unknown as DynamicToolUIPart;
const createInput = { name: "Crm", description: "d", files: [{ path: "SKILL.md", content: "# Crm\nline two" }, { path: "actions.yaml", content: YAML }] };

const wrap = (p: DynamicToolUIPart, agent: unknown = { id: "a1", name: "Support", rights_mode: "private", skills: [{ id: "11111111-1111-4111-8111-111111111111", name: "crm" }] }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <SkillCard part={p} agent={agent as never} sessionId="s1" addToolApprovalResponse={mocks.respond} />
    </UserContext.Provider>
  </NextIntlClientProvider>
);

describe("SkillCard review: what it connects to", () => {
  test("a GET reads from its host and a POST changes data at it", () => {
    mocks.review = review([state(), state({ action: "add_note", method: "POST", changesData: true })]);
    render(wrap(part(createInput)));
    expect(screen.getByText("find_contact — reads from api.example.com")).toBeTruthy();
    expect(screen.getByText("add_note — changes data at api.example.com")).toBeTruthy();
  });

  test("a POST declared read-only carries the check marker", () => {
    mocks.review = review([state({ action: "search", method: "POST", changesData: false })]);
    render(wrap(part(createInput)));
    expect(screen.getByText("Declared read-only: check that it changes nothing")).toBeTruthy();
    expect(screen.getByText("search — reads from api.example.com")).toBeTruthy();
  });

  test("a GET has no read-only marker", () => {
    mocks.review = review([state()]);
    render(wrap(part(createInput)));
    expect(screen.queryByText("Declared read-only: check that it changes nothing")).toBeNull();
  });

  test("the host is shown exactly as returned, punycode included", () => {
    mocks.review = review([state({ host: "xn--bcher-kva.example" })]);
    render(wrap(part(createInput)));
    expect(screen.getAllByText(/xn--bcher-kva\.example/).length).toBeGreaterThan(0);
  });

  test("an approved host and a new host are labelled", () => {
    mocks.review = review([state(), state({ action: "b", host: "new.example.org", hostApproved: false, ready: false })]);
    render(wrap(part(createInput)));
    const hosts = screen.getByRole("list", { name: "Addresses" });
    expect(within(hosts).getByText("api.example.com").parentElement?.textContent).toContain("approved");
    expect(within(hosts).getByText("new.example.org").parentElement?.textContent).toContain("new: needs a super admin");
  });

  test("a key is ready, will be granted, needs a manager, or is not stored; ungranted and unstored shows both", () => {
    mocks.review = review(
      [
        state({
          keys: [
            { name: "READY_KEY", granted: true, stored: true },
            { name: "GRANT_KEY", granted: false, stored: true },
            { name: "BOTH_KEY", granted: false, stored: false },
          ],
        }),
      ],
      { hosts: true, keys: true },
    );
    render(wrap(part(createInput)));
    const keys = screen.getByRole("list", { name: "Keys" });
    const row = (n: string) => within(keys).getByText(n).parentElement?.textContent ?? "";
    expect(row("READY_KEY")).toContain("ready");
    expect(row("GRANT_KEY")).toContain("will be granted when you allow this");
    expect(row("BOTH_KEY")).toContain("will be granted when you allow this");
    expect(row("BOTH_KEY")).toContain("not stored yet");
  });

  test("without key rights an ungranted key needs a person who may manage keys", () => {
    mocks.review = review([state({ keys: [{ name: "K", granted: false, stored: true }] })], { hosts: false, keys: false });
    render(wrap(part(createInput)));
    expect(within(screen.getByRole("list", { name: "Keys" })).getByText("K").parentElement?.textContent).toContain("needs a person who may manage keys");
  });

  test("a skill without request actions has no connects-to block", () => {
    mocks.review = null;
    render(wrap(part({ name: "Plain", description: "d", files: [{ path: "SKILL.md", content: "hi" }] })));
    expect(screen.queryByText("What it connects to")).toBeNull();
    expect(screen.queryByText(/When you allow this/)).toBeNull();
    expect(screen.getByText("SKILL.md")).toBeTruthy();
  });

  test("asks the backend about the unsaved actions.yaml", () => {
    mocks.review = review([state()]);
    render(wrap(part(createInput)));
    expect(mocks.queryVars).toContainEqual({ actionsYaml: YAML });
  });

  test("says so when the review could not be loaded", () => {
    mocks.reviewError = true;
    render(wrap(part(createInput)));
    expect(screen.getByText(/could not be checked/i)).toBeTruthy();
  });
});

describe("SkillCard review: what this person's approval does", () => {
  const line = (a: { hosts: boolean; keys: boolean }) => {
    mocks.review = review([state()], a);
    render(wrap(part(createInput)));
  };
  test("super admin", () => {
    line({ hosts: true, keys: true });
    expect(screen.getByText("When you allow this, the skill is saved, new addresses are approved and the keys it names are granted to it.")).toBeTruthy();
  });
  test("may manage keys only", () => {
    line({ hosts: false, keys: true });
    expect(screen.getByText("When you allow this, the skill is saved and the keys it names are granted to it. New addresses still need a super admin.")).toBeTruthy();
  });
  test("neither", () => {
    line({ hosts: false, keys: false });
    expect(screen.getByText("When you allow this, the skill is saved. New addresses need a super admin, and the keys need a person who may manage keys.")).toBeTruthy();
  });
});

describe("SkillCard review: files", () => {
  test("a file's full text is collapsed with a line count and opens in a monospace block", () => {
    mocks.review = null;
    render(wrap(part(createInput)));
    expect(screen.queryByText("line two", { exact: false })).toBeNull();
    const toggle = screen.getByRole("button", { name: /SKILL\.md/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("2 lines");
    fireEvent.click(toggle);
    const block = screen.getByText(/line two/, { selector: "pre, pre *" });
    expect(block.closest("pre")?.className).toContain("font-mono");
  });

  test("an update marks added and removed lines and lists unchanged files without content", async () => {
    mocks.review = null;
    const id = "11111111-1111-4111-8111-111111111111";
    mocks.files.mockResolvedValue({
      version: 1,
      tree: { type: "folder", children: [{ type: "file", path: "/SKILL.md", key: "k1" }, { type: "file", path: "/notes.md", key: "k2" }] },
    });
    mocks.file.mockImplementation(async (_s: string, key: string) => ({ url: "u", key, content: key === "k1" ? "keep\nold line" : "same text" }));
    const input = { skill: id, files: [{ path: "SKILL.md", content: "keep\nnew line" }, { path: "notes.md", content: "same text" }] };
    render(wrap(part(input, "update")));
    await waitFor(() => expect(screen.getByText("Unchanged")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /notes\.md/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /SKILL\.md/ }));
    const removed = screen.getByText("old line");
    const added = screen.getByText("new line");
    expect(removed.closest("[data-diff]")?.getAttribute("data-diff")).toBe("remove");
    expect(added.closest("[data-diff]")?.getAttribute("data-diff")).toBe("add");
    expect(removed.closest("[data-diff]")?.textContent).toContain("−");
    expect(added.closest("[data-diff]")?.textContent).toContain("+");
    expect(screen.getByText("keep").closest("[data-diff]")?.getAttribute("data-diff")).toBe("same");
  });

  test("an update of a skill that cannot be resolved still shows the full text", () => {
    mocks.review = null;
    render(wrap(part({ skill: "unknown name", files: [{ path: "SKILL.md", content: "body here" }] }, "update")));
    fireEvent.click(screen.getByRole("button", { name: /SKILL\.md/ }));
    expect(screen.getByText("body here")).toBeTruthy();
    expect(mocks.files).not.toHaveBeenCalled();
  });
});

describe("SkillCard review: after the save", () => {
  const done = (requests: unknown) =>
    ({ type: "tool-skill_create", toolCallId: "c9", state: "output-available", input: createInput, output: { type: "skill_created", skillId: "s9", name: "Crm", version: 1, rights_mode: "private", ...(requests ? { requests } : {}) } }) as unknown as DynamicToolUIPart;

  test("says what is ready and what waits for whom", () => {
    render(
      wrap(
        done({
          actions: [state(), state({ action: "b", ready: false })],
          approver: { hosts: false, keys: false },
          waiting: { hosts: ["new.example.org"], keys: ["CRM_KEY"] },
        }),
      ),
    );
    expect(screen.getByText("1 action is ready to use.")).toBeTruthy();
    expect(screen.getByText("The address new.example.org still needs a super admin's approval.")).toBeTruthy();
    expect(screen.getByText("The key CRM_KEY still needs to be granted by a person who may manage keys.")).toBeTruthy();
  });

  test("a skill without requests shows no waiting lines", () => {
    render(wrap(done(null)));
    expect(screen.queryByText(/ready to use/)).toBeNull();
    expect(screen.getByText(/Skill “Crm” created/)).toBeTruthy();
  });
});
