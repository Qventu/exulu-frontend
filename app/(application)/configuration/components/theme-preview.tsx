"use client";

import {
  AgentIcon,
  Folder,
  MessageSquare,
  Moon,
  PanelLeft,
  Sun,
  UserRound,
} from "@/components/icons";
import { useTranslations } from "next-intl";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { ToggleGroup, ToggleGroupItem } from "@/components/ui/toggle-group";
import { cn } from "@/lib/utils";

import type { ThemeMode, ThemeOverrides } from "../theme-defaults";
import { sampleProps } from "./theme-sample";

interface ThemePreviewProps {
  name: string;
  mode: ThemeMode;
  onModeChange: (mode: ThemeMode) => void;
  overrides: { light: ThemeOverrides; dark: ThemeOverrides };
  className?: string;
}

const CHART_TOKENS = Array.from(
  { length: 10 },
  (_, index) => `--chart-${index + 1}`,
);

/** The mode switch lives outside the inert sample and never changes next-themes. */
export function ThemePreview({
  name,
  mode,
  onModeChange,
  overrides,
  className,
}: ThemePreviewProps) {
  const t = useTranslations("configuration");
  const tNav = useTranslations("navigation");
  const tCommon = useTranslations("common");

  return (
    <section className={className} aria-label={t("preview")}>
      <div className="mb-5 flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-sm font-semibold">{t("preview")}</h2>
        <ToggleGroup
          type="single"
          value={mode}
          onValueChange={(next) => {
            if (next) onModeChange(next as ThemeMode);
          }}
          aria-label={t("preview")}
          className="rounded-lg bg-muted p-1"
        >
          {(["light", "dark"] as const).map((value) => (
            <ToggleGroupItem
              key={value}
              value={value}
              aria-label={tNav(
                value === "light"
                  ? "userMenu.themeLight"
                  : "userMenu.themeDark",
              )}
              className="size-11 rounded-md p-0 data-[state=on]:bg-background data-[state=on]:shadow-sm md:size-9"
            >
              {value === "light" ? (
                <Sun aria-hidden className="size-4" />
              ) : (
                <Moon aria-hidden className="size-4" />
              )}
            </ToggleGroupItem>
          ))}
        </ToggleGroup>
      </div>
      <div
        inert
        aria-hidden
        {...sampleProps(
          mode,
          overrides[mode],
          "select-none overflow-hidden rounded-xl border border-sidebar-border bg-sidebar",
        )}
      >
        <div
          data-shell="top-bar"
          className="flex items-center gap-3 bg-sidebar px-3 py-3 text-sidebar-foreground"
        >
          <PanelLeft className="size-4 shrink-0" />
          <span className="flex-1 truncate text-sm font-semibold">{name}</span>
          <UserRound className="size-4 shrink-0" />
        </div>
        <div className="flex">
          <div
            data-sidebar="sidebar"
            className="flex w-10 shrink-0 flex-col items-center gap-4 pt-2 text-sidebar-foreground"
          >
            <span
              data-sidebar="menu-button"
              data-active="true"
              className="rounded-md bg-sidebar-accent p-1.5"
            >
              <MessageSquare className="size-4" />
            </span>
            <AgentIcon className="size-4" />
            <Folder className="size-4" />
          </div>
          <div
            data-shell="workspace"
            className={cn(
              "flex min-w-0 flex-1 flex-col gap-4 rounded-tl-2xl border-l border-t border-sidebar-border bg-background p-4",
              "transition-colors duration-150 motion-reduce:transition-none",
            )}
          >
            <div className="flex items-center justify-between gap-1">
              <span data-theme-heading="" className="text-lg font-semibold">
                {tNav("chat")}
              </span>
              <Badge variant="secondary">{tCommon("active")}</Badge>
            </div>
            <div className="ml-auto max-w-[88%] rounded-lg bg-primary px-3 py-2 text-sm text-primary-foreground">
              {t("sampler.userBubble")}
            </div>
            <Card className="space-y-3 p-3">
              <p className="text-sm">{t("sampler.agentBubble")}</p>
              <p className="text-xs text-muted-foreground">
                {t("sampler.charts")}
              </p>
              <div className="flex h-12 items-end gap-1">
                {CHART_TOKENS.map((token, index) => (
                  <span
                    key={token}
                    className="min-w-0 flex-1 rounded-t-sm"
                    style={{
                      backgroundColor: `hsl(var(${token}))`,
                      height: `${[32, 54, 46, 60, 78, 70, 50, 84, 100, 92][index]}%`,
                    }}
                  />
                ))}
              </div>
            </Card>
            <Input
              readOnly
              tabIndex={-1}
              placeholder={tCommon("search")}
              className="h-9"
            />
            <div className="grid grid-cols-2 gap-2 [&>button]:px-1 [&>button]:text-xs">
              <Button size="sm">{t("sampler.primary")}</Button>
              <Button size="sm" variant="secondary">
                {t("sampler.secondary")}
              </Button>
              <Button size="sm" variant="outline">
                {t("sampler.outline")}
              </Button>
              <Button size="sm" variant="destructive">
                {tCommon("delete")}
              </Button>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
