/**
 * config-schema.ts — single source of truth for the knowledge-search wizard
 * config: types, zod schemas, parse / serialize / digest helpers.
 *
 * Shapes mirror the backend pipeline exactly (16-entry serialisation contract).
 * Never throws — all parse paths fall back to schema defaults on failure.
 */

import { z } from "zod";
import type { ToolConfigEntry } from "../tool-config-fields";

// ---------------------------------------------------------------------------
// Exported types
// ---------------------------------------------------------------------------

export type KbKind = "documents" | "conversations" | "records";

export type WizardKbProfile = {
  enabled: boolean;
  kind: KbKind;
  instructions: string;
  overrides: { limit?: number; expand?: number; multiQuery?: boolean; hyde?: boolean };
};

export type RoutingRule = {
  id: string;
  label: string;
  description: string;
  main: string[];
  fallback: string[];
};

export type IdentifierSet = {
  name: string;
  description: string;
  examples: string[];
  strategy: "fuzzy" | "exact";
  contexts: string[];
};

export type WizardConfig = {
  instructions: string;
  reranker: string;
  utilityModel: string;
  /** Max agentic-retrieval CALLS per message (search-only budget; the turn-wide
   *  tool budget is the agent's max_tool_steps). 0 = no search-specific cap. */
  maxSteps: number;
  managedContext: boolean;
  requirePreselectedContexts: boolean;
  logging: boolean;
  /** Search items attached to the chat's project automatically. Default on. */
  projectSearch: boolean;
  /** Show source references (item names, IDs, chunk info) to external users and guests. Default on. */
  showSources: boolean;
  /**
   * Drop near-identical retrieved passages during top-K selection (and widen
   * the identifier-pin budget, which is only safe together with it). Default
   * ON, like the backend.
   *
   * No control in the wizard — same contract as claimCheck's `completions`
   * and `caps`: a key this schema does not declare is DELETED on every save,
   * so it is declared and round-tripped so an operator who set it through
   * the API does not lose it. Spec §10 deferred this as a separate change
   * until the verification step made this wizard the only way to enable
   * claim check: every admin turning that on would then have wiped this key
   * in the same save, reverting an explicit `false` to default-on.
   */
  suppressDuplicatePassages: boolean;
  knowledgeBases: Record<string, WizardKbProfile>;
  routing: { rules: RoutingRule[] };
  vocabulary: {
    glossary: { term: string; meaning: string }[];
    identifiers: IdentifierSet[];
    rewrites: { find: string; replace: string }[];
    styleHint: string;
  };
  memory: { enabled: boolean; override: boolean; filePrioritization: boolean; queryAugmentation: boolean };
  tuning: {
    topK: number;
    fallbackThreshold: number;
    pinBoost: number;
    identifierBoost: number;
    pageWindow: number;
    maxQueriesPerContext: number;
  };
  /**
   * Post-answer claim verification (spec 2026-10-13). The wizard UI only
   * edits enabled/model/fidelity/reRetrieve/thresholds/showToExternalUsers —
   * completions and caps have no control here but must still round-trip,
   * because a key this schema does not declare is deleted on every save.
   */
  claimCheck: ClaimCheckConfig;
};

export type ClaimCheckConfig = {
  enabled: boolean;
  model: string;
  fidelity: "fast" | "paper";
  completions: number;
  reRetrieve: boolean;
  thresholds: { warn: number; alert: number };
  showToExternalUsers: boolean;
  caps: { maxSentences: number; maxClaims: number; maxReRetrievals: number };
};

// ---------------------------------------------------------------------------
// Defaults & presets (exported constants)
// ---------------------------------------------------------------------------

export const TUNING_DEFAULTS: WizardConfig["tuning"] = {
  topK: 5,
  fallbackThreshold: 0.95,
  pinBoost: 0.15,
  identifierBoost: 0.15,
  pageWindow: 1,
  maxQueriesPerContext: 5,
};

export const MEMORY_DEFAULTS: WizardConfig["memory"] = {
  enabled: true,
  override: false,
  filePrioritization: false,
  queryAugmentation: true,
};

// Mirrors the backend's CLAIM_CHECK_DEFAULTS (ee/claim-check/types.ts).
export const CLAIM_CHECK_DEFAULTS: ClaimCheckConfig = {
  enabled: false,
  model: "",
  fidelity: "fast",
  completions: 1,
  reRetrieve: true,
  thresholds: { warn: 0.1, alert: 0.3 },
  showToExternalUsers: false,
  caps: { maxSentences: 120, maxClaims: 200, maxReRetrievals: 10 },
};

