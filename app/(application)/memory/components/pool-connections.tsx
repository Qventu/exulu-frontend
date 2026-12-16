"use client";

import { useApolloClient, useMutation } from "@apollo/client";
import {
  Check,
  ChevronRight,
  CircleAlert,
  Loader2,
  Search,
} from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { UserContext } from "@/app/(application)/authenticated";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { can } from "@/lib/rights";
import { isDemoMode } from "@/lib/demo/flag";
import { cn } from "@/lib/utils";
import { MEMORY_DIRECTORY, GET_AGENT_POOL, SET_AGENT_MEMORY } from "../queries";
import type { MemoryBase } from "./memory-bases-data";
import { PoolArt, poolSeed } from "./pool-art";

export type PoolAgent = {
  id: string;
  name: string;
  memory: string | null;
  active: boolean;
};
type Pool = Pick<MemoryBase, "id" | "name">;
export type Selection =
  | { kind: "pool"; pool: Pool; created?: boolean }
  | { kind: "agent"; agent: PoolAgent; target?: string };

export function usePoolAccess() {
  const user = React.useContext(UserContext)?.user;
  const connect =
    !!user && !isDemoMode() && can(user, { area: "agents", level: "write" });
  return {
    connect,
    create: connect && can(user, { area: "knowledge", level: "write" }),
  };
}

export function useAgentDirectory(enabled = true) {
  const client = useApolloClient();
  const [agents, setAgents] = React.useState<PoolAgent[]>([]);
  const [loading, setLoading] = React.useState(enabled);
  const [error, setError] = React.useState(false);
  const [revision, reload] = React.useReducer((n) => n + 1, 0);
  React.useEffect(() => {
    if (!enabled) return;
    let active = true;
    async function load() {
      setError(false);
      setLoading(true);
      const all = new Map<string, PoolAgent>();
      for (let page = 1; active; page++) {
        const { data } = await client.query<{
          agentsPagination: {
            items: PoolAgent[];
            pageInfo: { hasNextPage: boolean };
          };
        }>({
          query: MEMORY_DIRECTORY,
          variables: { page, limit: 100 },
          fetchPolicy: "no-cache",
        });
        const before = all.size;
        for (const row of data.agentsPagination.items)
          all.set(row.id, { ...row, memory: row.memory || null });
        if (!data.agentsPagination.pageInfo.hasNextPage || before === all.size)
          break;
      }
      if (active) setAgents([...all.values()]);
    }
    void load()
      .catch(() => {
        if (active) setError(true);
      })
      .finally(() => {
        if (active) setLoading(false);
      });
    return () => {
      active = false;
    };
  }, [enabled, client, revision]);
  return { agents, loading, error, reload };
}

const hues = [
  "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  "bg-cyan-500/15 text-cyan-700 dark:text-cyan-300",
  "bg-amber-500/15 text-amber-700 dark:text-amber-300",
  "bg-rose-500/15 text-rose-700 dark:text-rose-300",
  "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
];
export function AgentMonogram({ name }: { name: string }) {
  return (
    <span
      aria-hidden
      className={cn(
        "inline-grid size-9 shrink-0 place-items-center rounded-xl text-[12px] font-semibold",
        hues[poolSeed(name) % hues.length],
      )}
    >
      {name
        .trim()
        .split(/\s+/)
        .slice(0, 2)
        .map((s) => Array.from(s)[0])
        .join("")
        .toUpperCase()}
    </span>
  );
}

