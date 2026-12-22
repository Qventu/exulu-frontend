import { createTranslator } from "next-intl";
import { describe, expect, test } from "vitest";

import en from "@/messages/en.json";

import {
  MAX_RAW_VALUE,
  changedLabels,
  describeChanges,
  offersAllowForChat,
  partialCreateAgentId,
  type AgentBefore,
  type AgentChanges,
  type ChangeNames,
  type DescribeOptions,
  type Tr,
} from "./sidekick-change-card-data";

const tr = {
  agents: createTranslator({ locale: "en", messages: en, namespace: "agents" }) as unknown as Tr,
  sidekick: createTranslator({ locale: "en", messages: en, namespace: "sidekick" }) as unknown as Tr,
};

const describe_ = (
  changes: Record<string, unknown>,
  before?: AgentBefore | null,
  names?: ChangeNames,
  options?: DescribeOptions,
) => describeChanges(changes as AgentChanges, tr, before, names, options);
const create = (changes: Record<string, unknown>, names?: ChangeNames) =>
  describe_(changes, null, names, { kind: "create", creatorId: 1 });
const byId = (lines: ReturnType<typeof describeChanges>) => Object.fromEntries(lines.map((l) => [l.id, l]));

describe("describeChanges: nothing is approved unseen", () => {
  test("an unknown top-level key gets a raw line", () => {
    const lines = byId(describe_({ name: "A", firewall: { strict: true } }));
    expect(lines.firewall).toMatchObject({ label: "firewall", after: '{"strict":true}' });
  });

  test("an unknown sub-key of a known group gets a raw line", () => {
    const lines = byId(describe_({ tools: { enable: ["web"], pin: ["web"] }, guest_access: { enabled: true, budget: 5 } }));
    expect(lines["tools.enable"].after).toBe("web");
    expect(lines["tools.pin"]).toMatchObject({ label: "tools.pin", after: '["web"]' });
    expect(lines["guest_access.budget"]).toMatchObject({ after: "5" });
  });

  test("a known key of an unexpected shape is shown raw, not dropped", () => {
    const lines = byId(describe_({ name: 42, tools: "all", knowledge: { contexts: "kb-1" } }));
    expect(lines.name).toMatchObject({ label: "name", after: "42" });
    expect(lines.tools).toMatchObject({ after: "all" });
    expect(lines["knowledge.contexts"]).toMatchObject({ after: "kb-1" });
  });

  test("a long raw value is shortened, with the whole value kept", () => {
    const value = "x".repeat(MAX_RAW_VALUE + 50);
    const line = byId(describe_({ notes: value })).notes;
    expect(line.after.length).toBe(MAX_RAW_VALUE + 1);
    expect(line.full).toBe(value);
  });
});

describe("describeChanges: what each change means", () => {
  test("an access change names every grant with its right", () => {
    const lines = byId(
      describe_(
        { access: { rights_mode: "users", users: [{ id: "7", rights: "write" }], roles: [{ id: "r1", rights: "read" }] } },
        { rights_mode: "private", RBAC: { users: [], roles: [] } },
        { users: new Map([["7", "Ada Lovelace"]]), roles: new Map([["r1", "Support team"]]) },
      ),
    );
    expect(lines.access).toMatchObject({ after: "Shared with specific users", before: "Private — only you." });
    expect(lines["access.users"].after).toBe("Ada Lovelace (can edit)");
    expect(lines["access.roles"].after).toBe("Support team (can view)");
  });

  test("a grant whose name is unknown shows its id; kept grants are listed, not counted", () => {
    const lines = byId(
      describe_(
        { access: { rights_mode: "users" } },
        { rights_mode: "users", RBAC: { users: [{ id: "9", rights: "read" }], roles: [] } },
      ),
    );
    expect(lines["access.users"].after).toBe("9 (can view) (kept as they are)");
  });

  test("memory settings show their keys and values", () => {
    const lines = byId(describe_({ memory: { context: "mem-1", config: { autosave: true, limit: 20 } } }, null, { contexts: new Map([["mem-1", "Team memory"]]) }));
    expect(lines.memory.after).toBe("Team memory");
    expect(lines["memory.config"].after).toBe("autosave: true, limit: 20");
  });

  test("object-valued knowledge settings are written out, not [object Object]", () => {
    const line = byId(describe_({ knowledge: { settings: { reranker: "cohere", routing: { a: 1 } } } }))["knowledge.settings"];
    expect(line.after).toBe('reranker: cohere, routing: {"a":1}');
  });

  test("a sub-agent switched on shows its name from the tools catalogue", () => {
    const line = byId(describe_({ tools: { enable: ["agent-42", "unknown"] } }, null, { tools: new Map([["agent-42", "Billing helper"]]) }))["tools.enable"];
    expect(line.after).toBe("Billing helper, unknown");
  });
});

