"use client";

/**
 * What a reader sees before a conversation starts: the welcome message and up
 * to three example questions, each with optional versions per language.
 *
 * The first block is the default: written in English, shown to English readers
 * and to anyone whose language has no version below. The versions are stored in
 * `welcomemessage_translations` (lib/welcome-message.ts) and `examples`
 * (lib/agent-examples.ts).
 *
 * Both fields share ONE list of languages: the interface languages, every
 * language already stored on the agent, and any the admin adds here. A language
 * exists in the draft as a key of `translations`; one whose fields are all
 * empty is dropped on save.
 */

import { X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import {
  type AgentExamples,
  EXAMPLES_DEFAULT_KEY,
  EXAMPLES_PER_LANGUAGE,
  EXAMPLE_MAX_LENGTH,
} from "@/lib/agent-examples";
import {
  COMMON_LANGUAGES,
  TRANSLATION_LOCALES,
  contentLanguages,
  languageName,
} from "@/lib/content-languages";
import type { WelcomeTranslations } from "@/lib/welcome-message";

const SLOTS = Array.from({ length: EXAMPLES_PER_LANGUAGE }, (_, index) => index);

/** The question inputs of one language (or of the default). */
function ExampleInputs({
  idPrefix,
  labelledBy,
  questions,
  onChange,
}: {
  idPrefix: string;
  labelledBy: string;
  questions: string[] | undefined;
  onChange: (questions: string[]) => void;
}) {
  const t = useTranslations("agents");

  return (
    <div role="group" aria-labelledby={labelledBy} className="space-y-2">
      {SLOTS.map((slot) => {
        const label = t("editor.chatExperience.exampleQuestion", {
          number: slot + 1,
        });
        return (
          <Input
            key={slot}
            id={`${idPrefix}-${slot + 1}`}
            aria-label={label}
            placeholder={label}
            maxLength={EXAMPLE_MAX_LENGTH}
            value={questions?.[slot] ?? ""}
            onChange={(e) =>
              // Every slot keeps its place while editing; gaps close on save.
              onChange(
                SLOTS.map((index) =>
                  index === slot ? e.target.value : (questions?.[index] ?? ""),
                ),
              )
            }
          />
        );
      })}
    </div>
  );
}

export function WelcomeMessageField({
  value,
  onChange,
  translations,
  onTranslationsChange,
  examples,
  onExamplesChange,
}: {
  value: string | null | undefined;
  onChange: (value: string) => void;
  translations: WelcomeTranslations | undefined;
  onTranslationsChange: (value: WelcomeTranslations) => void;
  examples: AgentExamples | undefined;
  onExamplesChange: (value: AgentExamples) => void;
}) {
  const t = useTranslations("agents");

  const languages = contentLanguages(translations, examples);
  const addable = COMMON_LANGUAGES.filter((code) => !languages.includes(code));

  // After a language is added, continue typing in its first field.
  const [focusLanguage, setFocusLanguage] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (!focusLanguage) return;
    document.getElementById(`agent-welcome-message-${focusLanguage}`)?.focus();
    setFocusLanguage(null);
  }, [focusLanguage]);

  const addLanguage = (code: string) => {
    if (!code || languages.includes(code)) return;
    onTranslationsChange({ ...translations, [code]: "" });
    setFocusLanguage(code);
  };

  const removeLanguage = (code: string) => {
    const { [code]: _text, ...restTranslations } = translations ?? {};
    const { [code]: _questions, ...restExamples } = examples ?? {};
    onTranslationsChange(restTranslations);
    onExamplesChange(restExamples);
  };

  return (
    <div className="space-y-6 rounded-lg border p-4">
      <div className="space-y-2">
        <div className="space-y-0.5">
          <label
            htmlFor="agent-welcome-message"
            className="text-sm font-medium"
          >
            {t("editor.chatExperience.welcomeLabel")}
          </label>
          <p className="text-sm text-muted-foreground">
            {t("editor.chatExperience.welcomeDescription")}
          </p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t("editor.chatExperience.guideHint")}
          </p>
        </div>
        <Textarea
          id="agent-welcome-message"
          rows={3}
          value={value ?? ""}
          onChange={(e) => onChange(e.target.value)}
        />
      </div>

      <div className="space-y-2">
        <div className="space-y-0.5">
          <p id="agent-examples-label" className="text-sm font-medium">
            {t("editor.chatExperience.examplesLabel")}
          </p>
          <p className="text-sm text-muted-foreground">
            {t("editor.chatExperience.examplesDescription")}
          </p>
        </div>
        <ExampleInputs
          idPrefix="agent-examples"
          labelledBy="agent-examples-label"
          questions={examples?.[EXAMPLES_DEFAULT_KEY]}
          onChange={(questions) =>
            onExamplesChange({ ...examples, [EXAMPLES_DEFAULT_KEY]: questions })
          }
        />
      </div>

      <div className="space-y-4">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">
            {t("editor.chatExperience.welcomeTranslationsLabel")}
          </p>
          <p className="text-sm text-muted-foreground">
            {t("editor.chatExperience.welcomeTranslationsDescription")}
          </p>
        </div>

        {languages.map((locale) => {
          const name = languageName(locale);
          const removeLabel = t("editor.chatExperience.removeLanguage", {
            language: name,
          });
          return (
            <div
              key={locale}
              role="group"
              aria-labelledby={`agent-language-${locale}`}
              className="space-y-3 border-t pt-4"
            >
              <div className="flex min-h-8 items-center justify-between gap-2">
                <p
                  id={`agent-language-${locale}`}
                  lang={locale}
                  className="text-sm font-medium"
                >
                  {name}
                </p>
                {/* The interface languages are always offered; emptying their
                    fields is how they are left out. */}
                {TRANSLATION_LOCALES.includes(locale) ? null : (
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon"
                    className="size-8 shrink-0"
                    aria-label={removeLabel}
                    title={removeLabel}
                    onClick={() => removeLanguage(locale)}
                  >
                    <X className="size-4" />
                  </Button>
                )}
              </div>
              <div className="space-y-1.5">
                <label
                  htmlFor={`agent-welcome-message-${locale}`}
                  className="text-sm text-muted-foreground"
                >
                  {t("editor.chatExperience.welcomeLabel")}
                </label>
                <Textarea
                  id={`agent-welcome-message-${locale}`}
                  lang={locale}
                  rows={3}
                  value={translations?.[locale] ?? ""}
                  onChange={(e) =>
                    onTranslationsChange({
                      ...translations,
                      [locale]: e.target.value,
                    })
                  }
                />
              </div>
              <div className="space-y-1.5">
                <p
                  id={`agent-examples-label-${locale}`}
                  className="text-sm text-muted-foreground"
                >
                  {t("editor.chatExperience.examplesLabel")}
                </p>
                <ExampleInputs
                  idPrefix={`agent-examples-${locale}`}
                  labelledBy={`agent-examples-label-${locale}`}
                  questions={examples?.[locale]}
                  onChange={(questions) =>
                    onExamplesChange({ ...examples, [locale]: questions })
                  }
                />
              </div>
            </div>
          );
        })}

        {addable.length > 0 ? (
          <div className="border-t pt-4">
            {/* Always empty: choosing a language adds it and resets the control. */}
            <Select value="" onValueChange={addLanguage}>
              <SelectTrigger
                className="w-full sm:w-64"
                aria-label={t("editor.chatExperience.addLanguage")}
              >
                <SelectValue
                  placeholder={t("editor.chatExperience.addLanguage")}
                />
              </SelectTrigger>
              <SelectContent>
                {addable.map((code) => (
                  <SelectItem key={code} value={code}>
                    <span lang={code}>{languageName(code)}</span>
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
        ) : null}
      </div>
    </div>
  );
}
