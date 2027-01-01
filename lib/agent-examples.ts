import { isLocaleKey } from "./content-languages";

/**
 * An agent's example questions: starter questions a chat surface shows before
 * a conversation begins, written per language like the welcome message.
 *
 * Stored in the `examples` json column as
 * `{ "default": ["…"], "de": ["…"], "fr": ["…"] }`. `default` is shown for
 * every language without a list of its own.
 */

export const EXAMPLES_DEFAULT_KEY = "default";
export const EXAMPLES_PER_LANGUAGE = 3;
export const EXAMPLE_MAX_LENGTH = 200;

export type AgentExamples = Record<string, string[]>;

const isExamplesKey = (key: string): boolean =>
  key === EXAMPLES_DEFAULT_KEY || isLocaleKey(key);

/** One language's list to the contract: trimmed, no empties, at most 3 of at most 200 characters. */
function cleanQuestions(raw: unknown): string[] {
  if (!Array.isArray(raw)) return [];
  const result: string[] = [];
  for (const entry of raw) {
    if (typeof entry !== "string") continue;
    const text = entry.trim().slice(0, EXAMPLE_MAX_LENGTH).trim();
    if (text) result.push(text);
    if (result.length === EXAMPLES_PER_LANGUAGE) break;
  }
  return result;
}

function clean(value: unknown): AgentExamples {
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: AgentExamples = {};
  for (const [key, raw] of Object.entries(value)) {
    if (!isExamplesKey(key)) continue;
    const questions = cleanQuestions(raw);
    if (questions.length > 0) result[key] = questions;
  }
  return result;
}

/**
 * The stored questions as an object. Accepts the object or its JSON string
 * (json columns arrive as either); anything outside the contract is dropped.
 */
export function readAgentExamples(raw: unknown): AgentExamples {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  return clean(value);
}

/** What to store: the lists to the contract, empty lists dropped, null when none is left. */
export function writeAgentExamples(
  examples: AgentExamples | null | undefined,
): AgentExamples | null {
  const result = clean(examples);
  return Object.keys(result).length > 0 ? result : null;
}

/**
 * The questions to show a reader in `locale`: the list for that exact locale,
 * else for its language (`de-CH` reads `de`), else the default, else none.
 */
export function resolveAgentExamples(
  examples: unknown,
  locale: string | null | undefined,
): string[] {
  const stored = readAgentExamples(examples);
  const byLowerKey = new Map(
    Object.entries(stored).map(([key, list]) => [key.toLowerCase(), list]),
  );
  const wanted = (locale ?? "").trim().toLowerCase();
  // A reader's locale can never select the `default` entry by name.
  if (wanted && wanted !== EXAMPLES_DEFAULT_KEY) {
    const exact = byLowerKey.get(wanted);
    if (exact) return exact;
    const language = byLowerKey.get(wanted.split(/[-_]/)[0]);
    if (language) return language;
  }
  return stored[EXAMPLES_DEFAULT_KEY] ?? [];
}
