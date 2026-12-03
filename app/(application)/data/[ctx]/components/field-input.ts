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

type CreateField = {
  name: string;
  type: string;
  editable?: boolean;
  calculated?: boolean;
};

/** Decimal draft text to its canonical string; null means "not set". */
function createDecimal(v: unknown): string | null {
  return v == null ? null : canonicalizeDecimalInput(String(v));
}

/**
 * Custom-field input for the new-item dialog: skips non-editable and
 * calculated fields and unset keys. A decimal that canonicalises to null is
 * "not set" and its key is omitted. Other types pass through untouched.
 */
export function buildCreateFieldInput(
  fields: CreateField[],
  draft: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    if (f.editable === false || f.calculated) continue;
    const v = draft[f.name];
    if (v === undefined) continue;
    if (f.type === "decimal") {
      const d = createDecimal(v);
      if (d !== null) out[f.name] = d;
    } else {
      out[f.name] = v;
    }
  }
  return out;
}

/**
 * Custom-field input for the items selection modal: skips non-editable
 * fields and undefined/null/"" values; decimals are canonicalised and omitted
 * when they canonicalise to null. Other types pass through untouched.
 */
export function buildModalCreateFieldInput(
  fields: CreateField[],
  draft: Record<string, unknown>,
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const f of fields) {
    const v = draft[f.name];
    if (f.editable === false || v === undefined || v === null || v === "") {
      continue;
    }
    if (f.type === "decimal") {
      const d = createDecimal(v);
      if (d !== null) out[f.name] = d;
    } else {
      out[f.name] = v;
    }
  }
  return out;
}
