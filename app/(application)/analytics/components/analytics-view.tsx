"use client";

import { AnalyticsHub, analyticsSection } from "../journey/hub";
import { ArrowRight, ExternalLink, SlidersHorizontal } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { UserContext } from "@/app/(application)/authenticated";
import { PageHeader } from "@/components/primitives/page-header";
import { PageShell } from "@/components/primitives/page-shell";
import { ConfigContext } from "@/components/shell/config-context";
import { MobileTopbarAction } from "@/components/shell/mobile-topbar";
import { PageToolLinks } from "@/components/shell/page-tool-links";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { getLiteLLMAdminUrl } from "@/lib/litellm-admin-url";
import { can, type RightsUser } from "@/lib/rights";

import { DimensionPicker } from "./dimension-picker";
import { ExploreRegion } from "./explore-region";
import { KPIStrip } from "./kpi-strip";
import { RangePicker } from "./range-picker";
import {
  lensFromSearchParams,
  lensToSearchParams,
  wasRangeReset,
  type Lens,
} from "../hooks";

export interface AnalyticsViewProps {
  initialLens: Lens;
}

/**
 * Legacy ?type=* values we surface a one-shot toast for (kept in-sync with
 * LEGACY_TYPE_TO_DIMENSION in ./lens). Used only to detect "this deep link
 * was rewritten so we should tell the user" — the actual remap happens in
 * lensFromSearchParams. AnalyticsView's first render then calls
 * router.replace(lensToSearchParams(...)) which canonicalises the URL (the
 * serialiser never emits ?type=).
 */
const LEGACY_TYPES_REMAPPED_TO_DIMENSION: Record<
  string,
  "agents" | "users" | "projects" | "teams" | "roles" | "routines"
> = {
  AGENT_RUN: "agents",
  TOOL_CALL: "agents",
  USER_BUDGET: "users",
  PROJECT_BUDGET: "projects",
  TEAM_BUDGET: "teams",
  ROLE_BUDGET: "roles",
  // Phase 3.3.2: buildTags() now emits routine_id_ on cron-scheduled LLM
  // calls so WORKFLOW_RUN resolves cleanly to a real dimension.
  WORKFLOW_RUN: "routines",
};
const LEGACY_TYPES_DROPPED = new Set([
  "CONTEXT_RETRIEVE",
  "CONTEXT_UPSERT",
  "SOURCE_UPDATE",
  "EMBEDDER_GENERATE",
  "EMBEDDER_UPSERT",
  "EMBEDDER_DELETE",
]);