export function ConnectionDialog({
  selection,
  pools,
  directory,
  onClose,
  onRefresh,
}: {
  selection: Selection;
  pools: MemoryBase[];
  directory: ReturnType<typeof useAgentDirectory>;
  onClose: () => void;
  onRefresh: () => void;
}) {
  const t = useTranslations("memory.pools");
  const client = useApolloClient();
  const [setPool] = useMutation<{
    agentsUpdateOneById: { item: { id: string; memory: string | null } };
  }>(SET_AGENT_MEMORY);
  const [search, setSearch] = React.useState("");
  const [changes, setChanges] = React.useState<Map<string, string | null>>(
    () => {
      const initial = new Map<string, string | null>();
      if (selection.kind === "agent" && selection.target)
        initial.set(selection.agent.id, selection.target);
      return initial;
    },
  );
  const [saving, setSaving] = React.useState(false);
  const [failure, setFailure] = React.useState("");
  const { agents, error, loading, reload } = directory;
  const editing = selection.kind === "pool" ? selection.pool : null;
  const single =
    selection.kind === "agent"
      ? (agents.find((a) => a.id === selection.agent.id) ?? selection.agent)
      : null;
  const justCreated = selection.kind === "pool" && selection.created;
  const available = pools.filter((p) => p.valid && !p.missingFromCode);
  const label = (id: string | null) =>
    id
      ? (pools.find((p) => p.id === id)?.name ?? t("unavailablePool"))
      : t("notConnected");
  const proposed =
    single && changes.has(single.id)
      ? changes.get(single.id)!
      : (single?.memory ?? null);
  const pending = agents.filter((a) => changes.has(a.id));
  const affected = pending.filter((a) => a.memory);
  const matches = (text: string) =>
    text.toLowerCase().includes(search.trim().toLowerCase());
  function change(agent: PoolAgent, destination: string | null) {
    const next = new Map(changes);
    if (destination === agent.memory) next.delete(agent.id);
    else next.set(agent.id, destination);
    setChanges(next);
    setFailure("");
  }
  async function save() {
    if (saving || !pending.length) return;
    setSaving(true);
    setFailure("");
    const failed: string[] = [];
    for (const agent of pending) {
      try {
        // A stale dialog must never silently replace a newly selected pool.
        const { data } = await client.query<{
          agentById: Pick<PoolAgent, "memory"> | null;
        }>({
          query: GET_AGENT_POOL,
          variables: { id: agent.id },
          fetchPolicy: "no-cache",
        });
        const memory = changes.get(agent.id) ?? null;
        if (!data.agentById) throw new Error();
        const current = data.agentById.memory || null;
        if (current === memory) continue;
        if (current !== agent.memory) throw new Error();
        const result = await setPool({ variables: { id: agent.id, memory } });
        const item = result.data?.agentsUpdateOneById?.item;
        if (!item || (item.memory || null) !== memory) throw new Error();
      } catch {
        failed.push(agent.name);
      }
    }
    setSaving(false);
    onRefresh();
    if (failed.length) {
      setChanges(new Map());
      setFailure(t("saveFailed", { names: failed.join(", ") }));
      return;
    }
    toast.success(t("saved"));
    onClose();
  }
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !saving) onClose();
      }}
    >
      <DialogContent className="flex max-h-[90dvh] w-[calc(100%-2rem)] flex-col gap-0 overflow-hidden rounded-xl p-0">
        <div className="px-6 pb-3 pt-6">
          {justCreated && (
            <p className="mb-2 flex items-center gap-1.5 text-xs font-medium text-emerald-600 dark:text-emerald-400">
              <Check className="size-4" />
              {t("created")}
            </p>
          )}
          <DialogTitle className="break-words pr-6 text-xl">
            {editing
              ? t("manageTitle", { name: editing.name })
              : t("agentTitle", { name: single!.name })}
          </DialogTitle>
          <DialogDescription className="mt-1.5">
            {t(editing ? "manageHint" : "agentHint")}
          </DialogDescription>
          <div className="relative mt-4">
            <Search className="absolute left-3 top-3 size-4 text-muted-foreground" />
            <Input
              type="search"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              aria-label={t(editing ? "searchAgents" : "searchByPool")}
              placeholder={t(editing ? "searchAgents" : "searchByPool")}
              className="pl-9"
            />
          </div>
        </div>
        <div className="min-h-16 overflow-y-auto px-4 pb-4">
          {loading ? (
            <p className="p-3 text-sm" role="status">
              {t("loading")}
            </p>
          ) : error ? (
            <button onClick={reload} className="p-3 text-sm text-primary">
              {t("retry")}
            </button>
          ) : editing ? (
            <>
              {!agents.some((a) => matches(a.name)) && (
                <p className="p-3 text-sm text-muted-foreground">
                  {t(agents.length ? "noResults" : "noAgents")}
                </p>
              )}
              {agents
                .filter((a) => matches(a.name))
                .map((agent) => {
                  const selected =
                    (changes.has(agent.id)
                      ? changes.get(agent.id)
                      : agent.memory) === editing.id;
                  return (
                    <button
                      key={agent.id}
                      type="button"
                      aria-pressed={selected}
                      disabled={saving}
                      className="flex w-full items-center gap-3 rounded-lg px-2 py-2 text-left hover:bg-muted"
                      onClick={() =>
                        change(
                          agent,
                          selected
                            ? agent.memory === editing.id
                              ? null
                              : agent.memory
                            : editing.id,
                        )
                      }
                    >
                      <AgentMonogram name={agent.name} />
                      <span className="min-w-0 flex-1">
                        <span className="block truncate text-sm font-medium">
                          {agent.name}
                        </span>
                        <span className="block truncate text-xs text-muted-foreground">
                          {label(agent.memory)}
                        </span>
                      </span>
                      <span
                        className={cn(
                          "grid size-5 place-items-center rounded-md border",
                          selected &&
                            "border-primary bg-primary text-primary-foreground",
                        )}
                      >
                        {selected && <Check className="size-3.5" />}
                      </span>
                    </button>
                  );
                })}
            </>
          ) : single ? (
            <div role="radiogroup" aria-label={t("choosePool")}>
              {available
                .filter((p) => matches(p.name))
                .map((pool) => (
                  <label
                    key={pool.id}
                    className="flex w-full cursor-pointer items-center gap-3 rounded-lg px-2 py-2 text-left text-sm hover:bg-muted focus-within:ring-2 focus-within:ring-ring has-[:checked]:bg-primary/10"
                  >
                    <input
                      type="radio"
                      name="pool"
                      className="sr-only"
                      value={pool.id}
                      disabled={saving}
                      checked={proposed === pool.id}
                      onChange={() => change(single, pool.id)}
                    />
                    <span className="size-10 shrink-0">
                      <PoolArt name={pool.name} small />
                    </span>
                    <span className="min-w-0 flex-1 truncate">{pool.name}</span>
                    {pool.id === single.memory && (
                      <span className="text-xs text-muted-foreground">
                        {t("current")}
                      </span>
                    )}
                    {proposed === pool.id && (
                      <Check className="size-4 text-primary" />
                    )}
                  </label>
                ))}
              {!available.some((p) => matches(p.name)) && (
                <p className="p-3 text-sm text-muted-foreground">
                  {t("noResults")}
                </p>
              )}
              {single.memory && (
                <label className="mt-2 flex w-full cursor-pointer items-center justify-between rounded-lg border px-3 py-2 text-sm hover:bg-muted focus-within:ring-2 focus-within:ring-ring has-[:checked]:bg-primary/10">
                  <input
                    type="radio"
                    name="pool"
                    className="sr-only"
                    value=""
                    checked={!proposed}
                    disabled={saving}
                    onChange={() => change(single, null)}
                  />
                  {t("disconnect")}
                  {!proposed && <Check className="size-4" />}
                </label>
              )}
            </div>
          ) : null}
        </div>
        <div className="space-y-3 border-t p-4">
          {!!affected.length && (
            <div className="max-h-28 space-y-1 overflow-y-auto rounded-lg bg-amber-500/10 p-3 text-xs">
              <p className="flex gap-2 font-medium">
                <CircleAlert className="size-4 shrink-0" />
                {t("keepMemories")}
              </p>
              {affected.map((a) => (
                <p key={a.id} className="break-words">
                  {a.name} · {label(a.memory)}{" "}
                  <ChevronRight className="inline size-3" />{" "}
                  {label(changes.get(a.id) ?? null)}
                </p>
              ))}
            </div>
          )}
          {failure && (
            <p className="text-sm text-destructive" role="alert">
              {failure}
            </p>
          )}
          <div className="flex flex-wrap justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={saving}
              onClick={onClose}
            >
              {t(justCreated ? "skip" : "cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => void save()}
              disabled={saving || loading || error || !pending.length}
            >
              {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
              {t(affected.length ? "confirmChanges" : "connectCount", {
                count: pending.length,
              })}
            </Button>
          </div>
        </div>
      </DialogContent>
    </Dialog>
  );
}
