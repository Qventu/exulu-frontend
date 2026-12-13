"use client";

/**
 * The measure controls shared by the admin page and the agent editor. Purely
 * presentational: no data fetching, no saving. The owner passes the values and
 * handles `onChange` (the slider reports on release, not on every drag step).
 */
import { useTranslations } from "next-intl";
import * as React from "react";

import type { MeasureValues } from "@/app/(application)/session-optimization/types";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Slider } from "@/components/ui/slider";

export interface MeasureControlsProps {
  values: MeasureValues;
  capRange: { min: number; max: number; step: number };
  /** May return a promise: the slider shows the dragged value until it settles. */
  onChange(patch: Partial<MeasureValues>): void | Promise<void>;
  disabled?: boolean;
  /** Whole-number percent per measure id, or null: shown at the row end as "-9 %". */
  shares?: Record<string, number | null>;
}

/** 20000 -> "20k", 1500 -> "1.5k", 800 -> "800" (the unit word is translated). */
export function formatTokenAmount(value: number): string {
  if (value < 1000) return String(value);
  return `${Number((value / 1000).toFixed(1))}k`;
}

/** A share at the end of a row: "-9 %" in success green, or "no data yet". */
export function ShareFigure({ percent }: { percent: number | null | undefined }) {
  const t = useTranslations("sessionOptimization");
  if (percent === undefined) return null;
  if (percent === null) {
    return <span className="shrink-0 text-xs text-muted-foreground">{t("noData")}</span>;
  }
  return (
    <span className="shrink-0 text-sm font-medium tabular-nums text-success">
      {percent > 0 ? t("share", { percent }) : t("shareZero")}
    </span>
  );
}

export function MeasureControls({
  values,
  capRange,
  onChange,
  disabled = false,
  shares,
}: MeasureControlsProps) {
  const t = useTranslations("sessionOptimization");
  const uid = React.useId();
  // The value under the thumb while dragging; cleared once the save settles so
  // a failed save falls back to the stored value.
  const [draft, setDraft] = React.useState<number | null>(null);
  const shown = draft ?? values.search_result_cap_tokens;
  const amount = t("tokens", { amount: formatTokenAmount(shown) });

  const dedupeId = `${uid}-dedupe`;
  const capId = `${uid}-cap`;
  const capEnabledId = `${uid}-cap-enabled`;
  const capEnabled = values.search_result_cap_enabled;

  return (
    <div className="space-y-2">
      <h3 className="text-sm font-medium">{t("groups.search")}</h3>
      <div className="divide-y rounded-lg border">
        <div className="flex items-start gap-3 p-3">
          <Checkbox
            id={dedupeId}
            // The shared Checkbox paints with the primary colour (violet here).
            className="mt-0.5 border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background"
            checked={values.dedupe_search_hits}
            disabled={disabled}
            onCheckedChange={(checked) => void onChange({ dedupe_search_hits: checked === true })}
          />
          <div className="min-w-0 flex-1 space-y-0.5">
            <Label htmlFor={dedupeId}>{t("measures.dedupe_search_hits.label")}</Label>
            <p className="text-xs text-muted-foreground">
              {t("measures.dedupe_search_hits.description")}
            </p>
          </div>
          {shares && <ShareFigure percent={shares.dedupe_search_hits ?? null} />}
        </div>

        <div className="space-y-3 p-3">
          <div className="flex items-start gap-3">
            <Checkbox
              id={capEnabledId}
              className="mt-0.5 border-foreground data-[state=checked]:bg-foreground data-[state=checked]:text-background"
              checked={capEnabled}
              disabled={disabled}
              onCheckedChange={(checked) =>
                void onChange({ search_result_cap_enabled: checked === true })
              }
            />
            <div className="min-w-0 flex-1 space-y-0.5">
              <Label htmlFor={capEnabledId}>
                {t("measures.search_result_cap.enable")}
              </Label>
              <p className="text-xs text-muted-foreground">
                {t("measures.search_result_cap.description")}
              </p>
              <p className="text-xs text-warning">
                {t("measures.search_result_cap.warning")}
              </p>
            </div>
            {capEnabled && shares && (
              <ShareFigure percent={shares.search_result_cap ?? null} />
            )}
          </div>
          <div
            className={`flex items-center gap-3 pl-7 sm:max-w-sm ${capEnabled ? "" : "opacity-50"}`}
          >
            <span id={capId} className="sr-only">
              {t("measures.search_result_cap.label")}
            </span>
            <Slider
              min={capRange.min}
              max={capRange.max}
              step={capRange.step}
              value={[shown]}
              disabled={disabled || !capEnabled}
              // Same reason: neutral track and thumb instead of primary.
              className="[&>span:first-child]:bg-muted [&>span:first-child>span]:bg-foreground [&_[role=slider]]:border-foreground"
              thumbProps={[{ "aria-labelledby": capId, "aria-valuetext": amount }]}
              onValueChange={([next]) => setDraft(next)}
              onValueCommit={([next]) => {
                // A rejecting owner is the owner's to report; never leave it unhandled.
                void Promise.resolve(onChange({ search_result_cap_tokens: next })).then(
                  () => setDraft(null),
                  () => setDraft(null),
                );
              }}
            />
            <span className="w-24 shrink-0 text-right text-sm tabular-nums">{amount}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
