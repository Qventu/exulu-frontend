import { defaultLocale, locales } from "@/i18n/config";

/**
 * The languages agent CONTENT can be written in (welcome message, example
 * questions). Not the same set as the interface languages: an agent is also
 * read outside this app, by chat surfaces in languages the interface itself
 * does not offer, so any locale-shaped key is a valid language version.
 */

/** A locale code as stored in a language-keyed column: `de`, `fr`, `de-CH`. */
const LOCALE_KEY = /^[a-z]{2,3}(-[A-Za-z0-9]{2,8})?$/;

export const isLocaleKey = (value: string): boolean => LOCALE_KEY.test(value);

/** The interface languages a version is always offered for: all but the default. */
export const TRANSLATION_LOCALES: readonly string[] = locales.filter(
  (locale) => locale !== defaultLocale,
);

/** Languages offered by the "add language" control. */
export const COMMON_LANGUAGES: readonly string[] = [
  "de", "fr", "it", "es", "pt", "nl", "pl", "cs", "sk", "da",
  "sv", "nb", "fi", "hu", "sl", "hr", "ro", "tr", "ja", "zh",
];

/**
 * A language in its own name ("Deutsch", "Français"), so the label reads the
 * same in any interface language. Falls back to the code.
 */
export function languageName(code: string): string {
  try {
    const name = new Intl.DisplayNames([code], { type: "language" }).of(code);
    if (!name || name === code) return code;
    return name.charAt(0).toLocaleUpperCase(code) + name.slice(1);
  } catch {
    return code;
  }
}

/**
 * The languages to show version fields for: the interface languages first,
 * then every further language one of the language-keyed objects already has,
 * in the order they were added.
 */
export function contentLanguages(
  ...stored: Array<Record<string, unknown> | null | undefined>
): string[] {
  const result = [...TRANSLATION_LOCALES];
  for (const versions of stored) {
    for (const key of Object.keys(versions ?? {})) {
      if (isLocaleKey(key) && !result.includes(key)) result.push(key);
    }
  }
  return result;
}
