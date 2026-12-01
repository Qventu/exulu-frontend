import { describe, expect, it, vi } from "vitest";
import { loadChunkSourceDocument, namedSourceKey, sourceDocumentKind } from "./chunk-source-document";

const key = "files/user_3/manual.pdf";

describe("namedSourceKey", () => {
  it("prefers pdf, then document, and ignores anything else", () => {
    expect(namedSourceKey({ pdf: key, document: "x" })).toBe(key);
    expect(namedSourceKey({ document: "files/a.png" })).toBe("files/a.png");
    expect(namedSourceKey({ page: 2 })).toBeNull();
    expect(namedSourceKey(null)).toBeNull();
  });
});

describe("sourceDocumentKind", () => {
  it("tells pdfs, images and other files apart", () => {
    expect(sourceDocumentKind("Manual.PDF")).toBe("pdf");
    expect(sourceDocumentKind("drawing.jpeg")).toBe("image");
    expect(sourceDocumentKind("sheet.xlsx")).toBe("file");
  });
});

describe("loadChunkSourceDocument", () => {
  it("asks nobody when the chunk names no original", async () => {
    const byItemAccess = vi.fn();
    const presign = vi.fn();
    expect(await loadChunkSourceDocument({ metadata: {}, byItemAccess, presign })).toEqual({ state: "none" });
    expect(byItemAccess).not.toHaveBeenCalled();
    expect(presign).not.toHaveBeenCalled();
  });

  it("uses the URL the backend grants by item access, without the generic route", async () => {
    const presign = vi.fn();
    const result = await loadChunkSourceDocument({
      metadata: { pdf: key, page: "3" },
      byItemAccess: async () => ({ url: "https://signed", filename: "manual.pdf", page: 3 }),
      presign,
    });
    expect(result).toEqual({ state: "ok", url: "https://signed", page: 3, kind: "pdf" });
    expect(presign).not.toHaveBeenCalled();
  });

  it("reports the original as unavailable when the backend grants none", async () => {
    const presign = vi.fn();
    expect(
      await loadChunkSourceDocument({ metadata: { pdf: key }, byItemAccess: async () => null, presign }),
    ).toEqual({ state: "unavailable" });
    expect(presign).not.toHaveBeenCalled();
  });

  it("falls back to the generic route when the backend does not know the query", async () => {
    const result = await loadChunkSourceDocument({
      metadata: { pdf: key },
      byItemAccess: async () => {
        throw new Error("Cannot query field");
      },
      presign: async () => "https://legacy",
    });
    expect(result).toEqual({ state: "ok", url: "https://legacy", page: 1, kind: "pdf" });
  });

  it("is unavailable, not silent, when the fallback is refused too", async () => {
    const result = await loadChunkSourceDocument({
      metadata: { pdf: key },
      byItemAccess: async () => {
        throw new Error("Cannot query field");
      },
      presign: async () => {
        throw new Error("405");
      },
    });
    expect(result).toEqual({ state: "unavailable" });
  });
});
