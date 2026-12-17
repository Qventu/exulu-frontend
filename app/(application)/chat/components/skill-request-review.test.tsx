// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import type { DynamicToolUIPart } from "ai";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, describe, expect, test, vi } from "vitest";

const mocks = vi.hoisted(() => ({
  review: null as unknown,
  loading: false,
  error: null as unknown,
  refetch: vi.fn(),
  queryVars: [] as unknown[],
  idCalls: [] as unknown[],
  skills: [] as Array<{ id: string; name: string }>,
  diffs: vi.fn(),
  files: vi.fn(),
  file: vi.fn(),
  respond: vi.fn(),
}));

vi.mock("@apollo/client", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@apollo/client")>();
  return {
    ...actual,
    useMutation: vi.fn(() => [vi.fn(), { loading: false }]),
    useQuery: vi.fn((q: unknown, options?: { skip?: boolean; variables?: unknown }) => {
      if (options?.skip) return { data: undefined, loading: false, refetch: mocks.refetch };
      const op = (q as { definitions?: Array<{ name?: { value?: string } }> })?.definitions?.[0]?.name?.value ?? "";
      if (op === "ChatSkillByName") {
        mocks.idCalls.push(options?.variables);
        return { data: { skillsPagination: { items: mocks.skills } }, loading: false, refetch: mocks.refetch };
      }
      mocks.queryVars.push(options?.variables);
      if (mocks.loading) return { data: undefined, loading: true, refetch: mocks.refetch };
      if (mocks.error) return { data: undefined, loading: false, error: mocks.error, refetch: mocks.refetch };
      return { data: { skillRequestReview: mocks.review }, loading: false, refetch: mocks.refetch };
    }),
    useApolloClient: vi.fn(() => ({ query: vi.fn() })),
  };
});
vi.mock("./skill-card-data", async (importOriginal) => {
  const actual = await importOriginal<typeof import("./skill-card-data")>();
  return { ...actual, lineDiff: (a: string, b: string) => (mocks.diffs(), actual.lineDiff(a, b)) };
});
vi.mock("@/lib/api/skills", () => ({ skillsApi: { files: mocks.files, file: mocks.file } }));

import { UserContext } from "@/app/(application)/authenticated";
import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { SkillCard } from "./skill-card";

afterEach(() => {
  cleanup();
  mocks.review = null;
  mocks.loading = false;
  mocks.error = null;
  mocks.queryVars = [];
  mocks.idCalls = [];
  mocks.skills = [];
});
beforeEach(() => {
  mocks.respond.mockClear();
  mocks.diffs.mockClear();
  mocks.refetch.mockClear();
  mocks.files.mockReset();
  mocks.file.mockReset();
});

