/**
 * Exact decimal helpers. A decimal is always a canonical string outside the
 * database (optional "-", up to 16 integer digits, optionally "." and 1-4
 * decimals); it is never converted through Number/parseFloat.
 */
const MAX_INT_DIGITS = 16;
const MAX_DECIMALS = 4;

const INPUT_RE = new RegExp(`^-?\\d{0,${MAX_INT_DIGITS}}(\\.\\d{0,${MAX_DECIMALS}})?$`);

/** True for a canonical decimal and for in-progress entry ("", "-", "12."). */
export function isValidDecimalInput(raw: string): boolean {
  return INPUT_RE.test(raw);
}

/** Group thousands and keep every decimal the value has, without Number. */
export function formatDecimal(
  value: string | null | undefined,
  locale: string,
): string {
  if (value == null || value === "") return "";
  // A non-canonical stored string must never throw (BigInt would); show it raw.
  if (!/^-?\d+(\.\d+)?$/.test(value)) return value;
  const negative = value.startsWith("-");
  const [intPart, frac] = (negative ? value.slice(1) : value).split(".");
  const fmt = new Intl.NumberFormat(locale, { useGrouping: true });
  let out = fmt.format(BigInt(intPart === "" ? "0" : intPart));
  if (frac !== undefined && frac !== "") {
    const sep =
      fmt.formatToParts(1.1).find((p) => p.type === "decimal")?.value ?? ".";
    out += sep + frac;
  }
  return negative ? `-${out}` : out;
}

/**
 * Canonicalise in-progress input for storage/transport, string-only.
 * Returns null for an empty value ("", "-", ".", "-."), otherwise the
 * canonical form ("12." -> "12", ".5" -> "0.5", "007" -> "7", "-0" -> "0",
 * "1.50" -> "1.5"). Input that is not a valid decimal entry yields null.
 */
export function canonicalizeDecimalInput(raw: string): string | null {
  if (!isValidDecimalInput(raw)) return null;
  const negative = raw.startsWith("-");
  const [intRaw, fracRaw = ""] = (negative ? raw.slice(1) : raw).split(".");
  if (intRaw === "" && fracRaw === "") return null;
  const int = intRaw.replace(/^0+(?=\d)/, "") || "0";
  const frac = fracRaw.replace(/0+$/, "");
  const isZero = /^0*$/.test(int + frac);
  return `${negative && !isZero ? "-" : ""}${int}${frac ? `.${frac}` : ""}`;
}