describe("describeChanges: feedback collection", () => {
  test("shows the switch under the editor's own name, with what it was before", () => {
    const line = byId(describe_({ feedback: true }, { feedback: false } as AgentBefore))["feedback"];
    expect(line).toBeDefined();
    expect(line!.label).toBe("Feedback collection");
    expect(line!.after).not.toBe(line!.before);
    const off = byId(describe_({ feedback: false }, { feedback: true } as AgentBefore))["feedback"];
    expect([off!.after, off!.before]).toEqual([line!.before, line!.after]);
  });

  test("is counted as shown, so the card can be confirmed", () => {
    const lines = describe_({ feedback: true }, { feedback: false } as AgentBefore);
    expect(lines.map((l) => l.id)).toEqual(["feedback"]);
  });
});

describe("describeChanges: guest access without a mode", () => {
  test("an update shows the stored mode the backend will apply", () => {
    const line = byId(describe_({ guest_access: { enabled: true } }, { guest_access: false, guest_auth_mode: "public" })).guest_access;
    expect(line.before).toBe("Off");
    expect(line.after).toBe("On, Public: Anyone with the link can chat. No sign-in.");
  });

  test("an update with no stored mode, and a create, show the signed-in mode", () => {
    const stored = byId(describe_({ guest_access: { enabled: true } }, { guest_access: false, guest_auth_mode: null })).guest_access;
    expect(stored.after).toMatch(/^On, Login: /);
    const created = byId(create({ name: "A", guest_access: { enabled: true } })).guest_access;
    expect(created.after).toBe("On, Login: Visitors must sign in or register with their email.");
  });
});

describe("describeChanges: a create", () => {
  test("shows the creator's own edit grant next to the users it shares with", () => {
    const lines = byId(
      create(
        { name: "A", access: { rights_mode: "users", users: [{ id: "7", rights: "read" }, { id: "1", rights: "read" }] } },
        { users: new Map([["7", "Ada Lovelace"]]) },
      ),
    );
    // The backend replaces the creator's own entry with a write grant.
    expect(lines["access.users"].after).toBe("Ada Lovelace (can view), You (can edit)");
    expect(lines["access.users"].before).toBeUndefined();
  });

  test("never says grants are kept: a new agent has only the creator's", () => {
    const users = byId(create({ name: "A", access: { rights_mode: "users" } }))["access.users"];
    expect(users.after).toBe("You (can edit)");
    const roles = byId(create({ name: "A", access: { rights_mode: "roles" } }))["access.roles"];
    expect(roles.after).toBe("No roles");
    for (const line of [users, roles]) expect(line.after).not.toMatch(/kept as they are/i);
  });
});

