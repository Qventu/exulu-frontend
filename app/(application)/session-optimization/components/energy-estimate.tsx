"use client";

/**
 * The estimated electricity saved, as a range, plus a collapsed note on how
 * it is calculated. Never shown as a measured value: always a range and
 * always labelled an estimate. Renders nothing when there is no estimate.
 */
import { ChevronDown } from "@/components/icons";
import { useLocale, useTranslations } from "next-intl";

import { Collapsible, CollapsibleContent, CollapsibleTrigger } from "@/components/ui/collapsible";

import { formatEnergyRange } from "../format-energy";

export function EnergyEstimate({
  lowWh,
  highWh,
  tableVersion,
}: {
  lowWh: number;
  highWh: number;
  tableVersion: number;
}) {
  const t = useTranslations("sessionOptimization.energy");
  const locale = useLocale();
  if (!(highWh > 0)) return null;
  const range = formatEnergyRange(lowWh, highWh, locale);
  if (!range) return null;
  const { text, lessThan } = range;

  return (
    <div className="space-y-2">
      <p className="text-sm font-medium text-success">
        {t(lessThan ? "savedLessThan" : "saved", { range: text })}
      </p>
      <Collapsible className="space-y-2">
        <CollapsibleTrigger className="group flex items-center gap-1.5 text-sm text-muted-foreground">
          <ChevronDown
            aria-hidden="true"
            className="size-4 transition-transform group-data-[state=closed]:-rotate-90 motion-reduce:transition-none"
          />
          {t("how")}
        </CollapsibleTrigger>
        <CollapsibleContent className="space-y-2 text-sm text-muted-foreground">
          <p>{t("explain")}</p>
          <ul className="list-disc space-y-1 pl-5">
            <li>{t("noPublished")}</li>
            <li>{t("cachedAssumption")}</li>
            <li>{t("sinceIntroduced")}</li>
            <li>{t("version", { version: tableVersion })}</li>
            <li>{t("sources")}</li>
          </ul>
        </CollapsibleContent>
      </Collapsible>
    </div>
  );
}