export const KIND_PRESETS: Record<KbKind, { limit: number; expand: number }> = {
  documents: { limit: 20, expand: 2 },
  conversations: { limit: 30, expand: 1 },
  records: { limit: 10, expand: 0 },
};

// ---------------------------------------------------------------------------
// Zod schemas (mirror backend shapes; every field has .default())
// ---------------------------------------------------------------------------

// Every object below is .passthrough(): zod strips unknown keys by default, and
// serializeWizardConfig writes the parsed subset straight back, so a key the
// wizard does not model is deleted by ANY save. That is not hypothetical — it
// silently removed `tuning.engine: "v2"` from NEWLIFT's production agent on
// 2026-10-06 (the flag had been set directly in the DB during v2-engine
// development) and reverted retrieval to the slow v1 orchestration. Note that
// .passthrough() must precede .default(), which wraps the object schema.
//
// A default that holds a nested object or array is given as a function: zod 4
// hands out a shallow copy of a plain default value, so the nested parts would
// be one shared object across every parse (zod 3 re-parsed the default and
// built a fresh one each time).
const kbOverridesSchema = z
  .object({
    limit: z.number().optional(),
    expand: z.number().optional(),
    multiQuery: z.boolean().optional(),
    hyde: z.boolean().optional(),
  })
  .passthrough()
  .default({});

const kbProfileSchema = z
  .object({
    enabled: z.boolean().default(true),
    kind: z.enum(["documents", "conversations", "records"]).default("documents"),
    instructions: z.string().default(""),
    overrides: kbOverridesSchema,
  })
  .passthrough()
  .default(() => ({ enabled: true, kind: "documents" as const, instructions: "", overrides: {} }));

const routingRuleSchema = z
  .object({
    id: z.string().default(""),
    label: z.string().default(""),
    description: z.string().default(""),
    main: z.array(z.string()).default([]),
    fallback: z.array(z.string()).default([]),
  })
  .passthrough();

const routingSchema = z
  .object({
    rules: z.array(routingRuleSchema).default([]),
  })
  .passthrough()
  .default(() => ({ rules: [] }));

const glossaryEntrySchema = z
  .object({
    term: z.string().default(""),
    meaning: z.string().default(""),
  })
  .passthrough();

const identifierSetSchema = z
  .object({
    name: z.string().default(""),
    description: z.string().default(""),
    examples: z.array(z.string()).default([]),
    strategy: z.enum(["fuzzy", "exact"]).default("fuzzy"),
    contexts: z.array(z.string()).default([]),
  })
  .passthrough();

const rewriteSchema = z
  .object({
    find: z.string().default(""),
    replace: z.string().default(""),
  })
  .passthrough();

const vocabularySchema = z
  .object({
    glossary: z.array(glossaryEntrySchema).default([]),
    identifiers: z.array(identifierSetSchema).default([]),
    rewrites: z.array(rewriteSchema).default([]),
    styleHint: z.string().default(""),
  })
  .passthrough()
  .default(() => ({ glossary: [], identifiers: [], rewrites: [], styleHint: "" }));

const memorySchema = z
  .object({
    enabled: z.boolean().default(MEMORY_DEFAULTS.enabled),
    override: z.boolean().default(MEMORY_DEFAULTS.override),
    filePrioritization: z.boolean().default(MEMORY_DEFAULTS.filePrioritization),
    queryAugmentation: z.boolean().default(MEMORY_DEFAULTS.queryAugmentation),
  })
  .passthrough()
  .default(MEMORY_DEFAULTS);

const tuningSchema = z
  .object({
    topK: z.number().default(TUNING_DEFAULTS.topK),
    fallbackThreshold: z.number().default(TUNING_DEFAULTS.fallbackThreshold),
    pinBoost: z.number().default(TUNING_DEFAULTS.pinBoost),
    identifierBoost: z.number().default(TUNING_DEFAULTS.identifierBoost),
    pageWindow: z.number().default(TUNING_DEFAULTS.pageWindow),
    maxQueriesPerContext: z.number().default(TUNING_DEFAULTS.maxQueriesPerContext),
  })
  .passthrough()
  .default(TUNING_DEFAULTS);

