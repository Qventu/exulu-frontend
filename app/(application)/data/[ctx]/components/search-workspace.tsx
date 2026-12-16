"use client";
import * as React from "react";
import Link from "next/link";
import { useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import {
  ArrowRight,
  CircleAlert,
  ExternalLink,
  Plus,
  Replace,
  FileEdit,
} from "@/components/icons";
import { UserContext } from "@/app/(application)/authenticated";
import { Button } from "@/components/ui/button";
import { can } from "@/lib/rights";
import { isDemoMode } from "@/lib/demo/flag";
import type { Context } from "@/types/models/context";
import { GET_WORKSPACE } from "../../queries";
import type { Health, KnowledgeAgent } from "../../hooks";
import { AgentIcon } from "../../components/books";
import { useKnowledgeWrite } from "../../use-knowledge-write";

export const HealthContext = React.createContext<Health>({});
export function useWorkspace(id: string) {
  const user = React.useContext(UserContext)?.user;
  const { data, refetch, startPolling, stopPolling } = useQuery<{
    contextById: Health | null;
    knowledgeAgents: KnowledgeAgent[];
  }>(GET_WORKSPACE, {
    variables: { id },
    fetchPolicy: "network-only",
    skip: isDemoMode(),
    skipPollAttempt: () => document.hidden,
  });
  const health = data?.contextById ?? {};
  React.useEffect(() => {
    if (!data) return;
    startPolling(health.indexing_count ? 4000 : 60000);
    return stopPolling;
  }, [data, health.indexing_count, startPolling, stopPolling]);
  const agents =
    data?.knowledgeAgents?.filter((a) => a.contexts.includes(id)) ?? [];
  return {
    health,
    agents,
    refetch,
    canConnect: !!user && can(user, { area: "agents", level: "write" }),
    canReadAgents: !!user && can(user, { area: "agents", level: "read" }),
  };
}

type Props = {
  context: Context;
  agents: KnowledgeAgent[];
  canConnect: boolean;
};
export function Connections({ agents, canConnect, context }: Props) {
  const t = useTranslations("knowledge.studio");
  return (
    <section className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <h2 className="text-lg font-semibold">{t("connected")}</h2>
        {canConnect && (
          <Button asChild variant="outline">
            <Link href="/agents">
              <Plus className="mr-2 size-4" />
              {t("connect")}
            </Link>
          </Button>
        )}
      </div>
      <p className="text-sm text-muted-foreground">
        {t(canConnect ? "connectHint" : "connectRead", { name: context.name })}
      </p>
      {!agents.length && <p className="py-6 text-sm">{t("none")}</p>}
      <ul className="divide-y">
        {agents.map((a) => (
          <li className="flex items-center gap-3 py-4 text-sm" key={a.id}>
            <AgentIcon />
            <div className="min-w-0 flex-1">
              <h3 className="truncate font-medium">{a.name}</h3>
              <span className="text-muted-foreground">
                {a.model} · {t(a.active ? "active" : "inactive")}
              </span>
            </div>
            {canConnect && (
              <Link
                className="flex items-center gap-1 text-primary"
                href={`/agents/edit/${a.id}#knowledge`}
              >
                {t("configure")}
                <ExternalLink className="size-4" />
              </Link>
            )}
          </li>
        ))}
      </ul>
    </section>
  );
}

export function FixItem({
  context,
  id,
  name,
}: {
  context: Context;
  id: string;
  name?: string;
}) {
  const write = useKnowledgeWrite();
  const t = useTranslations("knowledge.studio");
  const file = context.fields?.find(
    (f) => f.type === "file" && f.editable !== false,
  );
  const content = context.fields?.find((f) => f.name === "content");
  const href = `/data/${context.id}/items/${id}`;
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg bg-amber-500/[.07] p-4 text-sm">
      <div className="max-w-lg">
        <h3 className="break-words font-medium">{name || t("missing")}</h3>
        <p className="mt-1 text-muted-foreground">
          {t(file ? "fileHelp" : "missingHelp")}
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-2">
        <Link
          className="px-2 text-[13px] text-primary"
          href={href + "?section=pipeline"}
        >
          {t("details")}
        </Link>
        {write && file && (
          <Button asChild size="sm" variant="outline">
            <Link href={href + "?edit=" + encodeURIComponent(file.name)}>
              <Replace className="mr-1.5 size-4" />
              {t("replace")}
            </Link>
          </Button>
        )}
        {write && (
          <Button asChild size="sm" variant="outline">
            <Link href={href + "?edit=" + (content?.name ?? "name")}>
              <FileEdit className="mr-1.5 size-4" />
              {t("edit")}
            </Link>
          </Button>
        )}
      </div>
    </div>
  );
}

export function SearchHealth({ context }: { context: Context }) {
  const t = useTranslations("knowledge.studio");
  const [review, setReview] = React.useState(false);
  const health = React.useContext(HealthContext);
  const count = health.item_count ?? 0;
  if (!count || !context.embedder?.model) return null;
  const segments = Math.min(32, Math.max(20, count));
  const ready = count - (health.stuck_count ?? 0);
  const pending = health.indexing_count ?? 0;
  const missing = Math.max(0, count - ready - pending);
  return (
    <section className="mb-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-3 rounded-xl border p-3 text-[13px] sm:px-4">
        <div
          className="order-2 flex w-full gap-0.5 sm:order-none sm:w-40"
          aria-hidden
        >
          {Array.from({ length: segments }, (_, i) => {
            const index = Math.min(
              count - 1,
              Math.floor((i * count) / segments),
            );
            return (
              <span
                key={i}
                className={`h-[17px] min-w-0 flex-1 rounded-sm ${index < ready ? "bg-emerald-500" : index < ready + pending ? "bg-blue-500" : "bg-amber-500"}`}
              />
            );
          })}
        </div>
        <span className="font-medium">{t("health", { ready, count })}</span>
        {!!pending && (
          <span className="text-blue-600">
            {t("pending", { count: pending })}
          </span>
        )}
        {!!missing && (
          <button
            type="button"
            className="flex items-center gap-1 font-medium text-amber-700 dark:text-amber-400"
            onClick={() => setReview(!review)}
            aria-expanded={review}
          >
            <CircleAlert className="size-4" />
            {t("review", { count: missing })}
            <ArrowRight className="size-4" />
          </button>
        )}
      </div>
      {review && !!missing && (
        <div className="mt-3 space-y-2">
          {health.review_items?.map((item) => (
            <FixItem key={item.id} context={context} {...item} />
          ))}
          {missing > 25 && <p className="text-sm">{t("first25")}</p>}
        </div>
      )}
    </section>
  );
}
