"use client";

/**
 * AssignedPrompts — the prompt templates assigned to this agent (items
 * 48/49/50), as a searchable, paged list.
 *
 * The list used to render every assigned prompt at once (up to 100 cards). An
 * agent with a long list made the editor many thousands of pixels tall and
 * pushed every section below Instructions out of reach, so the list is paged
 * and searched on the server instead: one short page is on screen at a time.
 */

import { ChevronLeft, ChevronRight, Search, Settings } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { usePrompts } from "@/hooks/use-prompts";
import type { PromptLibrary } from "@/types/models/prompt-library";
import type { UserWithRole } from "@/types/models/user";

import { PromptBrowserSheet } from "./prompt-browser-sheet";

export const ASSIGNED_PROMPTS_PAGE_SIZE = 5;
const SEARCH_DEBOUNCE_MS = 250;

export function AssignedPrompts({
  agentId,
  agentName,
  user,
  renderPrompt,
}: {
  agentId: string;
  agentName: string;
  user: UserWithRole;
  /**
   * Renders one assigned prompt. Passed in by the Instructions section, which
   * owns the (lint-exempted) cross-feature PromptCard import; `onUpdate`
   * reloads the current page after an edit or delete.
   */
  renderPrompt: (prompt: PromptLibrary, onUpdate: () => void) => React.ReactNode;
}) {
  const t = useTranslations("agents");
  const tCommon = useTranslations("common");
  const [browserOpen, setBrowserOpen] = React.useState(false);
  const [page, setPage] = React.useState(1);
  const [searchInput, setSearchInput] = React.useState("");
  const [search, setSearch] = React.useState("");

  // Debounced so typing does not fire a request per keystroke. A new search
  // always starts on its first page.
  React.useEffect(() => {
    const next = searchInput.trim();
    const timer = setTimeout(() => {
      setSearch(next);
      setPage(1);
    }, SEARCH_DEBOUNCE_MS);
    return () => clearTimeout(timer);
  }, [searchInput]);

  // Server-side: assigned to this agent, optionally narrowed by name.
  const { data, previousData, loading, refetch } = usePrompts({
    page,
    limit: ASSIGNED_PROMPTS_PAGE_SIZE,
    filters: [
      { assigned_agents: { contains: agentId } },
      ...(search ? [{ name: { contains: search } }] : []),
    ],
  });

  // The client runs without a cache, so `data` is empty while the next page
  // or search loads. Keep the previous page on screen instead of collapsing
  // the list to a loading line (and the page height with it).
  const result = (data ?? previousData)?.prompt_libraryPagination;
  const prompts = result?.items ?? [];
  const pageInfo = result?.pageInfo;
  const pageCount = Math.max(1, pageInfo?.pageCount ?? 1);

  // The header counts every assigned prompt, not the search matches: remember
  // the count from the last unsearched answer.
  const [total, setTotal] = React.useState<number | null>(null);
  const unsearchedCount =
    !search && data ? data.prompt_libraryPagination.pageInfo.itemCount : null;
  if (unsearchedCount !== null && unsearchedCount !== total) {
    setTotal(unsearchedCount);
  }

  // Unassigning the last prompt on the last page leaves that page empty.
  if (data && page > pageCount) {
    setPage(pageCount);
  }

  const initialLoading = loading && !result;
  const hasAssigned = (total ?? 0) > 0;

  return (
    <div className="space-y-3 rounded-lg border p-4">
      <div className="flex items-start justify-between gap-3">
        <div className="space-y-0.5">
          <p className="text-sm font-medium">
            {t("editor.instructions.promptsTitle")}
          </p>
          <p className="text-sm text-muted-foreground">
            {t("editor.instructions.promptsDescription", {
              count: total ?? 0,
            })}
          </p>
        </div>
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={() => setBrowserOpen(true)}
        >
          <Settings className="mr-2 size-4" />
          {t("editor.instructions.manage")}
        </Button>
      </div>

      {/* Search appears once there is more than one page to look through, and
          stays while a search is active (its results may fit on one page). */}
      {hasAssigned &&
      ((total ?? 0) > ASSIGNED_PROMPTS_PAGE_SIZE || searchInput !== "") ? (
        <div className="relative">
          <Search
            aria-hidden="true"
            className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            type="search"
            value={searchInput}
            onChange={(event) => setSearchInput(event.target.value)}
            placeholder={t("editor.instructions.searchPrompts")}
            aria-label={t("editor.instructions.searchPrompts")}
            className="pl-9"
          />
        </div>
      ) : null}

      {initialLoading ? (
        <p className="text-sm text-muted-foreground">
          {t("editor.instructions.loadingPrompts")}
        </p>
      ) : prompts.length === 0 ? (
        <div className="rounded-md border-2 border-dashed py-6 text-center">
          <p className="text-sm text-muted-foreground">
            {search
              ? t("editor.instructions.noPromptsMatch", { query: search })
              : t("editor.instructions.noPromptsAssigned")}
          </p>
        </div>
      ) : (
        <div
          className="grid gap-3 transition-opacity duration-150 aria-busy:opacity-60"
          aria-busy={loading}
        >
          {prompts.map((prompt) => (
            <React.Fragment key={prompt.id}>
              {renderPrompt(prompt, refetch)}
            </React.Fragment>
          ))}
        </div>
      )}

      {pageCount > 1 ? (
        <div className="flex items-center justify-end gap-3">
          <span className="text-sm text-muted-foreground" aria-live="polite">
            {tCommon("pageOf", { page, count: pageCount })}
          </span>
          <div className="flex items-center gap-2">
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              onClick={() => setPage((current) => Math.max(1, current - 1))}
              disabled={page <= 1}
            >
              <span className="sr-only">{tCommon("goToPreviousPage")}</span>
              <ChevronLeft className="size-4" />
            </Button>
            <Button
              type="button"
              variant="outline"
              size="icon"
              className="size-8"
              onClick={() =>
                setPage((current) => Math.min(pageCount, current + 1))
              }
              disabled={page >= pageCount}
            >
              <span className="sr-only">{tCommon("goToNextPage")}</span>
              <ChevronRight className="size-4" />
            </Button>
          </div>
        </div>
      ) : null}

      <PromptBrowserSheet
        open={browserOpen}
        onOpenChange={setBrowserOpen}
        agentId={agentId}
        agentName={agentName}
        user={user}
        onUpdate={refetch}
      />
    </div>
  );
}
