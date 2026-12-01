/**
 * The original document behind a cited chunk.
 *
 * The backend decides by item access (`<context>_itemsChunkSourceDocument`):
 * whoever may read the item gets a short-lived URL, wherever the object lies.
 * The generic presign route is only the fallback for a backend that does not
 * know the query yet; it serves a `user_<id>/` upload to its owner alone,
 * which is why a citation used to show the original to the uploader and the
 * extracted text to everyone else.
 */
export type ChunkSourceDocument =
  | { state: "none" }
  | { state: "unavailable" }
  | { state: "ok"; url: string; page: number; kind: "pdf" | "image" | "file" };

const IMAGE = /\.(png|jpe?g|gif|webp|bmp|svg)$/i;

export function sourceDocumentKind(filename: string): "pdf" | "image" | "file" {
  const name = filename.split("?")[0] ?? "";
  if (/\.pdf$/i.test(name)) return "pdf";
  return IMAGE.test(name) ? "image" : "file";
}

/** The stored key the chunk names as its original, if any. */
export function namedSourceKey(metadata: Record<string, unknown> | null | undefined): string | null {
  const pdf = metadata?.pdf;
  if (typeof pdf === "string" && pdf) return pdf;
  const document = metadata?.document;
  return typeof document === "string" && document ? document : null;
}

const pageOf = (value: unknown): number => {
  const page = Number.parseInt(String(value ?? ""), 10);
  return Number.isFinite(page) && page > 0 ? page : 1;
};

export async function loadChunkSourceDocument(deps: {
  metadata: Record<string, unknown> | null | undefined;
  /** Resolves to null when the backend has no readable original for the caller; rejects when it lacks the query. */
  byItemAccess: () => Promise<{ url: string; filename: string; page?: number | null } | null>;
  presign: (key: string) => Promise<string>;
}): Promise<ChunkSourceDocument> {
  const key = namedSourceKey(deps.metadata);
  if (!key) return { state: "none" };
  let answer: Awaited<ReturnType<typeof deps.byItemAccess>>;
  try {
    answer = await deps.byItemAccess();
  } catch {
    try {
      const url = await deps.presign(key);
      if (!url) return { state: "unavailable" };
      return { state: "ok", url, page: pageOf(deps.metadata?.page), kind: sourceDocumentKind(key) };
    } catch {
      return { state: "unavailable" };
    }
  }
  if (!answer?.url) return { state: "unavailable" };
  return {
    state: "ok",
    url: answer.url,
    page: pageOf(answer.page ?? deps.metadata?.page),
    kind: sourceDocumentKind(answer.filename || key),
  };
}