export function AnalyticsView({ initialLens }: AnalyticsViewProps) {
  const t = useTranslations("analytics");
  const router = useRouter();
  const searchParams = useSearchParams();

  const section = analyticsSection(searchParams);
  const usage = section === "usage";
  const userContext = React.useContext(UserContext);
  const user = userContext?.user;
  const rightsUser: RightsUser = React.useMemo(
    () => ({ super_admin: user?.super_admin === true, role: user?.role }),
    [user],
  );

  const configContext = React.useContext(ConfigContext);
  const litellmEnabled = configContext?.liteLLM?.enabled === true;
  const adminUiUrl = React.useMemo(
    () => getLiteLLMAdminUrl(configContext?.backend),
    [configContext?.backend],
  );

  // Re-derive the lens from the URL on every render — the URL is the
  // single source of truth (rule #10a; no parallel useState that could
  // race router.replace).
  const lens: Lens = React.useMemo(
    () => lensFromSearchParams(searchParams ?? new URLSearchParams()),
    [searchParams],
  );

  // `initialLens` is honored on first paint by the server (page.tsx parses
  // the same searchParams); after that the URL drives everything.
  React.useEffect(() => {
    void initialLens;
  }, [initialLens]);

  const updateLens = React.useCallback(
    (next: Partial<Lens>) => {
      const merged: Lens = { ...lens, ...next };
      const qs = lensToSearchParams(merged);
      const target = `/analytics?section=usage${qs ? "&" + qs : ""}`;
      router.replace(target, { scroll: false });
    },
    [lens, router],
  );

  // One-shot deep-link toast: if the legacy ?type=AGENT_RUN /
  // ?type=USER_BUDGET / etc value was remapped (or silently dropped because
  // buildTags() emits no matching prefix), tell the user once so the URL
  // change isn't silent. The ref guards against re-firing when the user
  // re-toggles the lens.
  const legacyToastFiredRef = React.useRef(false);
  React.useEffect(() => {
    if (legacyToastFiredRef.current) return;
    const raw = searchParams?.get("type");
    if (!raw) return;
    const remappedDimension = LEGACY_TYPES_REMAPPED_TO_DIMENSION[raw];
    if (remappedDimension) {
      legacyToastFiredRef.current = true;
      const dimKey = `header.dimension${remappedDimension.charAt(0).toUpperCase()}${remappedDimension.slice(1)}`;
      toast(t("deepLinkLegacyTypeTitle"), {
        description: t("deepLinkLegacyTypeRemapped", {
          dimension: t(dimKey),
        }),
      });
    } else if (LEGACY_TYPES_DROPPED.has(raw)) {
      legacyToastFiredRef.current = true;
      toast(t("deepLinkLegacyTypeTitle"), {
        description: t("deepLinkLegacyTypeDropped"),
      });
    }
  }, [searchParams, t]);

  // One-shot deep-link toast: if a custom range was downgraded to the
  // default preset (missing / unparseable dates or >MAX_RANGE_DAYS span),
  // honour the lens.ts doc-comment promise and surface the i18n'd reset
  // notice (analytics.md UX#10; messages.analytics.deepLinkRangeReset).
  const rangeResetToastFiredRef = React.useRef(false);
  React.useEffect(() => {
    if (rangeResetToastFiredRef.current) return;
    if (!searchParams) return;
    if (!wasRangeReset(searchParams)) return;
    rangeResetToastFiredRef.current = true;
    toast(t("deepLinkLegacyTypeTitle"), {
      description: t("deepLinkRangeReset"),
    });
  }, [searchParams, t]);

  const canBudgets = can(rightsUser, {
    area: "budget_management",
    level: "read",
  });
  const canEvals = can(rightsUser, { area: "evals", level: "read" });

  const headerAction = (
    <div className="flex flex-col gap-2 sm:items-end lg:flex-row lg:items-center">
      <PageToolLinks parent="analytics" user={rightsUser} />
      {usage && litellmEnabled && (
        <Button asChild variant="outline" size="sm" className="max-md:h-11">
          <a href={adminUiUrl} target="_blank" rel="noopener noreferrer">
            <ExternalLink aria-hidden="true" className="mr-2 size-4" />
            {t("openLiteLLMAdmin")}
          </a>
        </Button>
      )}
    </div>
  );

  return (
    <PageShell variant="content" className="space-y-4">
      <PageHeader title={t("title")} action={headerAction} />
      <AnalyticsHub section={section} />
      {usage && (
        <>
          <MobileTopbarAction>
            <Popover>
              <PopoverTrigger asChild>
                <Button
                  variant="ghost"
                  size="icon"
                  className="size-11"
                  aria-label={`${t("header.dimension")} · ${t("range.label")}`}
                >
                  <SlidersHorizontal aria-hidden="true" className="size-4" />
                </Button>
              </PopoverTrigger>
              <PopoverContent
                align="end"
                className="flex w-auto max-w-[95vw] flex-col gap-2"
              >
                <DimensionPicker
                  lens={lens}
                  onLensChange={updateLens}
                  fullWidthBelowSm
                />
                <RangePicker
                  lens={lens}
                  onLensChange={updateLens}
                  fullWidthBelowSm
                />
              </PopoverContent>
            </Popover>
          </MobileTopbarAction>

          <div className="space-y-4">
            <p className="text-sm text-muted-foreground">{t("purpose")}</p>
            <div className="flex flex-wrap items-center justify-between gap-2">
              <DimensionPicker
                lens={lens}
                onLensChange={updateLens}
                fullWidthBelowSm
              />
              <RangePicker
                lens={lens}
                onLensChange={updateLens}
                fullWidthBelowSm
              />
            </div>
          </div>

          <KPIStrip lens={lens} />

          <ExploreRegion lens={lens} onLensChange={updateLens} />

          {(canBudgets || canEvals) && (
            <nav
              aria-label={t("footer.label")}
              className="flex flex-wrap items-center gap-2 pt-2"
            >
              {canBudgets && (
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-sm text-muted-foreground max-md:h-11"
                >
                  <Link href="/budgets">
                    {t("footer.budgets")}
                    <ArrowRight aria-hidden="true" className="ml-1 size-3" />
                  </Link>
                </Button>
              )}
              {canEvals && (
                <Button
                  asChild
                  variant="ghost"
                  size="sm"
                  className="text-sm text-muted-foreground max-md:h-11"
                >
                  <Link href="/evals">
                    {t("footer.evals")}
                    <ArrowRight aria-hidden="true" className="ml-1 size-3" />
                  </Link>
                </Button>
              )}
            </nav>
          )}
        </>
      )}
    </PageShell>
  );
}