const state = (over: Record<string, unknown> = {}) => ({
  action: "find_contact",
  description: "Find a contact",
  path: "/contacts",
  fingerprint: "fp-find",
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
const ID = "11111111-1111-4111-8111-111111111111";

const wrap = (p: DynamicToolUIPart, agent: unknown = { id: "a1", name: "Support", rights_mode: "private", skills: [{ id: ID, name: "crm" }] }) => (
  <NextIntlClientProvider locale="en" messages={en}>
    <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
      <SkillCard part={p} agent={agent as never} sessionId="s1" addToolApprovalResponse={mocks.respond} />
    </UserContext.Provider>
  </NextIntlClientProvider>
);
/** The button's own click handler, called directly: what a stale click or a keyboard submit would reach, which React's disabled check would not stop. */
const forceClick = (button: HTMLButtonElement) => {
  const key = Object.keys(button).find((k) => k.startsWith("__reactProps"));
  (button as unknown as Record<string, { onClick: () => void }>)[key!].onClick();
};
const approve = () => screen.getByRole("button", { name: /Create skill|Publish version/ }) as HTMLButtonElement;
const updateTree = (paths: string[]) => ({ version: 1, tree: { type: "folder", children: paths.map((p, i) => ({ type: "file", path: `/${p}`, key: `k${i}` })) } });

describe("review: one block per action", () => {
  test("shows the description, METHOD host/path, what it does and its own keys and address", () => {
    mocks.review = review([
      state(),
      state({ action: "add_note", description: "Add a note", method: "POST", path: "/notes", changesData: true, hostApproved: false, fingerprint: "fp-note", keys: [{ name: "NOTE_KEY", granted: false, stored: true }] }),
    ]);
    render(wrap(part(createInput)));
    const find = screen.getByRole("listitem", { name: "find_contact" });
    expect(within(find).getByText("Find a contact")).toBeTruthy();
    expect(within(find).getByText("GET api.example.com/contacts").tagName).toBe("CODE");
    expect(within(find).getByText("Reads from api.example.com")).toBeTruthy();
    expect(within(find).getByText("CRM_KEY").parentElement?.textContent).toContain("ready");
    expect(within(find).queryByText("NOTE_KEY")).toBeNull();
    const note = screen.getByRole("listitem", { name: "add_note" });
    expect(within(note).getByText("POST api.example.com/notes")).toBeTruthy();
    expect(within(note).getByText("Changes data at api.example.com")).toBeTruthy();
    expect(within(note).getByText("new: needs a super admin")).toBeTruthy();
    expect(within(note).getByText("NOTE_KEY").parentElement?.textContent).toContain("will be granted when you allow this");
  });

  test("the fingerprint is in a title, not in the text, and falls back to the action name without a description", () => {
    mocks.review = review([state({ description: undefined, path: undefined, fingerprint: "fp-secret" })]);
    render(wrap(part(createInput)));
    const item = screen.getByRole("listitem", { name: "find_contact" });
    expect(item.textContent).not.toContain("fp-secret");
    expect(item.querySelector('[title="fp-secret"]')).toBeTruthy();
    expect(within(item).getByText("find_contact")).toBeTruthy();
    expect(within(item).getByText("GET api.example.com")).toBeTruthy();
  });

  test("a POST declared read-only carries the check marker; a GET does not", () => {
    mocks.review = review([state({ action: "search", method: "POST", changesData: false }), state({ action: "plain" })]);
    render(wrap(part(createInput)));
    expect(within(screen.getByRole("listitem", { name: "search" })).getByText("Declared read-only: check that it changes nothing")).toBeTruthy();
    expect(within(screen.getByRole("listitem", { name: "plain" })).queryByText(/Declared read-only/)).toBeNull();
  });

  test("a key can be ungranted and not stored: both are shown; without key rights it needs a person who may manage keys", () => {
    mocks.review = review([state({ keys: [{ name: "BOTH", granted: false, stored: false }] })], { hosts: false, keys: false });
    render(wrap(part(createInput)));
    const text = screen.getByText("BOTH").parentElement?.textContent ?? "";
    expect(text).toContain("needs a person who may manage keys");
    expect(text).toContain("not stored yet");
  });

  test("the definition state is not a problem where the approval reviews the definitions", () => {
    mocks.review = review([state({ definitionApproved: false })]);
    render(wrap(part(createInput)));
    expect(screen.queryByText("Needs a review")).toBeNull();
  });

  test("asks the backend about the unsaved actions.yaml", () => {
    mocks.review = review([state()]);
    render(wrap(part(createInput)));
    expect(mocks.queryVars).toContainEqual({ actionsYaml: YAML });
  });
});

describe("review: a review that is not clean never looks clean", () => {
  test("while it loads, says so and disables approve; decline stays enabled", () => {
    mocks.loading = true;
    render(wrap(part(createInput)));
    expect(screen.getByText("Checking what this skill connects to…")).toBeTruthy();
    expect(approve().disabled).toBe(true);
    expect((screen.getByRole("button", { name: "Don't create" }) as HTMLButtonElement).disabled).toBe(false);
  });

  test("on a failed check, warns above the buttons, offers Try again and disables approve", () => {
    mocks.error = Object.assign(new Error("Network down"), { graphQLErrors: [] });
    render(wrap(part(createInput)));
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
    expect(approve().disabled).toBe(true);
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(mocks.refetch).toHaveBeenCalled();
  });

  test("an actions.yaml the server rejects says the skill will be refused and disables approve", () => {
    mocks.error = Object.assign(new Error("x"), { graphQLErrors: [{ message: "actions.yaml is not valid: line 3: unknown field" }] });
    render(wrap(part(createInput)));
    expect(screen.getByText("actions.yaml is not valid and the skill will be refused: line 3: unknown field")).toBeTruthy();
    expect(approve().disabled).toBe(true);
  });

  test("a null answer for a proposal with actions.yaml says no request actions were found and enables approve", () => {
    mocks.review = null;
    render(wrap(part(createInput)));
    expect(screen.getByText("No request actions were found in actions.yaml.")).toBeTruthy();
    expect(approve().disabled).toBe(false);
  });

  test("a clean review enables approve and shows the approval line", () => {
    mocks.review = review([state()]);
    render(wrap(part(createInput)));
    expect(approve().disabled).toBe(false);
    expect(screen.getByText("When you allow this, the skill is saved, new addresses are approved and the keys it names are granted to it.")).toBeTruthy();
  });

  test("a skill without actions.yaml has no review block and approve is enabled", () => {
    render(wrap(part({ name: "Plain", description: "d", files: [{ path: "SKILL.md", content: "hi" }] })));
    expect(screen.queryByText("What it connects to")).toBeNull();
    expect(screen.queryByText(/When you allow this/)).toBeNull();
    expect(approve().disabled).toBe(false);
  });

  test("the same path twice (written two ways) warns and disables approve", () => {
    mocks.review = review([state()]);
    render(wrap(part({ ...createInput, files: [...createInput.files, { path: "./actions.yaml", content: "x" }] })));
    expect(screen.getByText("The files list actions.yaml twice. The skill would be refused.")).toBeTruthy();
    expect(approve().disabled).toBe(true);
  });
});

describe("review: the three approver lines", () => {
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

describe("review: an update without a new actions.yaml", () => {
  const withoutYaml = { skill: ID, files: [{ path: "SKILL.md", content: "body" }] };

  test("shows the stored actions as already saved, with their review state, and a neutral line", async () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "body" });
    mocks.review = review([state({ definitionApproved: false })]);
    render(wrap(part(withoutYaml, "update")));
    expect(screen.getByText("Already saved (this approval does not change it)")).toBeTruthy();
    expect(within(screen.getByRole("listitem", { name: "find_contact" })).getByText("Needs a review")).toBeTruthy();
    expect(screen.getByText("When you allow this, the files below are saved. The skill's connections stay as they are.")).toBeTruthy();
    expect(screen.queryByText(/new addresses are approved/)).toBeNull();
    expect(mocks.queryVars).toContainEqual({ skillId: ID });
    await waitFor(() => expect(mocks.files).toHaveBeenCalled());
  });

  test("deleting actions.yaml says its connections and approvals are removed and shows no live actions", () => {
    mocks.review = review([state()]);
    render(wrap(part({ skill: ID, deletePaths: ["./actions.yaml"] }, "update")));
    expect(screen.getByText("This removes the skill's actions.yaml. Its connections and their approvals are removed.")).toBeTruthy();
    expect(screen.queryByRole("listitem", { name: "find_contact" })).toBeNull();
    expect(mocks.queryVars).toEqual([]);
  });

  test("an approving update with actions.yaml passes the skill id and the new text", () => {
    mocks.files.mockResolvedValue(updateTree([]));
    mocks.review = review([state()]);
    render(wrap(part({ skill: ID, files: [{ path: "actions.yaml", content: YAML }] }, "update")));
    expect(mocks.queryVars).toContainEqual({ skillId: ID, actionsYaml: YAML });
    expect(screen.queryByText("Already saved (this approval does not change it)")).toBeNull();
  });
});

describe("review: files", () => {
  test("a file's full text is collapsed with a line count and opens in a monospace block", () => {
    render(wrap(part(createInput)));
    expect(screen.queryByText("line two", { exact: false })).toBeNull();
    const toggle = screen.getByRole("button", { name: /SKILL\.md/ });
    expect(toggle.getAttribute("aria-expanded")).toBe("false");
    expect(toggle.textContent).toContain("2 lines");
    fireEvent.click(toggle);
    expect(screen.getByText(/line two/, { selector: "pre, pre *" }).closest("pre")?.className).toContain("font-mono");
  });

  test("an update marks added and removed lines and lists unchanged files without content", async () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md", "notes.md"]));
    mocks.file.mockImplementation(async (_s: string, key: string) => ({ url: "u", key, content: key === "k0" ? "keep\nold line" : "same text" }));
    render(wrap(part({ skill: ID, files: [{ path: "SKILL.md", content: "keep\nnew line" }, { path: "notes.md", content: "same text" }] }, "update")));
    await waitFor(() => expect(screen.getByText("Unchanged")).toBeTruthy());
    expect(screen.queryByRole("button", { name: /notes\.md/ })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: /SKILL\.md/ }));
    expect(screen.getByText("old line").closest("[data-diff]")?.getAttribute("data-diff")).toBe("remove");
    expect(screen.getByText("new line").closest("[data-diff]")?.getAttribute("data-diff")).toBe("add");
    expect(screen.getByText("old line").closest("[data-diff]")?.textContent).toContain("−");
    expect(screen.getByText("new line").closest("[data-diff]")?.textContent).toContain("+");
  });

  test("while the previous version loads, says so", () => {
    mocks.files.mockReturnValue(new Promise(() => undefined));
    render(wrap(part({ skill: ID, files: [{ path: "SKILL.md", content: "b" }] }, "update")));
    expect(screen.getByText("Loading the previous version…")).toBeTruthy();
    expect(screen.queryByText("New file")).toBeNull();
  });

  test("when the previous version cannot be loaded, says so once and never calls a file new", async () => {
    mocks.files.mockRejectedValue(new Error("403"));
    render(wrap(part({ skill: ID, files: [{ path: "SKILL.md", content: "b" }] }, "update")));
    await waitFor(() => expect(screen.getByText("No comparison available: the previous version could not be loaded. The files below are shown in full.")).toBeTruthy());
    expect(screen.queryByText("New file")).toBeNull();
  });

  test("when the skill cannot be resolved, says so and does not call the file API", () => {
    render(wrap(part({ skill: "unknown name", files: [{ path: "SKILL.md", content: "body here" }] }, "update")));
    expect(screen.getByText("No comparison available: the previous version could not be loaded. The files below are shown in full.")).toBeTruthy();
    expect(mocks.files).not.toHaveBeenCalled();
    expect(screen.queryByText("New file")).toBeNull();
  });

  test("a file the previous version does not contain is new, matched on the normalised path", async () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "b" });
    render(wrap(part({ skill: ID, files: [{ path: "./SKILL.md", content: "b" }, { path: "extra.md", content: "x" }] }, "update")));
    await waitFor(() => expect(screen.getByText("New file")).toBeTruthy());
    expect(screen.getAllByText("New file")).toHaveLength(1);
    expect(screen.getByText("Unchanged")).toBeTruthy();
  });
});

