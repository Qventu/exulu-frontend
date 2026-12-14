"use client";

import { useTranslations } from "next-intl";
import { Globe } from "@/components/icons";
import { Button } from "@/components/ui/button";
import type { Agent } from "@/types/models/agent";

const SEARCH = "tool-Internet_Search";

export function WebSearchNotice({
  agent,
  grants,
  revoke,
}: {
  agent: Agent;
  grants: string[];
  revoke: (key: string) => void;
}) {
  const t = useTranslations("chat.approval");
  const tool = agent.tools?.find((row) => row.id === "internet_search");
  const policy = tool?.config?.find((field) => field.name === "automatic_web_search");
  const automatic = policy?.type === "boolean" && String(policy.variable) === "true";
  const granted = grants?.includes(SEARCH);
  if (!automatic && !granted) return null;
  return (
    <div className="flex shrink-0 items-center justify-center gap-2 px-4 py-1 text-xs text-muted-foreground">
      <Globe aria-hidden className="size-4 shrink-0" />
      <div role="status">
        {automatic && <p>{t("auto")}</p>}
        {granted && <p>{t("enabled")}</p>}
      </div>
      {granted && (
        <Button variant="link" className="h-11 px-1 text-xs" onClick={() => revoke(SEARCH)}>
          {t("revoke")}
        </Button>
      )}
    </div>
  );
}
