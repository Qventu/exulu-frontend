"use client";

/**
 * SidekickStart — the Sidekick's model and language choice.
 *
 * Rendered by the panel inside the shared SessionScreen, just above the
 * composer (`aboveComposer`), so it works on the screen's one controller:
 *
 * - Before the first message of a conversation it is a short start card;
 *   afterwards it shrinks to one row, so both choices stay reachable without
 *   leaving the panel (the header's "Model…" menu reaches the same override).
 * - The model goes through the controller's existing model override (the
 *   `X-Exulu-Model-Override` header). The instance's recommended model
 *   (`config.sidekick.recommendedModel`) shows as selected while nothing else
 *   is chosen, and is labelled "Recommended" whichever is selected; the
 *   backend uses it when no override is sent. Without one nothing is
 *   preselected and the panel's `modelRequired` keeps the composer from
 *   sending until a model is chosen.
 * - The user's last choice is remembered per user (localStorage, inside
 *   try/catch like the provider's other keys) and applied to every fresh
 *   controller, so a returning user is not asked again. Once the model list
 *   has loaded, a remembered model that is no longer in it is dropped and
 *   forgotten, so it cannot keep overriding the recommended one.
 * - The language goes through the provider's `setLanguage`; it starts as the
 *   UI locale and is sent with every message either way.
 */

import { useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import * as React from "react";

import { AgentModelSelector } from "@/components/widgets/agent-model-selector";
import { GET_AGENT_LITELLM_CATALOG } from "@/app/(application)/agents/queries";
import { CHAT_COLUMN } from "@/app/(application)/chat/components/chat-shell";
import type { ChatSessionController } from "@/app/(application)/chat/hooks";
import { ConfigContext } from "@/components/shell/config-context";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { locales } from "@/i18n/config";
import { cn } from "@/lib/utils";

import {
  modelKey,
  readStorage,
  useSidekickInternals,
  writeStorage,
} from "./sidekick-provider";
import { WaitingNotice } from "./waiting-notice";

export function SidekickStart({
  controller,
}: {
  controller: ChatSessionController;
}) {
  const t = useTranslations("sidekick");
  const config = React.useContext(ConfigContext);
  const recommendedModel = config?.sidekick?.recommendedModel || null;
  const { language, setLanguage, userKey } = useSidekickInternals();
  const { modelOverride, setModelOverride, modelMissing } = controller;
  const started = controller.messages.length > 0;

  // --- the remembered model ---------------------------------------------------
  // On the first run for this controller: apply the stored choice to a fresh
  // controller. After that: store every change (a cleared override removes
  // it). Compared with the previous value so Strict Mode's second effect run
  // does not overwrite the stored choice with the fresh controller's null.
  const key = modelKey(userKey);
  const previousRef = React.useRef<string | null | undefined>(undefined);
  // The remembered model applied to this controller, until the model list
  // has confirmed it.
  const unconfirmedRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    if (previousRef.current === undefined) {
      previousRef.current = modelOverride;
      const stored = readStorage(key);
      if (stored && !modelOverride) {
        unconfirmedRef.current = stored;
        setModelOverride(stored);
      }
      return;
    }
    if (previousRef.current === modelOverride) return;
    previousRef.current = modelOverride;
    writeStorage(key, modelOverride);
  }, [key, modelOverride, setModelOverride]);

  // The same list (and Apollo cache entry) the picker below shows.
  const catalog = useQuery(GET_AGENT_LITELLM_CATALOG, {
    fetchPolicy: "cache-and-network",
  });
  const catalogItems = catalog.data?.litellmCatalog as
    | Array<{ model_name?: string | null }>
    | undefined;
  React.useEffect(() => {
    const remembered = unconfirmedRef.current;
    // Not applied to the controller yet (it lands on the next render).
    if (!remembered || !Array.isArray(catalogItems) || !modelOverride) return;
    unconfirmedRef.current = null;
    if (modelOverride !== remembered) return; // already changed by the user
    if (catalogItems.some((m) => m?.model_name === remembered)) return;
    writeStorage(key, null);
    setModelOverride(null);
  }, [catalogItems, key, modelOverride, setModelOverride]);

  const modelId = React.useId();
  const languageId = React.useId();
  const titleId = React.useId();

  const languageName = (code: string) =>
    (locales as readonly string[]).includes(code)
      ? t(`languages.${code as (typeof locales)[number]}`)
      : code;

  const fields = (
    <div className={cn("grid gap-2", started ? "grid-cols-2" : "gap-3")}>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label
          htmlFor={modelId}
          className={started ? "sr-only" : "text-xs text-muted-foreground"}
        >
          {t("modelLabel")}
        </Label>
        <AgentModelSelector
          triggerId={modelId}
          value={modelOverride ?? recommendedModel ?? undefined}
          onSelect={(id) => setModelOverride(id || null)}
          recommendedId={recommendedModel}
          recommendedLabel={t("recommended")}
        />
      </div>
      <div className="flex min-w-0 flex-col gap-1.5">
        <Label
          htmlFor={languageId}
          className={started ? "sr-only" : "text-xs text-muted-foreground"}
        >
          {t("languageLabel")}
        </Label>
        <Select value={language} onValueChange={setLanguage}>
          <SelectTrigger id={languageId}>
            <SelectValue>{languageName(language)}</SelectValue>
          </SelectTrigger>
          <SelectContent>
            {locales.map((code) => (
              <SelectItem key={code} value={code}>
                {languageName(code)}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
      </div>
    </div>
  );

  return (
    // Positioned on purpose (`relative z-10`), like the composer's card: with
    // no messages the message column's scroll container sits below its empty
    // state and overflows the column's box. That box is positioned, so its
    // overflow paints over anything unpositioned beneath it and swallowed
    // every click on these two controls.
    <div
      data-slot="sidekick-start"
      className={`${CHAT_COLUMN} relative z-10 shrink-0 pb-2`}
    >
      {started ? (
        fields
      ) : (
        <section
          aria-labelledby={titleId}
          className="flex flex-col gap-3 rounded-lg border bg-card p-3"
        >
          <div className="flex flex-col gap-1">
            <h2 id={titleId} className="text-sm font-medium">
              {t("startTitle")}
            </h2>
            <p className="text-xs text-muted-foreground">
              {t("startDescription")}
            </p>
          </div>
          {fields}
          {/* A connector that waits for this super admin; the button fills the composer, the person sends. */}
          <WaitingNotice onAsk={(text) => controller.seedInput(text)} />
          {modelMissing ? (
            <p className="text-xs text-muted-foreground">
              {t("modelMissingHint")}
            </p>
          ) : null}
        </section>
      )}
    </div>
  );
}

/** Stable identity for SessionScreen's `aboveComposer` (it is memoized). */
export const renderSidekickStart = (controller: ChatSessionController) => (
  <SidekickStart controller={controller} />
);
