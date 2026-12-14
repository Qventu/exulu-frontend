"use client";

import { ArrowRight, AgentIcon, FolderOpen, LayoutGrid, Star } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { FavoriteToggle } from "@/components/primitives/favorite-toggle";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { useFavouriteAgents } from "@/hooks/use-favourite-agents";
import { useFavoriteProjects } from "@/hooks/use-favourite-projects";
import {
  orderFavouriteArtifacts,
  useFavoriteArtifacts,
  useSharedArtifacts,
} from "@/hooks/use-shared-artifacts";

const destinations = {
  artifacts: { icon: LayoutGrid, href: "/artifacts" },
  projects: { icon: FolderOpen, href: "/projects" },
  agents: { icon: AgentIcon, href: "/chat?choose=1" },
};
type Kind = keyof typeof destinations;
interface Group {
  kind: Kind;
  items: { key: string; name: string; hint?: string | null; href: string }[];
  keys: string[];
  set: (key: string, wanted: boolean, position?: number) => Promise<void>;
  loading: boolean;
  error: boolean;
  retry: () => void;
}

function useGroups(): Group[] {
  const stars = useFavoriteArtifacts();
  const library = useSharedArtifacts(stars.favoriteNames.length > 0);
  const projects = useFavoriteProjects();
  const agents = useFavouriteAgents();
  const t = useTranslations("artifacts");
  return [
    {
      kind: "artifacts",
      keys: stars.favoriteNames,
      set: stars.setFavourite,
      loading: stars.loading || library.loading,
      error: stars.error || !!library.error,
      retry: () => {
        stars.retry();
        void library.refetch().catch(() => {});
      },
      items: orderFavouriteArtifacts(
        stars.favoriteNames,
        library.items.filter((item) => !item.expired && !item.archived),
      ).map((item) => ({
        key: item.name,
        name: item.displayTitle,
        hint: item.description || t(item.type.labelKey),
        href: item.href,
      })),
    },
    {
      kind: "projects",
      keys: projects.favoriteIds,
      set: projects.setFavourite,
      ...statusOf(projects),
      items: projects.favorites.map((row) => ({
        key: row.id,
        name: row.name,
        hint: row.description,
        href: `/projects/${row.id}`,
      })),
    },
    {
      kind: "agents",
      keys: agents.favouriteIds,
      set: agents.setFavourite,
      ...statusOf(agents),
      items: agents.favourites
        .filter((row) => row.active)
        .map((row) => ({
          key: row.id,
          name: row.name,
          hint: row.description,
          href: `/chat/${row.id}/new`,
        })),
    },
  ];
}

function statusOf({ loading, error, retry }: Pick<Group, "loading" | "error" | "retry">) {
  return { loading, error, retry };
}

