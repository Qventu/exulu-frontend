"use client";

import { useQuery } from "@apollo/client";
import {
  ArrowUpRight,
  Brain,
  Check,
  ChevronDown,
  ChevronRight,
  CircleAlert,
  Clock,
  GripVertical,
  Layers,
  Link2,
  Lock,
  Plus,
  Search,
  Users,
} from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";
import { PageShell } from "@/components/primitives/page-shell";
import { RelativeTime } from "@/components/primitives/relative-time";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Skeleton } from "@/components/ui/skeleton";
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu";
import { isDemoMode } from "@/lib/demo/flag";
import { cn } from "@/lib/utils";
import { GET_MEMORY_AGENT_COUNT, GET_MEMORY_BASES } from "../queries";
import {
  type BaseFilterMode,
  type MemoryBase,
  baseState,
  filterBases,
  overviewTotals,
} from "./memory-bases-data";
import { PoolArt } from "./pool-art";
import { CreatePool } from "./create-pool";
import {
  AgentMonogram,
  ConnectionDialog,
  useAgentDirectory,
  usePoolAccess,
  type PoolAgent,
  type Selection,
} from "./pool-connections";

function PoolCard({
  pool,
  edit,
  dragging,
  drop,
}: {
  pool: MemoryBase;
  edit?: () => void;
  dragging: PoolAgent | null;
  drop: (id: string) => void;
}) {
  const t = useTranslations("memory");
  const state = baseState(pool);
  const invalid = state === "invalid" || state === "missingFromCode";
  const [over, setOver] = React.useState(false);
  const allowed = !!dragging && !invalid && dragging.memory !== pool.id;
  const accept = (event: React.DragEvent) => {
    if (!allowed) return;
    event.preventDefault();
    event.dataTransfer.dropEffect = "link";
    setOver(true);
  };
  const stats = pool.stats;
  const path = `/memory/${encodeURIComponent(pool.id)}`;
  const title = <span className="break-words">{pool.name}</span>;
  return (
    <article
      aria-label={pool.name}
      onDragEnter={accept}
      onDragOver={accept}
      onDragLeave={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget as Node | null))
          setOver(false);
      }}
      onDrop={(e) => {
        if (!allowed) return;
        e.preventDefault();
        setOver(false);
        drop(pool.id);
      }}
      className={cn(
        "group relative min-w-0 overflow-hidden rounded-2xl border bg-card shadow-sm transition-colors",
        allowed && "border-primary/60",
        over && allowed && "ring-2 ring-primary",
      )}
    >
      <div className="relative isolate overflow-hidden bg-gradient-to-br from-transparent via-transparent to-primary/[.06]">
        <div className="absolute -right-2 top-1/2 -z-10 h-48 w-[37%] -translate-y-1/2 sm:right-1 sm:h-48 [mask-image:linear-gradient(to_right,transparent,black_15%)]">
          <PoolArt name={pool.name} />
        </div>
        <div className="flex min-h-[160px] w-[66%] flex-col items-start justify-center gap-2 p-4 pr-0 sm:min-h-[185px] sm:p-6 sm:pr-0">
          <div
            className={cn(
              "inline-flex items-center gap-1.5 text-xs font-medium",
              invalid
                ? "text-amber-700 dark:text-amber-400"
                : "text-muted-foreground",
            )}
          >
            {invalid ? (
              <CircleAlert className="size-4" />
            ) : (
              <span
                className={cn(
                  "size-2 rounded-full",
                  pool.agents.length
                    ? "bg-emerald-500"
                    : "bg-muted-foreground/60",
                )}
              />
            )}
            {invalid
              ? t("pools.review")
              : pool.agents.length
                ? t("pools.inUse", { count: pool.agents.length })
                : t("pools.notConnected")}
          </div>
          <h3 className="max-w-full text-xl font-semibold leading-tight tracking-tight sm:text-2xl">
            {pool.missingFromCode ? (
              title
            ) : (
              <Link
                className="rounded-sm hover:text-primary focus-visible:ring-2 focus-visible:ring-ring"
                href={path}
              >
                {title}
                <ArrowUpRight className="ml-1 inline-block size-[18px] align-baseline text-muted-foreground" />
              </Link>
            )}
          </h3>
          {invalid ? (
            <p className="break-words text-sm text-muted-foreground">
              {pool.missingFromCode
                ? t("base.missingFromCode")
                : t("base.invalid", { fields: pool.missing.join(", ") })}
            </p>
          ) : (
            pool.description && (
              <p
                title={pool.description}
                className="line-clamp-3 max-w-full break-words text-[13px] leading-5 text-muted-foreground sm:text-sm"
              >
                {pool.description}
              </p>
            )
          )}
        </div>
      </div>
      <div className="mx-4 grid grid-cols-3 gap-3 border-y py-4 sm:mx-6 sm:gap-6">
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:text-[13px]">
            <Brain className="hidden size-4 sm:block" />
            {t("stats.memories")}
          </div>
          {!pool.missingFromCode && stats ? (
            <Link
              href={path + "?tab=memories"}
              aria-label={`${pool.name} · ${t("pools.memoryCount", { count: stats.total })}`}
              className="mt-1 inline-block text-base font-semibold tabular-nums hover:text-primary"
            >
              {stats.total.toLocaleString()}
            </Link>
          ) : (
            <p className="mt-1">—</p>
          )}
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:text-[13px]">
            <Users className="hidden size-4 sm:block" />
            {t("stats.contributors")}
          </div>
          <p className="mt-1 text-base font-semibold tabular-nums">
            {stats?.contributors.toLocaleString() ?? "—"}
          </p>
        </div>
        <div className="min-w-0">
          <div className="flex items-center gap-1.5 text-[12px] text-muted-foreground sm:text-[13px]">
            <Clock className="hidden size-4 sm:block" />
            {t("stats.lastSaved")}
          </div>
          <p className="mt-1 text-sm font-medium leading-6">
            {stats?.lastSavedAt ? (
              <RelativeTime date={stats.lastSavedAt} />
            ) : stats ? (
              t("stats.never")
            ) : (
              "—"
            )}
          </p>
        </div>
      </div>
      <div className="flex flex-wrap items-center justify-between gap-3 p-4 sm:px-6">
        {pool.agents.length ? (
          <div className="flex min-w-0 basis-full items-center gap-2 sm:flex-1">
            <div className="flex shrink-0 -space-x-2">
              {pool.agents.slice(0, 3).map((a) => (
                <span
                  key={a.id}
                  className="overflow-hidden rounded-xl bg-card ring-2 ring-card"
                >
                  <AgentMonogram name={a.name} />
                </span>
              ))}
            </div>
            <span
              title={pool.agents.map((a) => a.name).join(", ")}
              className="truncate text-sm font-medium"
            >
              {pool.agents
                .slice(0, 2)
                .map((a) => a.name)
                .join(", ")}
              {pool.agents.length > 2 && ` +${pool.agents.length - 2}`}
            </span>
          </div>
        ) : edit && !invalid ? (
          <Link
            className="inline-flex items-center gap-1 text-sm font-medium text-muted-foreground hover:text-foreground"
            href={path}
          >
            {t("pools.open")} <ChevronRight className="size-4" />
          </Link>
        ) : (
          <span className="text-[13px] text-muted-foreground">
            {t("base.notUsed")}
          </span>
        )}
        {edit && !invalid ? (
          <Button
            type="button"
            variant="outline"
            size="sm"
            className="gap-1.5 rounded-lg"
            onClick={edit}
          >
            <Link2 className="size-4" />
            {t(pool.agents.length ? "pools.manage" : "pools.connect")}
          </Button>
        ) : (
          !pool.missingFromCode && (
            <Link className="text-sm text-primary" href={path}>
              {t("pools.open")}
            </Link>
          )
        )}
      </div>
      {allowed && over && (
        <div className="pointer-events-none absolute inset-0 z-10 grid place-items-center rounded-2xl bg-primary/10">
          <span className="max-w-[90%] truncate rounded-xl bg-primary px-4 py-2 text-sm text-primary-foreground shadow-md">
            {t("pools.drop", { agent: dragging.name })}
          </span>
        </div>
      )}
    </article>
  );
}

