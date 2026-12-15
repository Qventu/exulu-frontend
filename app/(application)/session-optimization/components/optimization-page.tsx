"use client";

/**
 * Admin page "Session optimization": the instance switch, the measure values
 * and what they saved over the last 30 days. Each change saves on its own
 * (only that key), then the hook refetches; a failed save shows a toast and
 * the control falls back to the stored value.
 */
import { ChevronDown } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { EmptyState } from "@/components/primitives/empty-state";
import { PageHeader } from "@/components/primitives/page-header";
import { PageShell } from "@/components/primitives/page-shell";
import { ConfigContext } from "@/components/shell/config-context";
import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";
import { Label } from "@/components/ui/label";
import { Skeleton } from "@/components/ui/skeleton";
import { Switch } from "@/components/ui/switch";
import { MeasureControls, ShareFigure } from "@/components/session-optimization/measure-controls";

import { EnergyEstimate } from "./energy-estimate";
import { measureShare, useOptimizationSavings, useOptimizationSettings } from "../hooks";
import type { MeasureValues, OptimizationSettingsPatch } from "../types";

const DAYS = 30;

export function OptimizationPage() {
  const t = useTranslations("sessionOptimization");
  const nav = useTranslations("navigation");
  const entitled = React.useContext(ConfigContext)?.entitlements?.["session-optimization"] === true;
  const { data: settings, loading, save } = useOptimizationSettings();
  const { data: savings } = useOptimizationSavings({ days: DAYS });
  // Count in-flight saves: overlapping saves must not re-enable the controls early.
  const [inFlight, setInFlight] = React.useState(0);
  const pending = inFlight > 0;

  const run = async (patch: OptimizationSettingsPatch) => {
    setInFlight((n) => n + 1);
    try {
      await save(patch);
    } catch {
      toast.error(t("saveError"));
    } finally {
      setInFlight((n) => n - 1);
    }
  };

  const header = (action?: React.ReactNode) => (
    <PageHeader
      breadcrumb={{ href: "/analytics", label: nav("analytics") }}
      title={t("title")}
      description={t("description")}
      action={action}
    />
  );

  if (loading && !settings) {
    return (
      <PageShell variant="content">
        {header()}
        <div className="space-y-3">
          <Skeleton className="h-6 w-64" />
          <Skeleton className="h-40 w-full rounded-lg" />
        </div>
      </PageShell>
    );
  }
  if (!settings) {
    // The context only avoids a flash while loading; a failed load is an error.
    return (
      <PageShell variant="content">
        {header()}
        <EmptyState variant="error" title={t("loadError")} />
      </PageShell>
    );
  }

  // Licensed only when the query says so; the context bridged the loading gap.
  const licensed = settings.licensed ?? entitled;
  const hasData = !!savings && savings.savedTokens + savings.inputTokens > 0;
  const percent = savings ? Math.round(savings.savedShare * 100) : 0;
  const share = (measure: string) => (savings ? measureShare(savings, measure) : null);

  const shares = {
    dedupe_search_hits: share("dedupe_search_hits"),
    search_result_cap: share("search_result_cap"),
    old_tool_outputs: share("old_tool_outputs"),
  };
  const onChange = (patch: Partial<MeasureValues>) => run({ measures: patch });

  return (
    <PageShell variant="content">
      {header(
        <div className="flex items-center gap-2">
          <Label htmlFor="session-optimization-enabled">{t("switchLabel")}</Label>
          <Switch
            id="session-optimization-enabled"
            // The shared Switch paints with the primary colour (violet); neutral instead.
            className="data-[state=checked]:bg-foreground focus-visible:ring-foreground"
            checked={licensed && settings.enabled}
            disabled={!licensed || pending}
            onCheckedChange={(enabled) => void run({ enabled })}
          />
        </div>,
      )}

      <div className="space-y-6">
        {!licensed && (
          <p className="rounded-lg border p-3 text-sm text-muted-foreground">
            {t("licenceNote")}
          </p>
        )}

        <p className="text-sm">
          <span className="text-muted-foreground">{t("lastDays", { days: DAYS })}: </span>
          {hasData ? (
            <span className="font-medium text-success">
              {percent > 0 ? t("inputTokensSaved", { percent }) : t("inputTokensSavedZero")}
            </span>
          ) : (
            <span className="text-muted-foreground">{t("noData")}</span>
          )}
        </p>

        {licensed && savings && (
          <EnergyEstimate
            lowWh={savings.energyLowWh}
            highWh={savings.energyHighWh}
            tableVersion={savings.energyTableVersion}
          />
        )}

        <Collapsible defaultOpen className="space-y-4">
          <CollapsibleTrigger className="group flex items-center gap-1.5 text-sm font-medium">
            <ChevronDown
              aria-hidden="true"
              className="size-4 transition-transform group-data-[state=closed]:-rotate-90 motion-reduce:transition-none"
            />
            {t("details")}
          </CollapsibleTrigger>
          <CollapsibleContent className="space-y-6">
            {licensed && !settings.enabled && (
              <p className="text-sm text-muted-foreground">{t("offHint")}</p>
            )}

            <MeasureControls
              values={settings.measures}
              capRange={settings.capRange}
              turnsRange={settings.turnsRange}
              utilityCalls={savings?.utilityCalls}
              onChange={onChange}
              disabled={!licensed}
              shares={shares}
            />

            <div className="space-y-2">
              <h3 className="text-sm font-medium">{t("groups.alwaysOn")}</h3>
              <div className="divide-y rounded-lg border">
                <div className="flex items-start gap-3 p-3">
                  <div className="min-w-0 flex-1 space-y-0.5">
                    <p className="text-sm font-medium leading-none">
                      {t("measures.slim_search_output.label")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("measures.slim_search_output.description")}
                    </p>
                  </div>
                  <ShareFigure percent={share("slim_search_output")} />
                </div>
                <div className="p-3">
                  <div className="space-y-0.5">
                    <p className="text-sm font-medium leading-none">
                      {t("measures.stable_prompt.label")}
                    </p>
                    <p className="text-xs text-muted-foreground">
                      {t("measures.stable_prompt.description")}
                    </p>
                  </div>
                </div>
              </div>
            </div>
          </CollapsibleContent>
        </Collapsible>
      </div>
    </PageShell>
  );
}
