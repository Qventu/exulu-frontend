/**
 * The agent's stored knowledge base editor setting, read from its tools
 * column for the Sidekick's change card. The entry with id
 * `knowledge_base_editor` carries two config rows, both strings in
 * `variable`: `knowledge_bases` (JSON: context id → { create, update }) and
 * `skip_approval` ("true" / "false"). A row is read from `variable`, which
 * is what the backend's change merges from (ee/sidekick/agent-changes.ts,
 * applyKnowledgeEditor), falling back to `value` and then `default` only
 * when `variable` is empty or missing. An entry with both switches false
 * grants nothing, so it is dropped.
 *
 * The agents feature has its own parser (agents/edit/[id]/components/
 * kb-editing/config-schema.ts); chat code may not import it (eslint feature
 * isolation), hence this small copy. Never throws.
 */

export const KB_EDITOR_TOOL_ID = "knowledge_base_editor";

export type KbGrant = { create: boolean; update: boolean };

export type StoredKbEditor = {
  /** Whether the agent's tools hold the editor entry at all. */
  present: boolean;
  /** Only bases with create or update on. */
  grants: Record<string, KbGrant>;
  skipApproval: boolean;
};

const isRecord = (v: unknown): v is Record<string, unknown> =>
  typeof v === "object" && v !== null && !Array.isArray(v);

const parseJson = (v: unknown): unknown => {
  if (typeof v !== "string") return v;
  try {
    return JSON.parse(v);
  } catch {
    return undefined;
  }
};

export function readStoredKbEditor(tools: unknown): StoredKbEditor {
  const result: StoredKbEditor = { present: false, grants: {}, skipApproval: false };
  const list = parseJson(tools);
  if (!Array.isArray(list)) return result;
  const entry = list.find((t) => isRecord(t) && t.id === KB_EDITOR_TOOL_ID) as Record<string, unknown> | undefined;
  if (!entry) return result;
  result.present = true;
  const rows = Array.isArray(entry.config) ? entry.config.filter(isRecord) : [];
  const valueOf = (name: string): unknown => {
    const row = rows.find((r) => r.name === name);
    if (!row) return undefined;
    const empty = (v: unknown) => v === undefined || v === null || v === "";
    return !empty(row.variable) ? row.variable : !empty(row.value) ? row.value : row.default;
  };
  const bases = parseJson(valueOf("knowledge_bases"));
  if (isRecord(bases)) {
    for (const [id, raw] of Object.entries(bases)) {
      if (!isRecord(raw)) continue;
      const grant = { create: raw.create === true, update: raw.update === true };
      if (grant.create || grant.update) result.grants[id] = grant;
    }
  }
  const skip = valueOf("skip_approval");
  result.skipApproval = skip === true || skip === "true";
  return result;
}
