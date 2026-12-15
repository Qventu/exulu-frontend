/**
 * Formats an energy range given in Wh as one string with a single unit.
 * Each number keeps at most two decimals below 10, one below 100, none from
 * 100 up. The range never collapses to one number or to "0–0". Rules, in
 * this order (low and high are swapped first if low is above high):
 *
 * 1. If the high value is above 0 and below 0.05 Wh (it would print as 0),
 *    the result is the "less than" form `< 0.1 Wh`.
 * 2. Otherwise the unit is chosen after rounding (kWh when the rounded high
 *    value reaches 1000 Wh, else Wh) and both numbers are formatted as
 *    above. If they print identically, one decimal at a time is added (up
 *    to 3 more) until they differ, e.g. (995, 1004) -> `0.995–1.004 kWh`.
 * 3. If they still print identically, the result is the "less than" form of
 *    the high value at 3 decimals.
 *
 * Returns `null` when there is nothing to show (the cleaned high value is 0,
 * or an input is not finite), so callers render nothing.
 *
 * `lessThan` tells the caller which form was returned, so it can pick the
 * matching sentence.
 */
export interface FormattedEnergyRange {
  text: string;
  lessThan: boolean;
}

function digitsFor(value: number): number {
  if (value < 10) return 2;
  if (value < 100) return 1;
  return 0;
}

export function formatEnergyRange(
  lowWh: number,
  highWh: number,
  locale: string,
): FormattedEnergyRange | null {
  const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  let low = clean(lowWh);
  let high = clean(highWh);
  if (low > high) [low, high] = [high, low];
  if (!Number.isFinite(lowWh) || !Number.isFinite(highWh) || high <= 0)
    return null;

  const number = (n: number, digits: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digits }).format(n);

  if (high > 0 && high < 0.05) {
    return { text: `< ${number(0.1, 1)} Wh`, lessThan: true };
  }

  const rounded = Number(high.toFixed(digitsFor(high)));
  const kwh = rounded >= 1000;
  const scale = kwh ? 1000 : 1;
  const unit = kwh ? "kWh" : "Wh";
  const l = low / scale;
  const h = high / scale;

  for (let extra = 0; extra <= 3; extra++) {
    const a = number(l, digitsFor(l) + extra);
    const b = number(h, digitsFor(h) + extra);
    if (a !== b) return { text: `${a}–${b} ${unit}`, lessThan: false };
  }
  return { text: `< ${number(h, 3)} ${unit}`, lessThan: true };
}
