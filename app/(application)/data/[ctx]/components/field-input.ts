import { canonicalizeDecimalInput } from "@/lib/decimal";

/**
 * Pick the context fields' values from a draft for the update mutation.
 * Decimal fields are canonicalised (canonical string or null); every other
 * type is passed through untouched.
 */
export function buildFieldInput(
  fields: { name: string; type: string }[],
  draft: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = draft[f.name];
    out[f.name] =
      f.type === "decimal"
        ? v == null
          ? null
          : canonicalizeDecimalInput(String(v))
        : v;
  }
  return out;
}