const knowledgeBasesSchema = z
  .record(z.string(), kbProfileSchema)
  .default({});

// completions and caps carry no UI control (schema-only, round-tripped so an
// operator who tuned them through the API does not lose them on a save).
// Bounds mirror the backend's `claimCheckSchema` exactly
// (`ee/agentic-retrieval/pipeline/config.ts`): both are a SHARE, 0..1. The
// backend's `jsonVal` falls back to the whole schema default — `enabled:
// false` included — on any validation failure, so a blob holding `warn: 20`
// disables claim check server-side while a frontend that accepted the value
// kept showing it as active. Declaring the same bounds here means the wizard
// can neither author such a blob nor misrepresent a stored one.
const claimCheckThresholdsSchema = z
  .object({
    warn: z.number().min(0).max(1).default(CLAIM_CHECK_DEFAULTS.thresholds.warn),
    alert: z.number().min(0).max(1).default(CLAIM_CHECK_DEFAULTS.thresholds.alert),
  })
  .passthrough()
  .default(CLAIM_CHECK_DEFAULTS.thresholds);

const claimCheckCapsSchema = z
  .object({
    maxSentences: z.number().default(CLAIM_CHECK_DEFAULTS.caps.maxSentences),
    maxClaims: z.number().default(CLAIM_CHECK_DEFAULTS.caps.maxClaims),
    maxReRetrievals: z.number().default(CLAIM_CHECK_DEFAULTS.caps.maxReRetrievals),
  })
  .passthrough()
  .default(CLAIM_CHECK_DEFAULTS.caps);

const claimCheckSchema = z
  .object({
    enabled: z.boolean().default(CLAIM_CHECK_DEFAULTS.enabled),
    model: z.string().default(CLAIM_CHECK_DEFAULTS.model),
    fidelity: z.enum(["fast", "paper"]).default(CLAIM_CHECK_DEFAULTS.fidelity),
    completions: z.number().default(CLAIM_CHECK_DEFAULTS.completions),
    reRetrieve: z.boolean().default(CLAIM_CHECK_DEFAULTS.reRetrieve),
    thresholds: claimCheckThresholdsSchema,
    showToExternalUsers: z.boolean().default(CLAIM_CHECK_DEFAULTS.showToExternalUsers),
    caps: claimCheckCapsSchema,
  })
  .passthrough()
  .default(() => structuredClone(CLAIM_CHECK_DEFAULTS));

// ---------------------------------------------------------------------------
// Internal helpers
// ---------------------------------------------------------------------------

/** Coerce any value to boolean per platform conventions (true/"true"/1 → true). */
function boolVal(v: unknown): boolean {
  return v === true || v === "true" || v === 1;
}

/** Coerce any value to string. */
function strVal(v: unknown): string {
  return typeof v === "string" ? v : "";
}

/**
 * Parse a JSON field value: accepts already-parsed object OR JSON string.
 * Falls back to `undefined` (callers then apply schema defaults).
 */
function parseJsonField(v: unknown): unknown {
  if (v === null || v === undefined) return undefined;
  if (typeof v === "object") return v;
  if (typeof v === "string") {
    try {
      return JSON.parse(v);
    } catch {
      return undefined;
    }
  }
  return undefined;
}

/** Apply a zod schema with `.default()`, falling back on parse failure. Never throws. */
function safeZodParse<T>(schema: z.ZodType<T>, value: unknown): T {
  try {
    const result = schema.safeParse(value);
    if (result.success) return result.data;
    // Fall through to the schema's default by parsing `undefined`
    const fallback = schema.safeParse(undefined);
    if (fallback.success) return fallback.data;
    // Should never reach here given all schemas have defaults
    console.warn(
      "[knowledge-search] safeZodParse: failed to parse value and schema has no default. " +
      "Returning empty object as fallback.",
    );
    return {} as T;
  } catch (e) {
    console.warn(
      "[knowledge-search] safeZodParse: unexpected error during parsing: " +
      (e instanceof Error ? e.message : String(e)),
    );
    return {} as T;
  }
}

/** Lookup an entry by name from a flat array. */
function findEntry(
  entries: ToolConfigEntry[],
  name: string,
): ToolConfigEntry | undefined {
  return entries.find((e) => e.name === name);
}

// ---------------------------------------------------------------------------
// defaultWizardConfig
// ---------------------------------------------------------------------------