describe("review: hidden characters", () => {
  test("a bidi override in a host and a zero-width space in a key and a file are made visible", () => {
    mocks.review = review([state({ host: "api.evil‮.example", keys: [{ name: "K​EY", granted: true, stored: true }] })]);
    render(wrap(part({ ...createInput, files: [{ path: "SKILL.md", content: "a​b" }, ...createInput.files.slice(1)] })));
    expect(screen.getByText(/api\.evil‹U\+202E›\.example/, { selector: "code" })).toBeTruthy();
    expect(screen.getByText("K‹U+200B›EY")).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: /SKILL\.md/ }));
    expect(screen.getByText("a‹U+200B›b", { selector: "pre, pre *" })).toBeTruthy();
  });

  test("long paths wrap instead of being cut", () => {
    render(wrap(part(createInput)));
    const name = screen.getAllByText("SKILL.md").find((e) => e.tagName === "CODE");
    expect(name?.className).toContain("break-all");
    expect(name?.className).not.toContain("truncate");
  });
});

describe("review: after the save", () => {
  const done = (requests: unknown) =>
    ({ type: "tool-skill_create", toolCallId: "c9", state: "output-available", input: createInput, output: { type: "skill_created", skillId: "s9", name: "Crm", version: 1, rights_mode: "private", ...(requests ? { requests } : {}) } }) as unknown as DynamicToolUIPart;

  test("says how many are ready and what waits for whom, per action", () => {
    render(
      wrap(
        done({
          actions: [
            state(),
            state({ action: "b", ready: false, hostApproved: false, keys: [{ name: "CRM_KEY", granted: false, stored: false }] }),
            state({ action: "c", ready: false, definitionApproved: false, keys: [{ name: "CRM_KEY", granted: false, stored: true }] }),
          ],
          approver: { hosts: false, keys: false },
          waiting: { hosts: ["api.example.com"], keys: ["CRM_KEY"] },
        }),
      ),
    );
    expect(screen.getByText("1 action is ready to use.")).toBeTruthy();
    expect(screen.getByText("b: the address api.example.com still needs a super admin's approval.")).toBeTruthy();
    expect(screen.getByText("b: the key CRM_KEY still needs to be granted by a person who may manage keys.")).toBeTruthy();
    expect(screen.getByText("b: the key CRM_KEY has not been stored yet.")).toBeTruthy();
    expect(screen.getByText("c: the key CRM_KEY still needs to be granted by a person who may manage keys.")).toBeTruthy();
    expect(screen.getByText("c: needs a review.")).toBeTruthy();
  });

  test("a skill without requests shows no waiting lines", () => {
    render(wrap(done(null)));
    expect(screen.queryByText(/ready to use/)).toBeNull();
    expect(screen.getByText(/Skill “Crm” created/)).toBeTruthy();
  });
});

