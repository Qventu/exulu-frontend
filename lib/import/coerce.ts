import type { ImportCell, ImportField } from "@/lib/import/types";
import { extractS3KeyFromUrl } from "@/lib/s3/extract-key";

const TEXTUAL = new Set(["text", "longText", "shortText", "markdown", "code"]);

const err = (
  raw: string,
  code: string,
  params?: Record<string, string>,
): ImportCell => ({
  raw,
  value: null,
  error: { code, params },
});

/** Coerce a raw string to the field's value type. Never throws. */
export function coerceValue(field: ImportField, raw: string): ImportCell {
  const trimmed = raw.trim();
  if (trimmed === "") {
    return { raw, value: TEXTUAL.has(field.type) ? "" : null };
  }
  switch (field.type) {
    case "number":
    case "decimal": {
      const hasComma = trimmed.includes(",");
      const hasDot = trimmed.includes(".");
      if (hasComma && hasDot) return err(raw, "number");
      let candidate = trimmed;
      if (hasComma) {
        const parts = trimmed.split(",");
        // A single comma with 1-2 decimals is an unambiguous decimal comma
        // (German CSV exports); "1,500" is indistinguishable from a
        // thousands separator, so it is rejected rather than guessed.
        if (parts.length !== 2 || parts[1].length === 3)
          return err(raw, "numberAmbiguous");
        candidate = parts.join(".");
      }
      if (field.type === "decimal") {
        // Exact: validate and canonicalise as a string, never via Number.
        const m = /^(-?)(\d{1,16})(?:\.(\d{1,4}))?$/.exec(candidate);
        if (!m) return err(raw, "number");
        const intDigits = m[2].replace(/^0+(?=\d)/, "");
        const frac = (m[3] ?? "").replace(/0+$/, "");
        const isZero = /^0*$/.test(intDigits + frac);
        const sign = m[1] && !isZero ? "-" : "";
        return {
          raw,
          value: `${sign}${intDigits}${frac ? `.${frac}` : ""}`,
        };
      }
      const n = Number(candidate);
      if (!Number.isFinite(n)) return err(raw, "number");
      return { raw, value: n };
    }
    case "boolean": {
      const v = trimmed.toLowerCase();
      if (["true", "yes", "ja", "1"].includes(v)) return { raw, value: true };
      if (["false", "no", "nein", "0"].includes(v))
        return { raw, value: false };
      return err(raw, "boolean");
    }
    case "enum": {
      const match = (field.enumValues ?? []).find(
        (e) => e.toLowerCase() === trimmed.toLowerCase(),
      );
      if (!match)
        return err(raw, "enum", {
          values: (field.enumValues ?? []).join(", "),
        });
      return { raw, value: match };
    }
    case "date": {
      if (/^\d{4}-\d{2}-\d{2}(T[\d:.]+(Z|[+-]\d{2}:?\d{2})?)?$/.test(trimmed)) {
        return Number.isNaN(Date.parse(trimmed))
          ? err(raw, "date")
          : { raw, value: trimmed };
      }
      if (trimmed.includes("/")) return err(raw, "date");
      return Number.isNaN(Date.parse(trimmed))
        ? err(raw, "date")
        : { raw, value: new Date(trimmed).toISOString() };
    }
    case "json": {
      try {
        JSON.parse(trimmed);
        return { raw, value: trimmed };
      } catch {
        return err(raw, "json");
      }
    }
    case "uuid": {
      return /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(
        trimmed,
      )
        ? { raw, value: trimmed }
        : err(raw, "uuid");
    }
    case "file": {
      // v1.1: file cells reference this instance's storage — a URL (presigned
      // links included) or a raw bucket/key. Never a local filename.
      if (/^https?:\/\//i.test(trimmed)) {
        const key = extractS3KeyFromUrl(trimmed);
        return key.includes("/") ? { raw, value: key } : err(raw, "fileUrl");
      }
      if (trimmed.includes("/")) return { raw, value: trimmed };
      return err(raw, "fileUrl");
    }
    default:
      return { raw, value: raw };
  }
}
