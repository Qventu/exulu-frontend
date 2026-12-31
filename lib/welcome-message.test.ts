import { describe, expect, it } from "vitest";

import {
  TRANSLATION_LOCALES,
  readWelcomeTranslations,
  resolveWelcomeMessage,
  writeWelcomeTranslations,
} from "./welcome-message";

const agent = {
  welcomemessage: "Hello, I am Newton.",
  welcomemessage_translations: { de: "Hallo, ich bin Newton." },
};

describe("resolveWelcomeMessage", () => {
  it("shows the default to an English reader", () => {
    expect(resolveWelcomeMessage(agent, "en")).toBe("Hello, I am Newton.");
  });

  it("shows the reader's own language when a version was written", () => {
    expect(resolveWelcomeMessage(agent, "de")).toBe("Hallo, ich bin Newton.");
    expect(resolveWelcomeMessage(agent, "DE")).toBe("Hallo, ich bin Newton.");
  });

  it("falls back to the default when there is no version", () => {
    const plain = { welcomemessage: "Hello" };
    expect(resolveWelcomeMessage(plain, "de")).toBe("Hello");
    expect(resolveWelcomeMessage({ ...plain, welcomemessage_translations: null }, "de")).toBe("Hello");
    expect(resolveWelcomeMessage({ ...plain, welcomemessage_translations: { de: "  " } }, "de")).toBe("Hello");
  });

  it("leaves an agent without versions exactly as it was, in every language", () => {
    const legacy = { welcomemessage: "## Hallo 👋\n\nWie kann ich helfen?" };
    for (const locale of ["en", "de", "fr", null, undefined]) {
      expect(resolveWelcomeMessage(legacy, locale)).toBe(legacy.welcomemessage);
    }
  });

  it("reads versions that arrive as a JSON string", () => {
    expect(
      resolveWelcomeMessage(
        { welcomemessage: "Hello", welcomemessage_translations: '{"de":"Hallo"}' },
        "de",
      ),
    ).toBe("Hallo");
  });

  it("never lets a stored version override the default language", () => {
    // The default IS the English text; an "en" entry in the column is ignored
    // so there is exactly one place to edit it.
    expect(
      resolveWelcomeMessage(
        { welcomemessage: "Hello", welcomemessage_translations: { en: "Other" } },
        "en",
      ),
    ).toBe("Hello");
  });

  it("uses the default for an unknown locale and survives broken data", () => {
    expect(resolveWelcomeMessage(agent, "klingon")).toBe("Hello, I am Newton.");
    for (const broken of ["not json", 7, ["de"], "[1]"]) {
      expect(
        resolveWelcomeMessage({ welcomemessage: "Hello", welcomemessage_translations: broken }, "de"),
      ).toBe("Hello");
    }
  });

  it("is empty for a missing agent or message", () => {
    expect(resolveWelcomeMessage(null, "en")).toBe("");
    expect(resolveWelcomeMessage({}, "de")).toBe("");
  });
});

describe("read / write", () => {
  it("offers a version for every interface language except the default", () => {
    expect(TRANSLATION_LOCALES).toEqual(["de"]);
  });

  it("stores trimmed text and drops empty versions", () => {
    expect(writeWelcomeTranslations({ de: "  Hallo  " })).toEqual({ de: "Hallo" });
  });

  it("stores null rather than an empty object when nothing is written", () => {
    expect(writeWelcomeTranslations({ de: "   " })).toBeNull();
    expect(writeWelcomeTranslations({})).toBeNull();
    expect(writeWelcomeTranslations(null)).toBeNull();
  });

  it("round-trips", () => {
    const stored = writeWelcomeTranslations({ de: "Hallo" });
    expect(readWelcomeTranslations(stored)).toEqual({ de: "Hallo" });
    expect(readWelcomeTranslations(JSON.stringify(stored))).toEqual({ de: "Hallo" });
  });

  it("keeps the versions of languages the interface does not offer", () => {
    // Other chat surfaces read this column in their own languages; the editor
    // must hand every one of them back on save.
    const stored = { de: "Hallo", fr: "Bonjour", it: "Ciao" };
    expect(readWelcomeTranslations(stored)).toEqual(stored);
    expect(writeWelcomeTranslations(readWelcomeTranslations(stored))).toEqual(stored);
    expect(
      writeWelcomeTranslations(readWelcomeTranslations(JSON.stringify(stored))),
    ).toEqual(stored);
  });

  it("keeps regional versions and their spelling", () => {
    expect(readWelcomeTranslations({ "de-CH": "Grüezi" })).toEqual({ "de-CH": "Grüezi" });
    expect(writeWelcomeTranslations({ "de-CH": " Grüezi " })).toEqual({ "de-CH": "Grüezi" });
  });

  it("drops keys that are not a language and values that are not text", () => {
    expect(
      readWelcomeTranslations({ de: "Hallo", "not a locale": "x", DE: "x", fr: 7, it: null, cs: "  " }),
    ).toEqual({ de: "Hallo" });
    expect(writeWelcomeTranslations({ de: "Hallo", "": "x", "x": "y" })).toEqual({ de: "Hallo" });
  });

  it("drops only the emptied language on write", () => {
    expect(writeWelcomeTranslations({ de: "Hallo", fr: "", it: "Ciao" })).toEqual({
      de: "Hallo",
      it: "Ciao",
    });
  });
});

describe("resolveWelcomeMessage with versions for further languages", () => {
  const stored = {
    welcomemessage: "Hello",
    welcomemessage_translations: { de: "Hallo", fr: "Bonjour" },
  };

  it("still answers interface languages only", () => {
    expect(resolveWelcomeMessage(stored, "en")).toBe("Hello");
    expect(resolveWelcomeMessage(stored, "de")).toBe("Hallo");
    // French is not an interface language: this app's own chat shows the default.
    expect(resolveWelcomeMessage(stored, "fr")).toBe("Hello");
  });
});