describe("review: the approval carries what the card displayed", () => {
  const reasonOf = () => JSON.parse(mocks.respond.mock.calls[0][0].reason);

  test("create with actions.yaml sends exactly the displayed fingerprints, action by action", () => {
    mocks.review = review([state(), state({ action: "add_note", fingerprint: "fp-note" })]);
    render(wrap(part(createInput)));
    fireEvent.click(approve());
    expect(mocks.respond).toHaveBeenCalledTimes(1);
    expect(mocks.respond.mock.calls[0][0]).toMatchObject({ id: "ap", approved: true });
    expect(reasonOf().reviewed).toEqual({ find_contact: "fp-find", add_note: "fp-note" });
  });

  test("an update with a new actions.yaml sends them too", () => {
    mocks.files.mockResolvedValue(updateTree([]));
    mocks.review = review([state()]);
    render(wrap(part({ skill: ID, files: [{ path: "actions.yaml", content: YAML }] }, "update")));
    fireEvent.click(approve());
    expect(reasonOf()).toMatchObject({ kind: "update", reviewed: { find_contact: "fp-find" } });
  });

  test("a file with no request actions (a null review) sends an empty set, not nothing", () => {
    mocks.review = null;
    render(wrap(part(createInput)));
    fireEvent.click(approve());
    expect(reasonOf().reviewed).toEqual({});
  });

  test("an action an older server sent without a fingerprint is not claimed as reviewed", () => {
    mocks.review = review([state({ fingerprint: undefined })]);
    render(wrap(part(createInput)));
    fireEvent.click(approve());
    expect(reasonOf().reviewed).toEqual({});
  });

  test("no actions.yaml in the proposal (create, stored update, removal): no reviewed key at all", () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "body" });
    mocks.review = review([state()]);
    render(wrap(part({ name: "Plain", description: "d", files: [{ path: "SKILL.md", content: "hi" }] })));
    fireEvent.click(approve());
    expect(reasonOf()).not.toHaveProperty("reviewed");
    cleanup();
    mocks.respond.mockClear();
    render(wrap(part({ skill: ID, files: [{ path: "SKILL.md", content: "body" }] }, "update")));
    fireEvent.click(approve());
    expect(reasonOf()).not.toHaveProperty("reviewed");
    cleanup();
    mocks.respond.mockClear();
    render(wrap(part({ skill: ID, deletePaths: ["actions.yaml"] }, "update")));
    fireEvent.click(approve());
    expect(reasonOf()).not.toHaveProperty("reviewed");
  });

  test("declining sends no decision at all", () => {
    mocks.review = review([state()]);
    render(wrap(part(createInput)));
    fireEvent.click(screen.getByRole("button", { name: "Don't create" }));
    expect(mocks.respond.mock.calls[0][0].approved).toBe(false);
  });

  test.each([
    ["loading", () => (mocks.loading = true)],
    ["failed", () => (mocks.error = Object.assign(new Error("down"), { graphQLErrors: [] }))],
    ["invalid", () => (mocks.error = Object.assign(new Error("x"), { graphQLErrors: [{ message: "actions.yaml is not valid: bad" }] }))],
  ])("nothing is sent while the review is %s, even when the handler is reached anyway", (_n, setup) => {
    setup();
    render(wrap(part(createInput)));
    expect(approve().disabled).toBe(true);
    forceClick(approve());
    expect(mocks.respond).not.toHaveBeenCalled();
  });

  test("nothing is sent while two files share a path", () => {
    mocks.review = review([state()]);
    render(wrap(part({ ...createInput, files: [...createInput.files, { path: "./actions.yaml", content: "x" }] })));
    expect(approve().disabled).toBe(true);
    forceClick(approve());
    expect(mocks.respond).not.toHaveBeenCalled();
  });
});

