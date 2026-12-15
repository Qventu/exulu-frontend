"use client";

import { Eye, LayoutGrid, SlidersHorizontal, Undo2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { CopyButton } from "@/components/primitives/copy-button";
import { EmptyState } from "@/components/primitives/empty-state";
import { OverflowMenu } from "@/components/primitives/overflow-menu";
import { PageHeader } from "@/components/primitives/page-header";
import { PageShell } from "@/components/primitives/page-shell";
import { MobileTopbarAction } from "@/components/shell/mobile-topbar";
import { Button } from "@/components/ui/button";
import {
  Sheet,
  SheetContent,
  SheetHeader,
  SheetTitle,
} from "@/components/ui/sheet";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";

import {
  buildThemeCss,
  countModifiedTokens,
  resolveTheme,
  type ThemeMode,
} from "../theme-defaults";
import { useThemeConfig, type PublishableTheme } from "../hooks";
import { ImportCssDialog, type ParsedThemeCss } from "./import-css-dialog";
import {
  matchingPreset,
  preferredMode,
  themesEqual,
  type ThemePreset,
} from "../theme-presets";
import { ThemeLibrary } from "./theme-library";
import { ThemeEditor } from "./theme-editor";
import { ThemePreview } from "./theme-preview";

export function ThemeStudio() {
  const t = useTranslations("configuration");
  const tNav = useTranslations("navigation");
  const tCommon = useTranslations("common");

  const { loading, error, refetch, savedTheme, publishing, publish } =
    useThemeConfig();

  // Follow the saved configuration until the first local edit. Browsing
  // several presets keeps a single way back to any hand-edited draft.
  const [edits, setDraft] = React.useState<PublishableTheme | null>(null);
  const [backup, setBackup] = React.useState<PublishableTheme | null>(null);
  const draft = edits ?? savedTheme;
  const dirty = !themesEqual(draft, savedTheme);
  const selected = matchingPreset(draft);
  const draftName = selected
    ? t(`library.names.${selected.id}`)
    : t("library.custom");
  const [tab, setTab] = React.useState("library");

  // ---- editor / preview UI state -----------------------------------------
  const [mode, setMode] = React.useState<ThemeMode>("light");
  const [previewMode, setPreviewMode] = React.useState<ThemeMode>();
  const sampleMode = previewMode ?? preferredMode(selected?.id);
  const [search, setSearch] = React.useState("");
  const [modifiedOnly, setModifiedOnly] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  const [publishOpen, setPublishOpen] = React.useState(false);
  const [resetOpen, setResetOpen] = React.useState(false);
  const [previewSheetOpen, setPreviewSheetOpen] = React.useState(false);
  const [rawVisible, setRawVisible] = React.useState(false);

  // The preview follows the edited mode; its own toggle can diverge.
  const handleModeChange = (next: ThemeMode) => {
    setMode(next);
    setPreviewMode(next);
  };

  const clearDraft = () => {
    setDraft(null);
    setBackup(null);
  };

  const selectPreset = (preset: ThemePreset) => {
    if (selected === preset) return;
    if (dirty && !selected) setBackup(draft);
    setDraft(preset.theme);
    setSearch("");
    setModifiedOnly(false);
  };

  // ---- handlers ------------------------------------------------------------
  const handleValueChange = (
    targetMode: ThemeMode,
    name: string,
    value: string,
  ) => {
    setDraft({
      ...draft,
      [targetMode]: { ...draft[targetMode], [name]: value },
    });
  };

  const handleResetToken = (targetMode: ThemeMode, name: string) => {
    const next = { ...draft[targetMode] };
    delete next[name];
    setDraft({ ...draft, [targetMode]: next });
  };

  /** Merge semantics preserved (inventory #22); the editor then reveals the
   *  imported values via "Modified only" + the mode that received them. */
  const handleImport = (parsed: ParsedThemeCss) => {
    setDraft({
      light: { ...draft.light, ...parsed.light },
      dark: { ...draft.dark, ...parsed.dark },
    });
    setTab("editor");
    setSearch("");
    const lightCount = Object.keys(parsed.light).length;
    const darkCount = Object.keys(parsed.dark).length;
    setModifiedOnly(true);
    handleModeChange(lightCount > 0 ? "light" : "dark");
    toast.success(t("import.successTitle"), {
      description: t("import.successDescription", {
        count: lightCount + darkCount,
      }),
      duration: 3000,
    });
  };

  const handlePublish = async () => {
    try {
      await publish(draft);
      clearDraft();
      toast.success(t("publishSuccessTitle"), {
        description: t("publishSuccessDescription"),
        duration: 3000,
      });
    } catch (publishError) {
      console.error("Error publishing theme:", publishError);
      toast.error(t("publishErrorTitle"), {
        description: t("publishErrorDescription"),
        duration: 5000,
      });
      throw publishError; // keep the ConfirmDialog open (retry path)
    }
  };

  const handleReset = async () => {
    const empty: PublishableTheme = { light: {}, dark: {} };
    try {
      await publish(empty);
      clearDraft();
      toast.success(t("resetSuccessTitle"), {
        description: t("resetSuccessDescription"),
        duration: 3000,
      });
    } catch (resetError) {
      console.error("Error resetting theme:", resetError);
      toast.error(t("publishErrorTitle"), {
        description: t("publishErrorDescription"),
        duration: 5000,
      });
      throw resetError;
    }
  };

  /** The STORED theme as a stylesheet — ladder row 26: the L4 raw view and
   *  the L3 "Export CSS" are the same artifact, P4's export of what is
   *  actually live, never the unpublished draft. Equal to the draft only
   *  when the editor is clean. */
  const storedCss = React.useMemo(
    () =>
      buildThemeCss(
        resolveTheme("light", savedTheme.light),
        resolveTheme("dark", savedTheme.dark),
      ),
    [savedTheme],
  );

  const handleExportCss = async () => {
    try {
      await navigator.clipboard.writeText(storedCss);
      toast.success(t("exportCopied"));
    } catch {
      toast.error(tCommon("copyFailed"));
    }
  };

  // ---- render --------------------------------------------------------------
  const publishDisabled = !dirty || publishing || loading || Boolean(error);

  const headerAction = (
    <div className="flex items-center justify-end gap-2">
      {dirty && (
        <span className="mr-auto hidden items-center gap-1.5 text-xs text-muted-foreground xl:inline-flex">
          <span
            aria-hidden="true"
            className="size-1.5 rounded-full bg-primary"
          />
          {t("unsavedChanges")}
        </span>
      )}
      <OverflowMenu
        className="size-11 md:size-9"
        items={[
          {
            label: t("menu.import"),
            disabled: loading || Boolean(error),
            onSelect: () => setImportOpen(true),
          },
          {
            label: t("menu.export"),
            onSelect: () => void handleExportCss(),
          },
          {
            label: rawVisible ? t("menu.hideRaw") : t("menu.showRaw"),
            onSelect: () => {
              setRawVisible((current) => !current);
              handleModeChange(sampleMode);
              setTab("editor");
            },
          },
          {
            label: t("menu.reset"),
            disabled: loading || Boolean(error),
            destructive: true,
            onSelect: () => setResetOpen(true),
          },
        ]}
      />
      <Button
        type="button"
        onClick={() => setPublishOpen(true)}
        disabled={publishDisabled}
        className="hidden md:inline-flex"
      >
        {t("publish")}
      </Button>
    </div>
  );

  return (
    <PageShell className="space-y-5 md:space-y-8">
      {/* The one critical mobile action: publish from a phone (T3). */}
      <MobileTopbarAction>
        <Button
          type="button"
          size="sm"
          onClick={() => setPublishOpen(true)}
          disabled={publishDisabled}
        >
          {t("publish")}
        </Button>
      </MobileTopbarAction>

      <PageHeader
        title={tNav("configuration")}
        description={t("description")}
        action={headerAction}
        className="[&>div]:flex-row [&>div]:items-start [&>div>div:last-child]:w-auto"
      />

      {error && !loading ? (
        <EmptyState
          variant="error"
          title={t("loadErrorTitle")}
          description={t("loadErrorDescription")}
          action={{ label: tCommon("retry"), onClick: () => void refetch() }}
        />
      ) : (
        <div className="grid items-start gap-8 xl:grid-cols-[minmax(0,1fr)_368px]">
          <Tabs
            value={tab}
            onValueChange={(next) => {
              if (next === "editor") handleModeChange(sampleMode);
              setTab(next);
            }}
            className="min-w-0"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <TabsList className="grid h-11 w-full grid-cols-2 sm:w-fit">
                <TabsTrigger value="library" className="h-full gap-2">
                  <LayoutGrid aria-hidden className="size-4" />
                  {t("library.title")}
                </TabsTrigger>
                <TabsTrigger value="editor" className="h-full gap-2">
                  <SlidersHorizontal aria-hidden className="size-4" />
                  {t("library.customize")}
                </TabsTrigger>
              </TabsList>
              {backup || dirty ? (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  className="min-h-11 gap-1.5 px-1 text-muted-foreground md:min-h-9"
                  onClick={() => {
                    if (backup) {
                      setDraft(backup);
                      setBackup(null);
                    } else clearDraft();
                  }}
                >
                  <Undo2 aria-hidden className="size-4" />
                  {backup ? t("library.restore") : t("library.discard")}
                </Button>
              ) : null}
            </div>

            <div className="sticky top-0 z-10 flex items-center justify-between gap-2 border-b bg-background py-2 xl:hidden">
              <span
                role="status"
                className="flex min-w-0 items-center gap-2 text-sm font-medium"
              >
                {dirty && (
                  <span
                    role="img"
                    aria-label={t("unsavedChanges")}
                    className="size-1.5 shrink-0 rounded-full bg-primary xl:hidden"
                  />
                )}
                <span className="truncate">{draftName}</span>
              </span>
              <Button
                type="button"
                variant="outline"
                className="gap-2"
                onClick={() => setPreviewSheetOpen(true)}
              >
                <Eye aria-hidden className="size-4" />
                {t("preview")}
              </Button>
            </div>

            <TabsContent value="library" className="mt-6">
              <ThemeLibrary
                selected={selected}
                mode={previewMode}
                onSelect={selectPreset}
                disabled={loading || publishing}
              />
            </TabsContent>
            <TabsContent value="editor" className="mt-6 space-y-6">
              {rawVisible && <RawView theme={savedTheme} css={storedCss} />}
              <ThemeEditor
                mode={mode}
                onModeChange={handleModeChange}
                overrides={draft}
                onValueChange={handleValueChange}
                onResetToken={handleResetToken}
                search={search}
                onSearchChange={setSearch}
                modifiedOnly={modifiedOnly}
                onModifiedOnlyChange={setModifiedOnly}
                loading={loading}
              />
            </TabsContent>
          </Tabs>

          {/* ≥ xl: sticky inline preview. Below xl the same component lives
              in the bottom Sheet — reachable via the persistent Preview
              button, never hidden away (T2). */}
          <ThemePreview
            mode={sampleMode}
            onModeChange={setPreviewMode}
            overrides={draft}
            name={draftName}
            className="hidden xl:sticky xl:top-6 xl:block"
          />
        </div>
      )}

      {/* --- overlays (one at a time, anti-pattern #3) --- */}

      <ImportCssDialog
        open={importOpen}
        onOpenChange={setImportOpen}
        onImport={handleImport}
      />

      {/* Both summaries count with countModifiedTokens — the SAME semantic as
          the editor's tab badges (values differing from defaults), so the
          numbers an admin confirms are the numbers they just saw. */}
      <ConfirmDialog
        open={publishOpen}
        onOpenChange={setPublishOpen}
        variant="default"
        title={t("publishConfirmTitle", { name: draftName })}
        description={t("publishConfirmDescription", {
          lightCount: countModifiedTokens("light", draft),
          darkCount: countModifiedTokens("dark", draft),
        })}
        confirmLabel={t("publish")}
        onConfirm={handlePublish}
      />

      <ConfirmDialog
        open={resetOpen}
        onOpenChange={setResetOpen}
        variant="destructive"
        title={t("resetConfirmTitle")}
        description={t("resetConfirmDescription", {
          count:
            countModifiedTokens("light", savedTheme) +
            countModifiedTokens("dark", savedTheme),
        })}
        confirmLabel={t("resetConfirmAction")}
        onConfirm={handleReset}
      />

      <Sheet open={previewSheetOpen} onOpenChange={setPreviewSheetOpen}>
        <SheetContent
          side="bottom"
          aria-describedby={undefined}
          className="max-h-[90dvh] overflow-y-auto px-4 pb-[max(1.5rem,env(safe-area-inset-bottom))]"
        >
          <SheetHeader className="sr-only">
            <SheetTitle>{t("preview")}</SheetTitle>
          </SheetHeader>
          <ThemePreview
            mode={sampleMode}
            onModeChange={setPreviewMode}
            overrides={draft}
            name={draftName}
            className="mx-auto max-w-md [&>div:first-child]:pr-9"
          />
        </SheetContent>
      </Sheet>
    </PageShell>
  );
}

/**
 * L4 raw view (ladder row 26): the STORED `config_value` as JSON and the
 * generated stylesheet of the published theme, each with one-click copy —
 * P4's export/inspection path. Deliberately NOT the draft: copying here must
 * yield exactly what is live for the org, even mid-edit (the labels say
 * "stored"/"published" and must stay truthful).
 */
function RawView({ theme, css }: { theme: PublishableTheme; css: string }) {
  const t = useTranslations("configuration");

  const json = React.useMemo(
    () => JSON.stringify({ light: theme.light, dark: theme.dark }, null, 2),
    [theme],
  );

  return (
    <section className="flex flex-col gap-4">
      <h3 className="text-sm font-medium text-muted-foreground">
        {t("raw.title")}
      </h3>
      <RawBlock
        label={t("raw.json")}
        copyLabel={t("raw.copyJson")}
        value={json}
      />
      <RawBlock label={t("raw.css")} copyLabel={t("raw.copyCss")} value={css} />
    </section>
  );
}

function RawBlock({
  label,
  copyLabel,
  value,
}: {
  label: string;
  copyLabel: string;
  value: string;
}) {
  return (
    <div className="flex flex-col gap-1.5">
      <div className="flex items-center justify-between gap-2">
        <span className="text-xs text-muted-foreground">{label}</span>
        <CopyButton value={value} label={copyLabel} />
      </div>
      <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 font-mono text-xs leading-relaxed">
        {value}
      </pre>
    </div>
  );
}
