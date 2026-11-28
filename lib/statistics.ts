/**
 * The generated `<table>Statistics` queries return `{ group, value }` where
 * `value` is a string (an integer count by default, an exact decimal in the
 * sum/average modes). This is the single conversion point to a number, so
 * totals never concatenate strings.
 */
export function statValue(row: { value?: string | null } | null | undefined): number {
  const n = Number(row?.value);
  return row?.value == null || row.value === "" || !Number.isFinite(n) ? 0 : n;
}