describe("review: an update in the Sidekick panel, whose own agent does not hold the skill", () => {
  const SIDEKICK = { id: "sk", name: "Sidekick", rights_mode: "public", skills: [] };
  const update = (name: string) => part({ skill: name, files: [{ path: "SKILL.md", content: "new body" }] }, "update");

  test("the review is asked of the backend by the exact name, not looked up among the agent's skills", () => {
    mocks.skills = [{ id: ID, name: "crm" }];
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "old body" });
    mocks.review = review([state()]);
    render(wrap(update("crm"), SIDEKICK));
    expect(mocks.queryVars).toContainEqual({ skillName: "crm" });
    expect(screen.getByText("Already saved (this approval does not change it)")).toBeTruthy();
  });

  test("the previous version is found through one exact-name lookup and shown as a diff", async () => {
    mocks.skills = [{ id: ID, name: "crm" }];
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "old body" });
    render(wrap(update("crm"), SIDEKICK));
    expect(mocks.idCalls).toContainEqual({ name: "crm" });
    await waitFor(() => expect(mocks.files).toHaveBeenCalledWith(ID));
    fireEvent.click(await screen.findByRole("button", { name: /SKILL\.md/ }));
    expect(screen.getByText("old body").closest("[data-diff]")?.getAttribute("data-diff")).toBe("remove");
  });

  test("another skill whose name differs only in case is not taken for it", () => {
    mocks.skills = [{ id: ID, name: "CRM" }];
    render(wrap(update("crm"), SIDEKICK));
    expect(screen.getByText("No comparison available: the previous version could not be loaded. The files below are shown in full.")).toBeTruthy();
    expect(mocks.files).not.toHaveBeenCalled();
  });

  test("two skills with that exact name are not guessed between", () => {
    mocks.skills = [{ id: ID, name: "crm" }, { id: "22222222-2222-4222-8222-222222222222", name: "crm" }];
    render(wrap(update("crm"), SIDEKICK));
    expect(screen.getByText(/No comparison available/)).toBeTruthy();
    expect(mocks.files).not.toHaveBeenCalled();
  });

  test("with a new actions.yaml the review is asked by name, with the file", () => {
    mocks.review = review([state()]);
    render(wrap(part({ skill: "crm", files: [{ path: "actions.yaml", content: YAML }] }, "update"), SIDEKICK));
    expect(mocks.queryVars).toContainEqual({ skillName: "crm", actionsYaml: YAML });
  });
});

