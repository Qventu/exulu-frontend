/**
 * Running one change over many artifacts: a few requests at a time, every
 * failure counted and none of them stopping the rest. Pure apart from the
 * work function it is handed — bulk.test.ts drives it without a backend.
 */

import type { ArtifactListItem } from "./items";

export const BULK_CONCURRENCY = 4;

export interface BulkFailure {
  name: string;
  message: string;
}

export interface BulkResult {
  /** How many rows were selected, manageable or not — the "m" of "n of m changed". */
  selected: number;
  /** The names that changed, in the order they were given. */
  changed: string[];
  failed: BulkFailure[];
  /** Selected rows the viewer may not manage: never sent, never counted as failures. */
  skipped: number;
}

/** Only what the viewer may manage is ever acted on. */
export function manageable<T extends Pick<ArtifactListItem, "canManage">>(items: readonly T[]): T[] {
  return items.filter((item) => item.canManage);
}

/**
 * `work` for every manageable item, at most `concurrency` at a time. A
 * rejection is recorded and the queue goes on; the promise itself never
 * rejects. A `work` that resolves `false` reports "nothing to do". No refetch here — the caller does one when everything settled.
 */
export async function runBulk<T extends Pick<ArtifactListItem, "name" | "canManage">>(
  items: readonly T[],
  work: (item: T) => unknown,
  concurrency: number = BULK_CONCURRENCY,
): Promise<BulkResult> {
  const targets = manageable(items);
  const ok = new Set<string>();
  const failed: BulkFailure[] = [];
  let next = 0;

  const worker = async () => {
    while (next < targets.length) {
      const item = targets[next++]!;
      try {
        // `false` = this row needed no change (it already has the tag, it
        // already sits in that collection): no request was made, so it is
        // neither a change nor a failure.
        if ((await work(item)) !== false) ok.add(item.name);
      } catch (err) {
        failed.push({ name: item.name, message: err instanceof Error ? err.message : String(err) });
      }
    }
  };
  await Promise.all(Array.from({ length: Math.max(1, Math.min(concurrency, targets.length)) }, worker));

  return {
    selected: items.length,
    changed: targets.filter((item) => ok.has(item.name)).map((item) => item.name),
    failed,
    skipped: items.length - targets.length,
  };
}

const normalize = (tag: string) => tag.trim().toLowerCase();

/** The tag list after adding: lower-cased, trimmed, no duplicates, existing order kept. */
export function withTags(current: readonly string[], add: readonly string[]): string[] {
  const out: string[] = [];
  for (const tag of [...current, ...add].map(normalize)) if (tag && !out.includes(tag)) out.push(tag);
  return out;
}

export function withoutTags(current: readonly string[], remove: readonly string[]): string[] {
  const gone = new Set(remove.map(normalize));
  return current.filter((tag) => !gone.has(normalize(tag)));
}

const sameTags = (a: readonly string[], b: readonly string[]) => a.length === b.length && a.every((tag, i) => tag === b[i]);

/** Whether adding / removing changes anything for this row — a row that already has (or lacks) the tags needs no request. */
export function tagsChange(current: readonly string[], next: readonly string[]): boolean {
  return !sameTags(current, next);
}
