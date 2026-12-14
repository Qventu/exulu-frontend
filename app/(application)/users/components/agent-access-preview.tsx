"use client";

import { useQuery } from "@apollo/client";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { USER_AGENT_ACCESS } from "../queries";

interface Entry {
  id: string;
  name: string | null;
  active: boolean;
  canConfigure: boolean;
}

export function AgentAccessPreview({ userId }: { userId: string }) {
  const t = useTranslations("access.users.agentPreview");
  const [open, setOpen] = React.useState(false);
  return (
    <div className="space-y-2">
      <Button type="button" variant="outline" aria-expanded={open} onClick={() => setOpen(!open)}>
        {t(open ? "close" : "show")}
      </Button>
      {open && <AgentAccessList userId={userId} />}
    </div>
  );
}

function AgentAccessList({ userId }: { userId: string }) {
  const t = useTranslations("access.users.agentPreview");
  const { data, loading, error, refetch } = useQuery<{ agentAccessPreview: Entry[] }>(
    USER_AGENT_ACCESS,
    {
      variables: { userId },
      fetchPolicy: "no-cache",
    },
  );
  if (loading) return <Skeleton className="h-14 w-full" />;
  if (error)
    return (
      <Button variant="outline" onClick={() => void refetch().catch(() => {})}>
        {t("retry")}
      </Button>
    );
  const entries = data?.agentAccessPreview ?? [];
  if (!entries.length) return <p className="text-xs text-muted-foreground">{t("empty")}</p>;
  return (
    <div className="space-y-2">
      <p className="text-xs text-muted-foreground">{t("scope")}</p>
      <ul className="max-h-60 divide-y overflow-y-auto rounded-md border text-sm">
        {entries.map((row) => (
          <li className="flex items-start justify-between gap-2 p-2" key={row.id}>
            <span className="min-w-0 break-words">{row.name || row.id}</span>
            <span className="shrink-0 text-right text-xs text-muted-foreground">
              {t(row.active ? "use" : "inactive")}
              {row.canConfigure && <span className="block text-foreground">{t("configure")}</span>}
            </span>
          </li>
        ))}
      </ul>
    </div>
  );
}