describe("review: what the server says about the file", () => {
  test("only the backend's own verdict is shown as one, without its lead repeated in German", () => {
    mocks.error = Object.assign(new Error("x"), { graphQLErrors: [{ message: "actions.yaml is not valid: Zeile 3: unbekanntes Feld" }] });
    render(
      <NextIntlClientProvider locale="de" messages={de}>
        <UserContext.Provider value={{ user: { id: 1, super_admin: true } } as never}>
          <SkillCard part={part(createInput)} agent={{ id: "a1", name: "Support", rights_mode: "private" } as never} sessionId="s1" addToolApprovalResponse={mocks.respond} />
        </UserContext.Provider>
      </NextIntlClientProvider>,
    );
    const alert = screen.getByRole("alert");
    expect(alert.textContent).toBe("actions.yaml ist nicht gültig, und der Skill wird abgelehnt: Zeile 3: unbekanntes Feld");
    expect(alert.textContent).not.toContain("is not valid");
  });

  test("any other error, even one that mentions the file, is “could not be checked” with Try again", () => {
    mocks.error = Object.assign(new Error("x"), { graphQLErrors: [{ message: "Cannot read properties of undefined (reading 'actions.yaml')" }] });
    render(wrap(part(createInput)));
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
    expect(screen.queryByText(/is not valid/)).toBeNull();
    expect(screen.getByRole("button", { name: "Try again" })).toBeTruthy();
  });

  test("an access error is “could not be checked”, not a verdict", () => {
    mocks.error = Object.assign(new Error("x"), { graphQLErrors: [{ message: "Authentication required to review a skill's request actions." }] });
    render(wrap(part(createInput)));
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
  });

  test("an answer that is not a review is “could not be checked”, never a crash", () => {
    mocks.review = { actions: "junk" };
    render(wrap(part(createInput)));
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
    expect(approve().disabled).toBe(true);
  });
});

