import { describe, expect, it } from "vitest";

import { artifactType, displayFilename, extensionOf, contentTypeFor } from "./artifact-type";

describe("artifactType", () => {
  it("reads the kind from the extension first", () => {
    expect(artifactType("tender-cockpit/index.html").kind).toBe("app");
    expect(artifactType("report.PDF").kind).toBe("pdf");
    expect(artifactType("deck.pptx").kind).toBe("slides");
    expect(artifactType("numbers.xlsx").kind).toBe("sheet");
    expect(artifactType("notes.docx").kind).toBe("document");
    expect(artifactType("chart.png").kind).toBe("image");
    expect(artifactType("readme.md").kind).toBe("text");
    expect(artifactType("export.json").kind).toBe("data");
  });

  it("falls back to the content type, then to file", () => {
    expect(artifactType("download", "application/pdf").kind).toBe("pdf");
    expect(artifactType("download", "application/vnd.openxmlformats-officedocument.presentationml.presentation").kind).toBe("slides");
    expect(artifactType("download", "text/csv").kind).toBe("sheet");
    expect(artifactType("download", null).kind).toBe("file");
    expect(artifactType("archive.zip", "application/zip").kind).toBe("file");
  });

  it("names the badge key and whether the viewer shows it inline", () => {
    expect(artifactType("a.html")).toEqual({ kind: "app", fileKind: "app", labelKey: "typeApp", inline: true });
    expect(artifactType("a.pdf").inline).toBe(true);
    expect(artifactType("a.png").inline).toBe(true);
    expect(artifactType("a.pptx").inline).toBe(false);
    expect(artifactType("a.xlsx").labelKey).toBe("typeSheet");
  });

  it("lets the explicit template kind win over the derived type, and keeps what the file is", () => {
    const sheet = artifactType("export.xlsx", null, { kind: "template" });
    expect(sheet).toEqual({ kind: "template", fileKind: "sheet", labelKey: "typeTemplate", inline: false });
    // An HTML or PDF template still renders the way its file does.
    expect(artifactType("letter.pdf", null, { kind: "template" })).toMatchObject({ kind: "template", fileKind: "pdf", inline: true });
    // Anything but "template" is not an override.
    expect(artifactType("export.xlsx", null, { kind: null }).kind).toBe("sheet");
    expect(artifactType("export.xlsx", null, { kind: "something-else" }).kind).toBe("sheet");
  });

  it("derives the same type for the list (content type) and the viewer (is_html)", () => {
    // A share named without an extension: the list knows the content type,
    // the viewer knows only that /meta called it HTML.
    const list = artifactType("report", "text/html");
    const viewer = artifactType("report", undefined, { isHtml: true });
    expect(viewer).toEqual(list);
    expect(viewer.kind).toBe("app");
    // The viewer with a content type and no extension, e.g. a PDF.
    expect(artifactType("download", "application/pdf", { isHtml: false }).kind).toBe("pdf");
    // is_html false changes nothing about an .html file name.
    expect(artifactType("a.html", null, { isHtml: false }).kind).toBe("app");
  });

  it("extracts extensions and display names", () => {
    expect(extensionOf("x/y/z.tar.gz")).toBe("gz");
    expect(extensionOf("noext")).toBe("");
    expect(extensionOf(".hidden")).toBe("");
    expect(displayFilename("users/42/1234-_EXULU_report.pdf")).toBe("report.pdf");
    expect(displayFilename("shared-artifacts/tender-cockpit/index.html")).toBe("index.html");
  });
});

describe("contentTypeFor", () => {
  it("prefers the browser's type when it has one", () => {
    expect(contentTypeFor("deck.pptx", "application/vnd.ms-powerpoint")).toBe("application/vnd.ms-powerpoint");
  });
  it("falls back to the extension when the browser leaves it empty", () => {
    expect(contentTypeFor("notes.md", "")).toBe("text/markdown");
    expect(contentTypeFor("app.html", null)).toBe("text/html");
    expect(contentTypeFor("Report.PDF")).toBe("application/pdf");
  });
  it("ends at an octet stream for unknown extensions", () => {
    expect(contentTypeFor("archive.xyz", "")).toBe("application/octet-stream");
  });
});
