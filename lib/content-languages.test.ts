import { describe, expect, it } from "vitest";

import {
  COMMON_LANGUAGES,
  contentLanguages,
  isLocaleKey,
  languageName,
} from "./content-languages";

describe("isLocaleKey", () => {
  it("accepts language and regional codes", () => {
    for (const key of ["de", "fr", "fil", "de-CH", "zh-Hant", "es-419"]) {
      expect(isLocaleKey(key)).toBe(true);
    }
  });

  it("rejects everything else", () => {
    for (const key of ["", "d", "DE", "default", "de_CH", "de-", "de-C", " de"]) {
      expect(isLocaleKey(key)).toBe(false);
    }
  });
});

describe("languageName", () => {
  it("names a language in that language", () => {
    expect(languageName("de")).toBe("Deutsch");
    expect(languageName("fr")).toBe("Français");
    expect(languageName("it")).toBe("Italiano");
  });

  it("falls back to the code", () => {
    expect(languageName("not a locale")).toBe("not a locale");
  });

  it("names every language the add control offers", () => {
    for (const code of COMMON_LANGUAGES) {
      expect(isLocaleKey(code)).toBe(true);
      expect(languageName(code)).not.toBe(code);
    }
  });
});

describe("contentLanguages", () => {
  it("offers the interface languages when nothing is stored", () => {
    expect(contentLanguages({}, null, undefined)).toEqual(["de"]);
  });

  it("adds every stored language once, interface languages first", () => {
    expect(
      contentLanguages({ fr: "Bonjour", de: "Hallo" }, { default: [], it: [], fr: [] }),
    ).toEqual(["de", "fr", "it"]);
  });
});