describe("describeChanges: knowledge and memory say what the backend does", () => {
  test("the glossary lists every term with its meaning and says it replaces the glossary", () => {
    const line = byId(describe_({ knowledge: { glossary: [{ term: "SLA", meaning: "Service level" }, { term: "KB", meaning: "Knowledge base" }] } }))["knowledge.glossary"];
    expect(line.long).toBe(true);
    expect(line.after).toBe("Replaces the glossary with 2 terms:\nSLA: Service level\nKB: Knowledge base");
  });

  test("knowledge bases: only these on, every other visible base off", () => {
    const line = byId(describe_({ knowledge: { contexts: ["kb-1"] } }, null, { contexts: new Map([["kb-1", "Manuals"]]) }))["knowledge.contexts"];
    expect(line.after).toBe("Only these are searched: Manuals. Every other knowledge base you can see is switched off.");
  });

  test("knowledge search is said to be added only where the agent lacks it", () => {
    const without = byId(describe_({ knowledge: { contexts: ["kb-1"] } }, { tools: JSON.stringify([{ id: "web" }]) }));
    expect(without["knowledge.search"]).toMatchObject({ label: "Knowledge search", after: "Added to the agent" });
    const withIt = byId(describe_({ knowledge: { contexts: ["kb-1"] } }, { tools: [{ id: "agentic_context_search" }] }));
    expect(withIt["knowledge.search"]).toBeUndefined();
    // Unknown before the current agent loads: not claimed.
    expect(byId(describe_({ knowledge: { contexts: ["kb-1"] } }))["knowledge.search"]).toBeUndefined();
    // A new agent never has it.
    expect(byId(create({ name: "A", knowledge: { glossary: [] } }))["knowledge.search"]).toBeDefined();
  });

  test("detaching memory says its settings are cleared, and shows no settings line", () => {
    const lines = byId(describe_({ memory: { context: null, config: { autosave: true } } }, { memory: "mem-1" }, { contexts: new Map([["mem-1", "Team memory"]]) }));
    expect(lines.memory).toMatchObject({ before: "Team memory", after: "Off (its memory settings are cleared too)" });
    expect(lines["memory.config"]).toBeUndefined();
  });
});

