/* eslint-disable no-restricted-imports --
   The editor section presents the session-optimization feature's settings and
   reuses its hook and types; the owning feature is the single source of both. */
"use client";

/**
 * Session optimization section: per agent, follow the instance setting, opt
 * out, or use own values. Staged in the editor like the other json columns
 * (saved through the save bar). Hidden without the "session-optimization"
 * entitlement.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { useOptimizationSettings } from "@/app/(application)/session-optimization/hooks";
import type { MeasureValues } from "@/app/(application)/session-optimization/types";
import { MeasureControls } from "@/components/session-optimization/measure-controls";
import { ConfigContext } from "@/components/shell/config-context";
import { Label } from "@/components/ui/label";
import { RadioGroup, RadioGroupItem } from "@/components/ui/radio-group";

import type { EditorSectionProps } from "./types";

type Choice = "instance" | "excluded" | "own";

const CHOICES: Choice[] = ["instance", "excluded", "own"];

// Shown (disabled) only while the instance values are still loading.
const PLACEHOLDER_VALUES: MeasureValues = {
  dedupe_search_hits: true,
  search_result_cap_tokens: 20000,
};
const PLACEHOLDER_RANGE = { min: 5000, max: 60000, step: 1000 };

export function SessionOptimizationSection(props: EditorSectionProps) {
  const entitled =
    React.useContext(ConfigContext)?.entitlements?.["session-optimization"] === true;
  // The real section holds hooks (the settings query); an unlicensed editor
  // should not run them.
  if (!entitled) return null;
  return <SessionOptimizationBody {...props} />;
}

function SessionOptimizationBody({ editor }: EditorSectionProps) {
  const t = useTranslations("agents");
  const { data: settings } = useOptimizationSettings();
  const value = editor.sessionOptimization;
  const choice: Choice = value === null ? "instance" : value.mode === "excluded" ? "excluded" : "own";

  const select = (next: string) => {
    if (next === "instance") editor.setSessionOptimization(null);
    else if (next === "excluded") editor.setSessionOptimization({ mode: "excluded" });
    else if (next === "own") editor.setSessionOptimization({ mode: "own", measures: {} });
  };

  let effectKey: string | null = null;
  if (settings) {
    if (choice === "excluded") effectKey = "effectExcluded";
    else if (choice === "own") effectKey = "effectOwn";
    else effectKey = settings.enabled ? "effectInstanceOn" : "effectInstanceOff";
  }

  return (
    <section id="session-optimization" className="scroll-mt-20 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-medium">{t("editor.sections.sessionOptimization")}</h2>
        <p className="text-sm text-muted-foreground">
          {t("editor.sessionOptimization.description")}
        </p>
      </div>

      <RadioGroup value={choice} onValueChange={select} className="gap-3">
        {CHOICES.map((c) => (
          <div key={c} className="flex items-start gap-2">
            <RadioGroupItem
              value={c}
              id={`session-optimization-${c}`}
              // The shared radio paints with the primary colour (violet here).
              className="mt-0.5 border-foreground text-foreground"
            />
            <div>
              <Label htmlFor={`session-optimization-${c}`}>
                {t(`editor.sessionOptimization.${c}.label` as any)}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t(`editor.sessionOptimization.${c}.hint` as any)}
              </p>
            </div>
          </div>
        ))}
      </RadioGroup>

      {effectKey ? (
        <p className="text-sm" data-testid="session-optimization-effect">
          {t(`editor.sessionOptimization.${effectKey}` as any)}
        </p>
      ) : null}

      {value?.mode === "own" ? (
        <MeasureControls
          // Instance values overlaid with this agent's own.
          values={{ ...(settings?.measures ?? PLACEHOLDER_VALUES), ...value.measures }}
          capRange={settings?.capRange ?? PLACEHOLDER_RANGE}
          disabled={!settings}
          onChange={(patch) =>
            editor.setSessionOptimization({
              mode: "own",
              measures: { ...value.measures, ...patch },
            })
          }
        />
      ) : null}
    </section>
  );
}
