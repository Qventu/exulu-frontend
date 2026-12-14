/**
 * Formats an energy range given in Wh as one string with a single unit:
 * kWh when the high end is at least 1000 Wh, otherwise Wh. Each number keeps
 * at most two decimals below 10, one below 100, none from 100 up.
 */
function digitsFor(value: number): number {
  if (value < 10) return 2;
  if (value < 100) return 1;
  return 0;
}

export function formatEnergyRange(lowWh: number, highWh: number, locale: string): string {
  const clean = (n: number) => (Number.isFinite(n) && n > 0 ? n : 0);
  const low = clean(lowWh);
  const high = clean(highWh);
  const kwh = high >= 1000;
  const scale = kwh ? 1000 : 1;
  const fmt = (n: number) =>
    new Intl.NumberFormat(locale, { maximumFractionDigits: digitsFor(n / scale) }).format(
      n / scale,
    );
  return `${fmt(low)}–${fmt(high)} ${kwh ? "kWh" : "Wh"}`;
}
