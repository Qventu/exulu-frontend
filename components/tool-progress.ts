/**
 * Generic tool progress. A tool's generator `execute` may yield
 * `{ status: "progress", label?, done?, total? }` (backend `toolProgress`)
 * while it works; the AI SDK delivers each as a preliminary output. Pure
 * helpers, shared by the tool card and the grouping rules.
 */

export interface ToolProgressState {
  label: string | null;
  /** Both set: a determinate bar. */
  done: number | null;
  total: number | null;
}

const KEYS = new Set(["status", "label", "done", "total"]);

const count = (v: unknown): number | null =>
  typeof v === "number" && Number.isFinite(v) && v >= 0 ? v : null;

/** The progress a part currently shows, or null when it shows none. */
export const readToolProgress = (part: unknown): ToolProgressState | null => {
  const p = part as { state?: unknown; preliminary?: unknown; output?: unknown } | null;
  if (!p || p.state !== "output-available" || p.preliminary !== true) return null;
  let out = p.output;
  if (typeof out === "string") {
    try {
      out = JSON.parse(out);
    } catch {
      return null;
    }
  }
  if (!out || typeof out !== "object" || Array.isArray(out)) return null;
  const o = out as Record<string, unknown>;
  if (o.status !== "progress") return null;
  if (!Object.keys(o).every((k) => KEYS.has(k))) return null;
  const total = count(o.total);
  const done = count(o.done);
  const determinate = total !== null && total > 0 && done !== null;
  return {
    label: typeof o.label === "string" && o.label.trim() ? o.label.trim() : null,
    done: determinate ? Math.min(done, total) : null,
    total: determinate ? total : null,
  };
};

export const isToolProgressPart = (part: unknown): boolean => readToolProgress(part) !== null;
