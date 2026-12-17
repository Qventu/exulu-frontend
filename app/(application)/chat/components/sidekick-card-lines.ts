/**
 * The raw-line fallback shared by the Sidekick's cards (the agent change card
 * and the eval and routine card): a key the card does not know is shown as
 * itself with its value, so nothing in a tool call is approved unseen.
 */

/** Any value as text: strings as they are, everything else as compact JSON. */
export const formatValue = (v: unknown): string => {
  if (typeof v === "string") return v;
  if (v === undefined) return "";
  try {
    return JSON.stringify(v) ?? String(v);
  } catch {
    return String(v);
  }
};

/** Longer raw values are shortened in the row; the whole value stays reachable. */
export const MAX_RAW_VALUE = 160;

/** A raw value as row text; `full` is set when the text was shortened. */
export const rawValue = (value: unknown): { text: string; full?: string } => {
  const full = formatValue(value);
  return full.length > MAX_RAW_VALUE ? { text: `${full.slice(0, MAX_RAW_VALUE)}…`, full } : { text: full };
};