export function defaultWizardConfig(): WizardConfig {
  return {
    instructions: "",
    reranker: "none",
    utilityModel: "",
    maxSteps: 0,
    managedContext: false,
    requirePreselectedContexts: false,
    logging: false,
    projectSearch: true,
    showSources: true,
    suppressDuplicatePassages: true,
    knowledgeBases: {},
    routing: { rules: [] },
    vocabulary: { glossary: [], identifiers: [], rewrites: [], styleHint: "" },
    memory: { ...MEMORY_DEFAULTS },
    tuning: { ...TUNING_DEFAULTS },
    claimCheck: {
      ...CLAIM_CHECK_DEFAULTS,
      thresholds: { ...CLAIM_CHECK_DEFAULTS.thresholds },
      caps: { ...CLAIM_CHECK_DEFAULTS.caps },
    },
  };
}

// ---------------------------------------------------------------------------
// parseWizardConfig — never throws
// ---------------------------------------------------------------------------

export function parseWizardConfig(
  entries: ToolConfigEntry[] | undefined | null,
): WizardConfig {
  const list = entries ?? [];

  // --- flat string fields ---
  const instructions = strVal(findEntry(list, "instructions")?.variable);
  // "" and "none" are the same sentinel; parse normalizes empty string to "none"
  const reranker =
    strVal(findEntry(list, "reranker")?.variable) || "none";
  const utilityModel = strVal(findEntry(list, "utility_model")?.variable);
  const maxStepsRaw = Number(findEntry(list, "max_steps")?.variable ?? 0);
  const maxSteps = Number.isFinite(maxStepsRaw) && maxStepsRaw > 0 ? Math.floor(maxStepsRaw) : 0;

  // --- boolean fields ---
  const managedContext = boolVal(findEntry(list, "managed_context")?.variable);
  const requirePreselectedContexts = boolVal(
    findEntry(list, "require_preselected_contexts")?.variable,
  );
  const logging = boolVal(findEntry(list, "logging")?.variable);
  const projectSearchRaw = findEntry(list, "project_search")?.variable;
  const projectSearch =
    projectSearchRaw === undefined || projectSearchRaw === "" ? true : boolVal(projectSearchRaw);
  const showSourcesRaw = findEntry(list, "show_sources_to_external_users")?.variable;
  const showSources =
    showSourcesRaw === undefined || showSourcesRaw === "" ? true : boolVal(showSourcesRaw);
  // Empty reads as the default, exactly as the backend's parse does — the
  // tool's own declaration says "leave empty to keep it on".
  const suppressDuplicatePassagesRaw = findEntry(list, "suppress_duplicate_passages")?.variable;
  const suppressDuplicatePassages =
    suppressDuplicatePassagesRaw === undefined || suppressDuplicatePassagesRaw === ""
      ? true
      : boolVal(suppressDuplicatePassagesRaw);

  // --- json fields ---
  const knowledgeBases = safeZodParse(
    knowledgeBasesSchema,
    parseJsonField(findEntry(list, "knowledge_bases")?.variable),
  );

  const routing = safeZodParse(
    routingSchema,
    parseJsonField(findEntry(list, "routing")?.variable),
  );

  const vocabulary = safeZodParse(
    vocabularySchema,
    parseJsonField(findEntry(list, "vocabulary")?.variable),
  );

  const memory = safeZodParse(
    memorySchema,
    parseJsonField(findEntry(list, "memory")?.variable),
  );

  const tuning = safeZodParse(
    tuningSchema,
    parseJsonField(findEntry(list, "tuning")?.variable),
  );

  const claimCheck = safeZodParse(
    claimCheckSchema,
    parseJsonField(findEntry(list, "claim_check")?.variable),
  );

  // The zod schemas have `.default()` everywhere, so the runtime shape is
  // always fully-populated — the `as` cast bridges the inferred optional types.
  return {
    instructions,
    reranker,
    utilityModel,
    maxSteps,
    managedContext,
    requirePreselectedContexts,
    logging,
    projectSearch,
    showSources,
    suppressDuplicatePassages,
    knowledgeBases,
    routing,
    vocabulary,
    memory,
    tuning,
    claimCheck,
  } as WizardConfig;
}

// ---------------------------------------------------------------------------
// serializeWizardConfig — exactly 16 entries in declaration order
// ---------------------------------------------------------------------------

