import { type Locale, defaultLocale, locales } from "@/i18n/config";

import { TRANSLATION_LOCALES, isLocaleKey } from "./content-languages";

/**
 * An agent's welcome message in more than one language.
 *
 * The message is agent content, not interface text, so the language switcher
 * never touched it: a visitor who chose English still read a German greeting.
 *
 * `welcomemessage` is the DEFAULT. It is written in the interface's default
 * language (English) and shown for that language and for every language that
 * has no version of its own. `welcomemessage_translations` holds the versions
 * for other languages, keyed by locale: `{ "de": "Hallo …", "fr": "Bonjour …" }`.
 *
 * The versions are not limited to the interface languages: other chat surfaces
 * read the same column for languages this interface does not offer, so every
 * stored version has to survive being read and written here.
 */

export { TRANSLATION_LOCALES };

export type WelcomeTranslations = Record<string, string>;

const isLocale = (value: string): value is Locale =>
  (locales as readonly string[]).includes(value);

/**
 * The stored versions as an object. Accepts the object or its JSON string (json
 * columns arrive as either) and keeps the non-empty text of every language.
 */
export function readWelcomeTranslations(raw: unknown): WelcomeTranslations {
  let value = raw;
  if (typeof value === "string") {
    try {
      value = JSON.parse(value);
    } catch {
      return {};
    }
  }
  if (!value || typeof value !== "object" || Array.isArray(value)) return {};
  const result: WelcomeTranslations = {};
  for (const [locale, text] of Object.entries(value)) {
    if (isLocaleKey(locale) && typeof text === "string" && text.trim()) {
      result[locale] = text;
    }
  }
  return result;
}

/** What to store: trimmed, empty versions dropped, null when none is left. */
export function writeWelcomeTranslations(
  translations: WelcomeTranslations | null | undefined,
): WelcomeTranslations | null {
  const result: WelcomeTranslations = {};
  for (const [locale, raw] of Object.entries(translations ?? {})) {
    const text = typeof raw === "string" ? raw.trim() : "";
    if (isLocaleKey(locale) && text) result[locale] = text;
  }
  return Object.keys(result).length > 0 ? result : null;
}

/** The text to show a reader of this interface in `locale`. */
export function resolveWelcomeMessage(
  agent:
    | { welcomemessage?: string | null; welcomemessage_translations?: unknown }
    | null
    | undefined,
  locale: string | null | undefined,
): string {
  const fallback = agent?.welcomemessage ?? "";
  const wanted = (locale ?? "").toLowerCase();
  if (!isLocale(wanted) || wanted === defaultLocale) return fallback;
  return readWelcomeTranslations(agent?.welcomemessage_translations)[wanted] ?? fallback;
}
