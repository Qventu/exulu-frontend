import { createTranslator } from "next-intl";
import { describe, expect, test } from "vitest";

import en from "@/messages/en.json";

import {
  MAX_RAW_VALUE,
  describeChanges,
  type AgentBefore,
  type AgentChanges,
  type ChangeNames,
  type Tr,
} from "./sidekick-change-card-data";

const tr = {
  agents: createTranslator({ locale: "en", messages: en, namespace: "agents" }) as unknown as Tr,
  sidekick: createTranslator({ locale: "en", messages: en, namespace: "sidekick" }) as unknown as Tr,
};

const describe_ = (changes: Record<string, unknown>, before?: AgentBefore | null, names?: ChangeNames) =>
  describeChanges(changes as AgentChanges, tr, before, names);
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