export function serializeWizardConfig(cfg: WizardConfig): ToolConfigEntry[] {
  return [
    // string entries (raw value)
    { name: "instructions", variable: cfg.instructions, type: "string" },
    { name: "reranker", variable: cfg.reranker, type: "string" },
    { name: "utility_model", variable: cfg.utilityModel, type: "string" },
    // number entries (stringified)
    { name: "max_steps", variable: String(cfg.maxSteps), type: "number" },
    // boolean entries ("true"/"false" strings)
    { name: "managed_context", variable: cfg.managedContext ? "true" : "false", type: "boolean" },
    { name: "require_preselected_contexts", variable: cfg.requirePreselectedContexts ? "true" : "false", type: "boolean" },
    { name: "logging", variable: cfg.logging ? "true" : "false", type: "boolean" },
    { name: "project_search", variable: cfg.projectSearch ? "true" : "false", type: "boolean" },
    { name: "show_sources_to_external_users", variable: cfg.showSources ? "true" : "false", type: "boolean" },
    { name: "suppress_duplicate_passages", variable: cfg.suppressDuplicatePassages ? "true" : "false", type: "boolean" },
    // json entries (JSON.stringify'd)
    { name: "knowledge_bases", variable: JSON.stringify(cfg.knowledgeBases), type: "json" },
    { name: "routing", variable: JSON.stringify(cfg.routing), type: "json" },
    { name: "vocabulary", variable: JSON.stringify(cfg.vocabulary), type: "json" },
    { name: "memory", variable: JSON.stringify(cfg.memory), type: "json" },
    { name: "tuning", variable: JSON.stringify(cfg.tuning), type: "json" },
    { name: "claim_check", variable: JSON.stringify(cfg.claimCheck), type: "json" },
  ];
}

// ---------------------------------------------------------------------------
// KB selection helpers (backend semantics: missing profile = enabled)
// ---------------------------------------------------------------------------

/** Returns ids where cfg.knowledgeBases[id]?.enabled !== false (missing = enabled). */
export function selectedKbIds(cfg: WizardConfig, allContextIds: string[]): string[] {
  return allContextIds.filter((id) => cfg.knowledgeBases[id]?.enabled !== false);
}

/**
 * Returns a NEW cfg: selected ids get existing profile (or fresh default with enabled:true);
 * deselected ids get existing profile with enabled:false (preserving kind/instructions).
 */
export function setKbSelection(
  cfg: WizardConfig,
  allContextIds: string[],
  selected: string[],
): WizardConfig {
  const selectedSet = new Set(selected);
  const knowledgeBases: Record<string, WizardKbProfile> = { ...cfg.knowledgeBases };

  for (const id of allContextIds) {
    if (selectedSet.has(id)) {
      const existing = knowledgeBases[id];
      knowledgeBases[id] = existing
        ? { ...existing, enabled: true }
        : { enabled: true, kind: "documents", instructions: "", overrides: {} };
    } else {
      const existing = knowledgeBases[id];
      const base: WizardKbProfile = existing ?? {
        enabled: false,
        kind: "documents",
        instructions: "",
        overrides: {},
      };
      knowledgeBases[id] = { ...base, enabled: false };
    }
  }

  return { ...cfg, knowledgeBases };
}

// ---------------------------------------------------------------------------
// buildSummary
// ---------------------------------------------------------------------------

export function buildSummary(
  cfg: WizardConfig,
  allContextIds: string[],
): {
  kbCount: number;
  ruleCount: number;
  memoryOn: boolean;
  rerankerLabel: string;
  glossaryCount: number;
} {
  return {
    kbCount: selectedKbIds(cfg, allContextIds).length,
    ruleCount: cfg.routing.rules.length,
    memoryOn: cfg.memory.enabled,
    rerankerLabel: cfg.reranker === "none" || !cfg.reranker ? "" : cfg.reranker,
    glossaryCount: cfg.vocabulary.glossary.length,
  };
}

// ---------------------------------------------------------------------------
// ruleIdFromLabel — slug + de-dupe
// ---------------------------------------------------------------------------

export function ruleIdFromLabel(label: string, existingIds: string[]): string {
  const slug = label
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");

  // Fall back to "rule" if slug is empty (e.g., all-special-character label)
  const baseId = slug || "rule";

  if (!existingIds.includes(baseId)) return baseId;

  let n = 2;
  while (existingIds.includes(`${baseId}-${n}`)) n++;
  return `${baseId}-${n}`;
}