describe("describeChanges: the knowledge base editor", () => {
  const kbNames = { contexts: new Map([["kb-1", "Manuals"], ["kb-2", "Tickets"], ["kb-3", "Policies"]]) };
  const editorEntry = (grants: Record<string, { create: boolean; update: boolean }>, skip = false) => ({
    tools: JSON.stringify([
      {
        id: "knowledge_base_editor",
        config: [
          { name: "knowledge_bases", variable: JSON.stringify(grants), type: "json" },
          { name: "skip_approval", variable: skip ? "true" : "false", type: "boolean" },
        ],
      },
    ]),
  });
  const lineOf = (lines: ReturnType<typeof describeChanges>, id: string) => lines.find((l) => l.id === id);

  test("one line per knowledge base, by name, in the three wordings", () => {
    const lines = describe_(
      {
        knowledge_editor: {
          contexts: { "kb-1": { create: true, update: true }, "kb-2": { create: true, update: false }, "kb-3": { create: false, update: true } },
        },
      },
      editorEntry({}),
      kbNames,
    );
    expect(lineOf(lines, "knowledge_editor.kb-1")).toMatchObject({ label: "Writes to Manuals", after: "Create and update" });
    expect(lineOf(lines, "knowledge_editor.kb-2")).toMatchObject({ label: "Writes to Tickets", after: "Create only" });
    expect(lineOf(lines, "knowledge_editor.kb-3")).toMatchObject({ label: "Writes to Policies", after: "Update only" });
    // Nothing is left to a raw line.
    expect(lines.some((l) => l.label.startsWith("knowledge_editor"))).toBe(false);
  });

  test("a base switched off shows as removed when the stored setting had it, else as no access", () => {
    const lines = describe_(
      { knowledge_editor: { contexts: { "kb-1": { create: false, update: false }, "kb-2": { create: false, update: false } } } },
      editorEntry({ "kb-1": { create: true, update: false } }),
      kbNames,
    );
    expect(lineOf(lines, "knowledge_editor.kb-1")).toMatchObject({ after: "Removed", before: "Create only" });
    expect(lineOf(lines, "knowledge_editor.kb-2")?.after).toBe("No access");
  });

  test("a stored base you can see that the change leaves out is removed too", () => {
    const lines = describe_(
      { knowledge_editor: { contexts: { "kb-1": { create: true, update: true } } } },
      editorEntry({ "kb-2": { create: false, update: true }, "kb-hidden": { create: true, update: true } }),
      kbNames,
    );
    expect(lineOf(lines, "knowledge_editor.kb-2")).toMatchObject({ label: "Writes to Tickets", after: "Removed" });
    // A base the user cannot see is kept by the backend: the card says nothing about it.
    expect(lineOf(lines, "knowledge_editor.kb-hidden")).toBeUndefined();
  });

  test("an unresolved context id shows as the id", () => {
    const lines = describe_({ knowledge_editor: { contexts: { "kb-9": { create: true, update: true } } } });
    expect(lineOf(lines, "knowledge_editor.kb-9")).toMatchObject({ label: "Writes to kb-9", after: "Create and update" });
  });

  test("skipping approval shows the setting and the warning; without it there is no warning", () => {
    const warning = "The agent will save to these knowledge bases without asking.";
    const on = describe_({ knowledge_editor: { contexts: { "kb-1": { create: true, update: true } }, skip_approval: true } }, editorEntry({}), kbNames);
    expect(lineOf(on, "knowledge_editor.skip_approval")).toMatchObject({ label: "Skip chat approval", after: "On", before: "Off" });
    expect(lineOf(on, "knowledge_editor.warning")).toMatchObject({ warning: true, after: warning });
    const off = describe_({ knowledge_editor: { contexts: { "kb-1": { create: true, update: true } }, skip_approval: false } }, editorEntry({}), kbNames);
    expect(lineOf(off, "knowledge_editor.warning")).toBeUndefined();
    const left = describe_({ knowledge_editor: { contexts: { "kb-1": { create: true, update: true } } } }, editorEntry({}), kbNames);
    expect(lineOf(left, "knowledge_editor.warning")).toBeUndefined();
    expect(lineOf(left, "knowledge_editor.skip_approval")).toBeUndefined();
  });

  test("an agent that already writes without asking warns when the change grants more", () => {
    const stored = editorEntry({ "kb-1": { create: true, update: false } }, true);
    const more = describe_({ knowledge_editor: { contexts: { "kb-1": { create: true, update: false }, "kb-2": { create: true, update: false } } } }, stored, kbNames);
    expect(lineOf(more, "knowledge_editor.warning")).toBeDefined();
    const same = describe_({ knowledge_editor: { contexts: { "kb-1": { create: true, update: false } } } }, stored, kbNames);
    expect(lineOf(same, "knowledge_editor.warning")).toBeUndefined();
  });

  test("the editor is said to be added only where the agent lacks it", () => {
    const change = { knowledge_editor: { contexts: { "kb-1": { create: true, update: true } } } };
    expect(lineOf(describe_(change, { tools: [] }, kbNames), "knowledge_editor.added")).toMatchObject({
      label: "Knowledge base editor",
      after: "Added to the agent",
    });
    expect(lineOf(describe_(change, editorEntry({}), kbNames), "knowledge_editor.added")).toBeUndefined();
  });

  test("a malformed selection is shown raw", () => {
    const lines = describe_({ knowledge_editor: { contexts: { "kb-1": "all" } } });
    expect(lineOf(lines, "knowledge_editor.contexts")).toMatchObject({ label: "knowledge_editor.contexts" });
  });

  test("Allow for this chat: not with a grant or skip_approval, kept when the change only removes", () => {
    const update = (changes: Record<string, unknown>) => offersAllowForChat({ kind: "update", agentId: "a1", changes: changes as AgentChanges });
    expect(update({ knowledge_editor: { contexts: { "kb-1": { create: true, update: false } } } })).toBe(false);
    expect(update({ knowledge_editor: { contexts: { "kb-1": { create: false, update: true } } } })).toBe(false);
    expect(update({ knowledge_editor: { contexts: {}, skip_approval: true } })).toBe(false);
    expect(update({ knowledge_editor: { contexts: { "kb-1": { create: false, update: false } }, skip_approval: false } })).toBe(true);
  });

  test("a finished change names the editor in its changed list", () => {
    expect(changedLabels(["knowledge_editor"], tr.agents, tr.sidekick)).toEqual(["Knowledge base editor"]);
  });
});