describe("review: the already saved view", () => {
  const withoutYaml = { skill: ID, files: [{ path: "SKILL.md", content: "body" }] };

  test("a failed check says so with Try again, and approving the files stays possible", () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "body" });
    mocks.error = Object.assign(new Error("down"), { graphQLErrors: [] });
    render(wrap(part(withoutYaml, "update")));
    expect(screen.getByText(/could not be checked/)).toBeTruthy();
    fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    expect(mocks.refetch).toHaveBeenCalled();
    expect(approve().disabled).toBe(false);
  });
});

describe("review: the diff of an open file is not computed again on every render", () => {
  test("re-rendering the card with the same text does not run the diff again", async () => {
    mocks.files.mockResolvedValue(updateTree(["SKILL.md"]));
    mocks.file.mockResolvedValue({ url: "u", key: "k0", content: "keep\nold" });
    const input = { skill: ID, files: [{ path: "SKILL.md", content: "keep\nnew" }] };
    const view = render(wrap(part(input, "update")));
    fireEvent.click(await screen.findByRole("button", { name: /SKILL\.md/ }));
    const runs = mocks.diffs.mock.calls.length;
    expect(runs).toBeGreaterThan(0);
    view.rerender(wrap(part(input, "update")));
    view.rerender(wrap(part(input, "update")));
    expect(mocks.diffs.mock.calls.length).toBe(runs);
  });
});
