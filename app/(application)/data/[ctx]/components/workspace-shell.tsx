"use client";

/**
 * WorkspaceShell — client shell for /data/[ctx]. Owns the PageHeader,
 * Items|Pipeline|Entities|Map tabs, the New item dialog, and the URL-driven
 * search params. Pipeline polling is gated on tab visibility (page-doc rule:
 * "poll only the visible tab"), and the map's renderer is a dynamic import
 * inside the card, so three.js never reaches another tab.
 *
 * Inventory items handled here: 1 (per-ctx route), 6 (Items|Pipeline tab
 * switch), 7 (breadcrumb), 22 (Create-item dialog entry — junk-record
 * path KILLED), 52 (workspace PageHeader with name/description shown
 * once), 58 (breadcrumb fixes /context dead link), 80 (inline NewItem
 * dialog reused).
 */

import { useKnowledgeWrite } from "@/app/(application)/data/use-knowledge-write";
import { Plus, Upload, Pin, ChevronRight } from "@/components/icons";
import { useSidekickPage } from "@/components/sidekick/sidekick-provider";
import { useTranslations } from "next-intl";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import * as React from "react";

import Link from "next/link";
import { Book, coverFor, useBasePins, AgentIcon } from "../../components/books";
import {
  Connections,
  HealthContext,
  SearchHealth,
  useWorkspace,
} from "./search-workspace";
import { PageShell } from "@/components/primitives/page-shell";
import { Button } from "@/components/ui/button";
import { Tabs, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { ContextMapCard } from "@/components/widgets/context-map/context-map-card";
import type { ImportJobView } from "@/lib/import/job-view";
import type { Context } from "@/types/models/context";

import { useContextFolders } from "../../hooks";
import { folderTrail, folderLocation } from "@/lib/knowledge/folders";
import { KnowledgeBaseAction } from "../../components/knowledge-base-action";
import { ContextEntityTypes } from "../../components/entity-types";
import { ImportWizardDialog } from "./import/import-wizard-dialog";
import { ItemsTab } from "./items-tab";
import { NewItemDialog } from "./new-item-dialog";
import { PipelineTab } from "./pipeline-tab";

type WorkspaceTab = "items" | "agents" | "pipeline" | "entities" | "map";

export interface WorkspaceShellProps {
  context: Context;
  searchParams: {
    tab?: WorkspaceTab;
    view?: "active" | "archived";
    item?: string;
    page?: string;
    search?: string;
    new?: string;
    filters?: string;
  };
}

export function WorkspaceShell({ context, searchParams }: WorkspaceShellProps) {
  const canWrite = useKnowledgeWrite();
  const u = useTranslations("knowledge.studio");
  // Tells the Sidekick which knowledge base is on screen (registration only).
  useSidekickPage({ type: "context", id: context.id, label: context.name ?? undefined });
  const { health, agents, refetch, canConnect, canReadAgents } = useWorkspace(
    context.id,
  );
  const { pins, toggle } = useBasePins();
  const pinned = !!pins?.includes(context.id);
  const [initial, setInitial] = React.useState<Record<string, string>>();
  const create = (draft?: Record<string, string>) => {
    setInitial(draft);
    setNewItemOpen(true);
  };
  const t = useTranslations("knowledge");
  const tNav = useTranslations("navigation");
  const { folders } = useContextFolders();
  const containing = folders.find((f) => f.context_ids.includes(context.id));
  const trail = folderTrail(folders, containing?.id ?? null);
  const router = useRouter();
  const pathname = usePathname();
  const params = useSearchParams();

  // Tab — Items default. The others only render (and poll) when active.
  const tab: WorkspaceTab =
    searchParams.tab === "agents" && canReadAgents
      ? "agents"
      : searchParams.tab === "pipeline"
        ? "pipeline"
        : searchParams.tab === "entities"
          ? "entities"
          : searchParams.tab === "map"
            ? "map"
            : "items";

  const [newItemOpen, setNewItemOpen] = React.useState(false);
  const [importOpen, setImportOpen] = React.useState(false);
  // Set by the Pipeline tab's Imports card Retry action; handed to the
  // wizard so it retries that job's failed rows instead of starting fresh.
  const [retryJob, setRetryJob] = React.useState<ImportJobView | null>(null);

  const setTab = (next: WorkspaceTab) => {
    const url = new URLSearchParams(params?.toString() ?? "");
    if (next === "items") url.delete("tab");
    else url.set("tab", next);
    // switching tabs drops item-panel + map state to avoid stale params:
    // both survive a reload, so a stale one gets reapplied to another view
    url.delete("item");
    url.delete("selected");
    url.delete("topic");
    const q = url.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  /**
   * The NAME of the field the map's points answer carries per passage, which
   * the panel shows for the selected one. A knowledge base has no memory type,
   * so it is the FIRST declared field whose type is an enumeration —
   * declaration order, not the name — and nothing at all when the base
   * declares none.
   *
   * The name is the whole of what is read. Its enumerated VALUES used to be
   * read here too, as the set the map coloured by and the legend listed; a dot
   * now takes the colour of its region, which is the only thing a knowledge
   * base has to colour by at all, so nothing consumes them any more. Nothing to
   * drop from the context query for that, though — `fields` arrives as a single
   * JSON scalar that the items table, the item form, the entity types and the
   * import wizard all read, so it is not dead payload. Only the field object
   * held here was, which is why this is now one expression yielding a string.
   */
  const groupField =
    context.fields?.find((field) => field.type === "enum")?.name ?? null;
  const itemHref = React.useCallback(
    (itemId: string) => `/data/${context.id}/items/${itemId}`,
    [context.id],
  );

  const onCreated = (newItemId: string) => {
    setNewItemOpen(false);
    // New items open in edit mode on the dedicated detail page (V2 Phase F1).
    router.push(`/data/${context.id}/items/${newItemId}`);
  };

  // Imported rows sort to page 1 (updatedAt DESC). A stale ?page= param would
  // keep the refreshed table on a page that can't show them — and it survives
  // browser reloads, so it reads as "the import didn't work". Drop it.
  const onImported = () => {
    void refetch();
    const url = new URLSearchParams(params?.toString() ?? "");
    if (!url.has("page")) return;
    url.delete("page");
    const q = url.toString();
    router.replace(q ? `${pathname}?${q}` : pathname, { scroll: false });
  };

  const onRetryImport = (job: ImportJobView) => {
    setRetryJob(job);
    setImportOpen(true);
  };

  const handleImportOpenChange = (next: boolean) => {
    setImportOpen(next);
    // The dialog's own effect consumes `retryJob` once per open; clearing it
    // here (rather than inside the dialog) keeps it this component's state
    // to own, and stops a stale job from being retried again next open.
    if (!next) setRetryJob(null);
  };

  return (
    <PageShell variant="full-bleed">
      <HealthContext.Provider value={health}>
        <div className="flex flex-col gap-5 p-4 pb-5 md:px-8 lg:px-10 lg:pt-7">
          <nav
            aria-label={t("library.folders.location")}
            className="flex flex-wrap items-center gap-1 text-[13px] text-muted-foreground"
          >
            <Link href="/data" className="hover:text-primary">
              {tNav("knowledge")}
            </Link>
            {trail.map((f) => (
              <React.Fragment key={f.id}>
                <ChevronRight className="size-3" />
                <Link
                  href={folderLocation(f.id)}
                  className="max-w-full truncate hover:text-primary"
                >
                  {f.name}
                </Link>
              </React.Fragment>
            ))}
            <ChevronRight className="size-3" />
          </nav>
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex min-w-0 flex-1 items-center gap-3 lg:gap-5">
              <Book
                cover={coverFor(context.id, health.management?.cover)}
                large
              />
              <div className="min-w-0">
                <div className="flex items-center gap-2">
                  <h1
                    className="truncate text-[22px] font-semibold tracking-tight lg:text-[27px]"
                    title={context.name}
                  >
                    {context.name}
                  </h1>
                  <button
                    type="button"
                    className="shrink-0 rounded-lg p-2 text-muted-foreground hover:bg-muted aria-pressed:text-primary"
                    aria-label={u(pinned ? "unpin" : "pin", {
                      name: context.name,
                    })}
                    aria-pressed={pinned}
                    onClick={() => toggle(context.id)}
                  >
                    <Pin
                      className={
                        pinned
                          ? "size-4 rotate-45 fill-current"
                          : "size-4 rotate-45"
                      }
                    />
                  </button>
                </div>
                {context.description && (
                  <p
                    title={context.description}
                    className="hidden truncate text-sm text-muted-foreground sm:block"
                  >
                    {context.description}
                  </p>
                )}
              </div>
            </div>
            {canWrite && (
              <>
                <KnowledgeBaseAction contextId={context.id} />
                <div className="fixed inset-x-0 bottom-0 z-30 flex gap-2 border-t bg-background p-4 pb-[max(1rem,env(safe-area-inset-bottom))] [&_button]:flex-1 [&_button]:rounded-lg md:static md:border-0 md:p-0 md:[&_button]:flex-none">
                  <Button variant="outline" onClick={() => setImportOpen(true)}>
                    <Upload aria-hidden="true" className="mr-2 size-4" />
                    {t("workspace.import.trigger")}
                  </Button>
                  <Button onClick={() => create()}>
                    <Plus aria-hidden="true" className="mr-2 size-4" />
                    {t("workspace.newItem")}
                  </Button>
                </div>
              </>
            )}
          </div>
          <Tabs
            value={tab}
            onValueChange={(v) => setTab(v as WorkspaceTab)}
            className="flex items-center justify-between gap-2 border-b"
          >
            <TabsList className="h-auto min-w-0 justify-start gap-4 overflow-x-auto rounded-none bg-transparent p-0 md:gap-7 [&>button]:h-11 [&>button]:rounded-none [&>button]:border-b-2 [&>button]:border-transparent [&>button]:p-0 [&>button]:text-[13px] [&>button[data-state=active]]:border-primary [&>button[data-state=active]]:text-primary [&>button[data-state=active]]:shadow-none">
              <TabsTrigger value="items">
                {t("workspace.tabs.items")}
                {health.item_count != null && (
                  <span className="ml-1.5 hidden rounded bg-primary/10 px-1.5 text-xs sm:inline">
                    {health.item_count}
                  </span>
                )}
              </TabsTrigger>
              <TabsTrigger value="pipeline">
                {t("workspace.tabs.pipeline")}
              </TabsTrigger>
              {canReadAgents && (
                <TabsTrigger value="agents">
                  {u("agents")}{" "}
                  {agents.length > 0 && (
                    <span className="ml-1.5 hidden rounded bg-muted px-1.5 text-xs sm:inline">
                      {agents.length}
                    </span>
                  )}
                </TabsTrigger>
              )}
              <TabsTrigger value="entities">
                {t("workspace.tabs.entities")}
              </TabsTrigger>
              <TabsTrigger value="map">{t("workspace.tabs.map")}</TabsTrigger>
            </TabsList>
            {canReadAgents && (canConnect || agents.length > 0) && (
              <button
                className="hidden min-w-0 items-center gap-2 text-[13px] text-muted-foreground hover:text-primary lg:flex"
                onClick={() => setTab("agents")}
              >
                {agents.length ? (
                  <>
                    <AgentIcon />
                    <span className="truncate">{agents[0].name}</span>
                    {agents.length > 1 && "+" + (agents.length - 1)}
                  </>
                ) : (
                  <>
                    <Plus className="size-4" />
                    {u("connect")}
                  </>
                )}
              </button>
            )}
          </Tabs>
        </div>

        <div className="flex min-h-0 flex-1 flex-col px-4 pb-24 md:px-8 md:pb-8 lg:px-10">
          {tab === "items" && searchParams.view !== "archived" && (
            <SearchHealth context={context} />
          )}
          {tab === "agents" ? (
            <Connections
              context={context}
              agents={agents}
              canConnect={canConnect}
            />
          ) : tab === "items" ? (
            <ItemsTab
              context={context}
              view={searchParams.view === "archived" ? "archived" : "active"}
              page={
                searchParams.page &&
                !Number.isNaN(parseInt(searchParams.page, 10))
                  ? parseInt(searchParams.page, 10)
                  : 1
              }
              search={searchParams.search ?? ""}
              selectedItemId={searchParams.item ?? null}
              onOpenCreate={create}
              onOpenImport={() => setImportOpen(true)}
            />
          ) : tab === "pipeline" ? (
            <PipelineTab
              context={context}
              onRetryImport={canWrite ? onRetryImport : undefined}
            />
          ) : tab === "map" ? (
            <ContextMapCard
              contextId={context.id}
              groupField={groupField}
              itemHref={itemHref}
              titleKey="knowledge"
            />
          ) : (
            <ContextEntityTypes context={context.id} />
          )}
        </div>

        {canWrite && (
          <NewItemDialog
            initial={initial}
            open={newItemOpen}
            onOpenChange={setNewItemOpen}
            context={context}
            onCreated={onCreated}
          />
        )}
        {canWrite && (
          <ImportWizardDialog
            open={importOpen}
            onOpenChange={handleImportOpenChange}
            context={context}
            onImported={onImported}
            retryJob={retryJob}
          />
        )}
      </HealthContext.Provider>
    </PageShell>
  );
}