describe("describeChanges: web search on an agent", () => {
  test("lists the provider when named and the key", () => {
    const lines = byId(describe_({ tools: { web_search: { provider: "brave", variable: "my_key" } } }));
    expect(lines["tools.web_search.provider"]).toMatchObject({ label: "Web search provider", after: "Brave Search" });
    expect(lines["tools.web_search.variable"]).toMatchObject({ label: "Key for web search", after: "my_key" });
    expect(lines["tools.web_search"]).toBeUndefined();
  });

  test("without a provider only the key is listed", () => {
    const lines = byId(describe_({ tools: { enable: ["web"], web_search: { variable: "my_key" } } }));
    expect(lines["tools.web_search.provider"]).toBeUndefined();
    expect(lines["tools.web_search.variable"].after).toBe("my_key");
    expect(lines["tools.enable"].after).toBe("web");
  });

  test("an unknown provider or a malformed entry shows raw", () => {
    expect(byId(describe_({ tools: { web_search: { provider: "bing", variable: "k" } } }))["tools.web_search"]).toMatchObject({ after: '{"provider":"bing","variable":"k"}' });
    expect(byId(describe_({ tools: { web_search: "yes" } }))["tools.web_search"]).toMatchObject({ after: "yes" });
  });
});

describe("partialCreateAgentId", () => {
  const ID = "0b9f6a52-3c1e-4f7a-9d2b-1e2f3a4b5c6d";
  test("reads the id from the backend's exact sentence for this name", () => {
    expect(
      partialCreateAgentId(`Agent "Onboarding" was created (id ${ID}), but the remaining changes were not applied: Unknown tool id: x.`, "Onboarding"),
    ).toBe(ID);
  });

  test("anything else is not guessed at", () => {
    const tail = "), but the remaining changes were not applied: x";
    expect(partialCreateAgentId(`Agent "Other" was created (id ${ID}${tail}`, "Onboarding")).toBeNull();
    expect(partialCreateAgentId(`Agent "Onboarding" was created (id not-a-uuid${tail}`, "Onboarding")).toBeNull();
    expect(partialCreateAgentId(`Creating the agent failed: no id was returned.`, "Onboarding")).toBeNull();
    expect(partialCreateAgentId(`Agent "Onboarding" was created (id ${ID}).`, "Onboarding")).toBeNull();
    expect(partialCreateAgentId(`Agent "" was created (id ${ID}${tail}`, "")).toBeNull();
  });
});

describe("describeChanges: connectors", () => {
  test("switching a connector on names it and the tools when a subset is given; switching off names it", () => {
    const lines = byId(
      describe_(
        { connectors: { attach: [{ id: "crm" }, { id: "9f8e7d6c-1111-4111-8111-111111111111", tools: ["read_deal", "list_deals"] }], detach: ["tracker"] } },
        null,
        { connectors: new Map([["9f8e7d6c-1111-4111-8111-111111111111", "sales"]]) },
      ),
    );
    expect(lines["connectors.attach"]).toMatchObject({
      label: "Connectors switched on",
      after: "crm (every reviewed tool), sales (only: read_deal, list_deals)",
    });
    expect(lines["connectors.detach"]).toMatchObject({ label: "Connectors switched off", after: "tracker" });
    // Nothing is left to a raw line.
    expect(Object.keys(lines).filter((id) => id.startsWith("connectors")).sort()).toEqual(["connectors.attach", "connectors.detach"]);
  });

  test("a malformed attach entry stays a raw line", () => {
    const lines = byId(describe_({ connectors: { attach: "crm" } }));
    expect(lines["connectors.attach"]).toMatchObject({ label: "connectors.attach", after: "crm" });
  });

  test("the changed list names connectors in the editor's word", () => {
    expect(changedLabels(["connectors"], tr.agents, tr.sidekick)).toEqual(["Connectors"]);
  });
});