function SavedGroup({ group }: { group: Group }) {
  const t = useTranslations("home.saved");
  const nav = useTranslations("navigation");
  const [expanded, setExpanded] = React.useState(false);
  const { kind, items, loading, error } = group;
  const Icon = destinations[kind].icon;
  if (!items.length && !error && !loading) return null;
  const shown = expanded ? items : items.slice(0, 2);

  function remove(key: string, name: string) {
    const position = group.keys.indexOf(key);
    const failed = () => {
      toast.error(t("error"));
    };
    void group.set(key, false).then(() => {
      toast(t("removed", { name }), {
        action: {
          label: t("undo"),
          onClick: () => {
            void group.set(key, true, position).catch(failed);
          },
        },
      });
    }, failed);
  }

  return (
    <section className="grid min-w-0 items-start gap-1 py-3 md:grid-cols-[8rem_minmax(0,1fr)] md:gap-4">
      <h3 className="flex items-center gap-2 px-2 text-sm font-medium text-muted-foreground md:pt-3">
        <Icon aria-hidden weight="duotone" className="destination-icon -mx-0.5 size-5 shrink-0 text-primary dark:text-violet-300" />
        {nav(kind)}
      </h3>
      <div className="min-w-0">
        {error ? (
          <div
            className="flex flex-wrap items-center gap-2 px-2 text-sm text-muted-foreground"
            role="status"
          >
            {t("load")}
            <Button variant="outline" onClick={group.retry}>
              {t("retry")}
            </Button>
          </div>
        ) : loading && !items.length ? (
          <Skeleton className="h-12 w-full" />
        ) : (
          shown.map((item) => (
            <div
              key={item.key}
              className="group flex items-center gap-1 rounded-lg hover:bg-accent/50 focus-within:bg-accent/50"
            >
              <Link
                href={item.href}
                prefetch={false}
                title={item.name}
                className="flex min-h-11 min-w-0 flex-1 items-center gap-3 rounded-lg px-2 py-2 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
              >
                <span className="min-w-0 flex-1">
                  <span className="line-clamp-2 break-words text-sm font-medium [overflow-wrap:anywhere]">
                    {item.name}
                  </span>
                  {item.hint && (
                    <span className="mt-0.5 block truncate text-xs text-muted-foreground">
                      {item.hint}
                    </span>
                  )}
                </span>
                <span className="flex shrink-0 items-center gap-2 text-xs font-medium text-primary">
                  <span className="hidden sm:inline">
                    {t(kind === "agents" ? "action" : "open")}
                  </span>
                  <ArrowRight aria-hidden className="size-4" />
                </span>
              </Link>
              <FavoriteToggle
                className="md:size-11"
                pressed
                label={t("remove", { name: item.name })}
                onToggle={() => remove(item.key, item.name)}
              />
            </div>
          ))
        )}
        {!error && items.length > 2 && (
          <Button
            variant="ghost"
            className="h-11 px-2 text-xs text-muted-foreground"
            aria-expanded={expanded}
            onClick={() => setExpanded(!expanded)}
          >
            {expanded ? t("less") : t("more", { count: items.length })}
          </Button>
        )}
      </div>
    </section>
  );
}

export function SavedWork() {
  const t = useTranslations("home.saved");
  const groups = useGroups();
  const [browse, setBrowse] = React.useState(false);
  const empty = groups.every((g) => !g.items.length && !g.loading && !g.error);
  const root = React.useRef<HTMLElement>(null);
  const focus = React.useRef<number | null>(null);
  React.useLayoutEffect(() => {
    if (focus.current === null || !root.current) return;
    const links = root.current.querySelectorAll("a");
    (
      links[Math.min(focus.current, links.length - 1)] ?? root.current.querySelector("button")
    )?.focus();
    focus.current = null;
  });
  return (
    <section
      ref={root}
      onClickCapture={(event) => {
        const target = (event.target as Element).closest("button[aria-pressed]");
        if (target)
          focus.current = Array.from(
            event.currentTarget.querySelectorAll("button[aria-pressed]"),
          ).indexOf(target);
      }}
    >
      <div className="flex min-h-11 items-center justify-between gap-2">
        <h2 className="text-lg font-semibold tracking-tight">{t("title")}</h2>
        {!empty && (
          <Button
            variant="ghost"
            className="h-11 text-sm text-muted-foreground"
            aria-expanded={browse}
            onClick={() => setBrowse(!browse)}
          >
            {t(browse ? "hide" : "browse")}
          </Button>
        )}
      </div>
      {!empty && (
        <div className="divide-y border-y">
          {groups.map((group) => (
            <SavedGroup key={group.kind} group={group} />
          ))}
        </div>
      )}
      {(empty || browse) && (
        <div className="space-y-3 rounded-lg bg-muted/40 p-4">
          <p className="flex items-start gap-2 text-sm text-muted-foreground">
            <Star aria-hidden className="mt-0.5 size-4 shrink-0" />
            {t("intro")}
          </p>
          <div className="flex flex-wrap gap-2">
            {groups.map(({ kind }) => {
              const { href, icon: Icon } = destinations[kind];
              return (
                <Button
                  key={kind}
                  asChild
                  variant="outline"
                  className="h-11 max-sm:w-full max-sm:justify-start"
                >
                  <Link href={href}>
                    <Icon aria-hidden weight="duotone" className="mr-2 size-4" />
                    {t(kind)}
                  </Link>
                </Button>
              );
            })}
          </div>
        </div>
      )}
    </section>
  );
}