export function MemoryOverview() {
  const t = useTranslations("memory");
  const access = usePoolAccess();
  const demo = isDemoMode();
  const [search, setSearch] = React.useState("");
  const [mode, setMode] = React.useState<BaseFilterMode>("all");
  const [creating, setCreating] = React.useState(false);
  const [selection, setSelection] = React.useState<Selection | null>(null);
  const [dragging, setDragging] = React.useState<PoolAgent | null>(null);
  const [agentSearch, setAgentSearch] = React.useState("");
  const [freeOnly, setFreeOnly] = React.useState(false);
  const [newest, setNewest] = React.useState<string>();
  const bases = useQuery<{ memoryBases: MemoryBase[] }>(GET_MEMORY_BASES, {
    fetchPolicy: "cache-and-network",
  });
  const totals = useQuery<{ memoryAgentCount: number }>(
    GET_MEMORY_AGENT_COUNT,
    { fetchPolicy: "cache-and-network" },
  );
  const directory = useAgentDirectory(!demo);
  const all = bases.data?.memoryBases ?? [];
  const summary = overviewTotals(all, totals.data?.memoryAgentCount ?? 0);
  const rows = filterBases(all, search, mode).sort(
    (a, b) => Number(b.id === newest) - Number(a.id === newest),
  );
  const agents = demo
    ? all.flatMap((pool) =>
        pool.agents.map((agent) => ({
          ...agent,
          active: true,
          memory: pool.id,
        })),
      )
    : directory.agents;
  const visible = agents.filter(
    (agent) =>
      (!freeOnly || !agent.memory) &&
      agent.name.toLowerCase().includes(agentSearch.trim().toLowerCase()),
  );
  const valid = all.some((p) => p.valid && !p.missingFromCode);
  const busy = bases.loading && !bases.data;
  function refresh() {
    directory.reload();
    void bases.refetch().catch(() => toast.error(t("pools.loadError")));
  }
  const createButton = access.create && (
    <Button onClick={() => setCreating(true)} className="gap-2 rounded-lg">
      <Plus className="size-4" />
      {t("pools.new")}
    </Button>
  );
  return (
    <PageShell className="min-w-0 space-y-7">
      <header className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold tracking-tight sm:text-3xl">
            {t("title")}
          </h1>
          <p className="mt-2 text-sm text-muted-foreground">
            {t("pools.intro")}
          </p>
        </div>
        {(busy || !!all.length) && createButton}
      </header>
      <div className="flex flex-wrap items-center gap-x-6 gap-y-2 border-y py-4 text-sm">
        {busy ? (
          <Skeleton className="h-6 w-80 max-w-full" />
        ) : bases.error ? (
          <span role="alert">{t("pools.loadError")}</span>
        ) : (
          <>
            <span className="flex items-center gap-2">
              <Layers className="size-4 text-muted-foreground" />
              {t("pools.poolCount", { count: summary.bases })}
            </span>
            <span className="flex items-center gap-2">
              <Brain className="size-4 text-muted-foreground" />
              {t("pools.memoryCount", { count: summary.memories })}
            </span>
            <a
              href="#memory-agents"
              className="flex items-center gap-2 hover:underline"
            >
              <Users className="size-4 text-muted-foreground" />
              {totals.data
                ? t("pools.connectedCount", {
                    count: summary.agentsWithMemory,
                    total: summary.agentCount,
                  })
                : t("pools.inUse", { count: summary.agentsWithMemory })}
            </a>
          </>
        )}
      </div>
      <div className="grid min-w-0 items-start gap-8 lg:grid-cols-[minmax(0,1.8fr)_minmax(290px,1fr)] xl:gap-10">
        <section
          className="min-w-0 space-y-4"
          aria-label={t("pools.title")}
          data-demo-id="memory-bases"
        >
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="text-lg font-semibold tracking-tight">
              {t("pools.title")}
            </h2>
            <div className="flex w-full min-w-0 gap-2 sm:w-auto sm:flex-1 sm:justify-end">
              <div className="relative min-w-0 flex-1 sm:max-w-[252px]">
                <Search className="absolute left-3 top-2.5 size-4 text-muted-foreground" />
                <Input
                  type="search"
                  value={search}
                  onChange={(e) => setSearch(e.target.value)}
                  aria-label={t("pools.searchPools")}
                  placeholder={t("pools.searchPools")}
                  className="h-9 pl-9 text-sm"
                />
              </div>
              <DropdownMenu>
                <DropdownMenuTrigger asChild>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    className="h-9 gap-2"
                  >
                    {t(`filter.${mode}`)}
                    <ChevronDown className="size-3.5" />
                  </Button>
                </DropdownMenuTrigger>
                <DropdownMenuContent align="end">
                  {(["all", "inUse", "unused"] as const).map((m) => (
                    <DropdownMenuItem
                      key={m}
                      onSelect={() => setMode(m)}
                      className="justify-between gap-4"
                    >
                      {t(`filter.${m}`)}
                      {mode === m && <Check className="size-4" />}
                    </DropdownMenuItem>
                  ))}
                </DropdownMenuContent>
              </DropdownMenu>
            </div>
          </div>
          {busy ? (
            <Skeleton className="h-80 rounded-2xl" />
          ) : bases.error ? (
            <Button
              variant="outline"
              onClick={() =>
                void bases
                  .refetch()
                  .catch(() => toast.error(t("pools.loadError")))
              }
            >
              {t("pools.retry")}
            </Button>
          ) : rows.length ? (
            rows.map((pool) => (
              <PoolCard
                key={pool.id}
                pool={pool}
                dragging={dragging}
                edit={
                  access.connect
                    ? () => setSelection({ kind: "pool", pool })
                    : undefined
                }
                drop={(target) => {
                  if (dragging) {
                    setSelection({ kind: "agent", agent: dragging, target });
                    setDragging(null);
                  }
                }}
              />
            ))
          ) : (
            <div className="flex min-h-72 flex-col items-center justify-center gap-3 rounded-2xl border border-dashed px-6 py-8 text-center">
              {!all.length && (
                <div className="h-28 w-36">
                  <PoolArt name="Memory" />
                </div>
              )}
              <h3 className="text-lg font-semibold">
                {t(all.length ? "pools.noResults" : "pools.empty")}
              </h3>
              {all.length ? (
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => {
                    setSearch("");
                    setMode("all");
                  }}
                >
                  {t("pools.clear")}
                </Button>
              ) : (
                <>
                  <p className="max-w-sm text-sm text-muted-foreground">
                    {t(access.create ? "pools.emptyHelp" : "pools.askAdmin")}
                  </p>
                  {createButton}
                </>
              )}
            </div>
          )}
          {!!all.length && (
            <p className="flex gap-2 text-xs leading-5 text-muted-foreground">
              <Lock className="mt-0.5 size-3.5 shrink-0" />
              {t("countsNote")}
            </p>
          )}
        </section>
        <aside
          id="memory-agents"
          className="min-w-0 space-y-4 lg:sticky lg:top-5"
          aria-label={t("pools.agents")}
        >
          <div className="flex h-9 items-center justify-between gap-2">
            <h2 className="text-lg font-semibold tracking-tight">
              {t("pools.agents")}
            </h2>
            <button
              type="button"
              aria-pressed={freeOnly}
              onClick={() => setFreeOnly((v) => !v)}
              className={cn(
                "rounded-md border px-2 py-1 text-xs font-medium text-muted-foreground hover:bg-muted",
                freeOnly && "bg-primary/10 text-primary",
              )}
            >
              {t("pools.unassigned")}{" "}
              <span className="ml-1 tabular-nums">
                {directory.loading
                  ? "…"
                  : agents.filter((a) => !a.memory).length}
              </span>
            </button>
          </div>
          <div className="overflow-hidden rounded-2xl border bg-card shadow-sm">
            <div className="relative border-b">
              <Search className="absolute left-4 top-[15px] size-4 text-muted-foreground" />
              <Input
                type="search"
                value={agentSearch}
                onChange={(e) => setAgentSearch(e.target.value)}
                aria-label={t("pools.searchAgents")}
                placeholder={t("pools.searchAgents")}
                className="h-12 rounded-none border-none bg-transparent pl-11 text-sm shadow-none focus-visible:ring-inset"
              />
            </div>
            <div className="max-h-[55dvh] divide-y overflow-y-auto">
              {directory.loading ? (
                <Skeleton className="m-4 h-40" />
              ) : directory.error ? (
                <div className="space-y-2 p-5 text-sm" role="alert">
                  <p>{t("pools.agentError")}</p>
                  <Button
                    size="sm"
                    variant="outline"
                    onClick={directory.reload}
                  >
                    {t("pools.retry")}
                  </Button>
                </div>
              ) : !visible.length ? (
                <p className="p-6 text-sm text-muted-foreground">
                  {t(agents.length ? "pools.noResults" : "pools.noAgents")}
                </p>
              ) : (
                visible.map((agent) => {
                  const linked = all.find((p) => p.id === agent.memory);
                  const enabled = access.connect && (valid || !!agent.memory);
                  return (
                    <button
                      type="button"
                      key={agent.id}
                      disabled={!enabled}
                      draggable={enabled}
                      onDragStart={(e) => {
                        if (!enabled) return;
                        e.dataTransfer.effectAllowed = "link";
                        e.dataTransfer.setData(
                          "application/x-exulu-memory-agent",
                          agent.id,
                        );
                        setDragging(agent);
                      }}
                      onDragEnd={() => setDragging(null)}
                      onClick={() => setSelection({ kind: "agent", agent })}
                      className="group flex w-full min-w-0 items-center gap-3 p-3 text-left enabled:cursor-grab enabled:hover:bg-accent/50 enabled:active:cursor-grabbing sm:p-4"
                    >
                      <AgentMonogram name={agent.name} />
                      <span className="min-w-0 flex-1">
                        <span
                          className="block truncate text-sm font-medium"
                          title={agent.name}
                        >
                          {agent.name}
                        </span>
                        <span
                          className={cn(
                            "mt-0.5 block truncate text-xs text-muted-foreground",
                            linked?.valid &&
                              "text-violet-700 dark:text-violet-300",
                          )}
                        >
                          {agent.memory
                            ? (linked?.name ?? t("pools.unavailablePool"))
                            : t("pools.noPool")}
                        </span>
                      </span>
                      {enabled && (
                        <>
                          <GripVertical className="hidden size-4 text-muted-foreground group-hover:lg:block" />
                          {agent.memory ? (
                            <ChevronRight className="size-4 shrink-0 text-muted-foreground" />
                          ) : (
                            <Plus className="size-5 shrink-0 text-muted-foreground group-hover:text-primary" />
                          )}
                        </>
                      )}
                    </button>
                  );
                })
              )}
            </div>
          </div>
          {access.connect && valid && !!agents.length && (
            <p className="hidden items-start gap-2 text-xs leading-5 text-muted-foreground lg:flex">
              <GripVertical className="mt-0.5 size-4 shrink-0" />
              {t("pools.drag")}
            </p>
          )}
        </aside>
      </div>
      {creating && (
        <CreatePool
          onClose={() => setCreating(false)}
          onCreated={(pool) => {
            setCreating(false);
            setSearch("");
            setMode("all");
            setNewest(pool.id);
            setSelection({ kind: "pool", pool, created: true });
            void bases.refetch().catch(() => toast.error(t("pools.loadError")));
          }}
        />
      )}
      {selection && (
        <ConnectionDialog
          selection={selection}
          pools={all}
          directory={directory}
          onClose={() => setSelection(null)}
          onRefresh={refresh}
        />
      )}
    </PageShell>
  );
}
