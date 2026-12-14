/* eslint-disable no-restricted-imports --
   The editor section presents the session-optimization feature's settings and
   reuses its hook and types; the owning feature is the single source of both. */
import type { MeasureValues } from "@/app/(application)/session-optimization/types";

/**
 * What agents.session_optimization stores:
 * null = follow the instance setting, excluded = never optimized,
 * own = optimized with these values (keys not set follow the instance).
 */
export type AgentOptimizationSetting =
  | null
  | { mode: "excluded" }
  | { mode: "own"; measures: Partial<MeasureValues> };

function toRecord(raw: unknown): Record<string, unknown> | null {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return null;
    }
  }
  if (value === null || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

/**
 * Same tolerance as the backend parser: the column may arrive as an object or
 * as JSON text; unknown keys and wrong types are dropped; anything malformed
 * is "follow the instance" (null). The backend clamps the cap to its range on
 * read, so this does not.
 */
export function parseAgentOptimization(raw: unknown): AgentOptimizationSetting {
  const record = toRecord(raw);
  if (!record) return null;
  if (record.mode === "excluded") return { mode: "excluded" };
  const measures = record.mode === "own" ? toRecord(record.measures) : null;
  if (!measures) return null;
  const out: Partial<MeasureValues> = {};
  if (typeof measures.dedupe_search_hits === "boolean") {
    out.dedupe_search_hits = measures.dedupe_search_hits;
  }
  if (typeof measures.search_result_cap_enabled === "boolean") {
    out.search_result_cap_enabled = measures.search_result_cap_enabled;
  }
  const cap = measures.search_result_cap_tokens;
  if (typeof cap === "number" && Number.isFinite(cap)) {
    out.search_result_cap_tokens = cap;
  }
  if (typeof measures.old_tool_outputs_enabled === "boolean") {
    out.old_tool_outputs_enabled = measures.old_tool_outputs_enabled;
  }
  const turns = measures.old_tool_outputs_turns;
  if (typeof turns === "number" && Number.isFinite(turns)) {
    out.old_tool_outputs_turns = turns;
  }
  if (typeof measures.utility_model === "string") {
    out.utility_model = measures.utility_model;
  }
  return { mode: "own", measures: out };
}

/** The value sent to the save mutation: null, or the JSON text of the setting. */
export function serializeAgentOptimization(setting: AgentOptimizationSetting): string | null {
  return setting ? JSON.stringify(setting) : null;
}
