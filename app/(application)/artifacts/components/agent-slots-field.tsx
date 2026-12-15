"use client";

import { useQuery } from "@apollo/client";
import { AgentIcon, Link2, Search, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import type { AgentSlot } from "@/lib/api/shared-artifacts";
import { slugifyShareName } from "@/lib/artifacts/share-name";
import { LINKABLE_AGENTS, LINKED_AGENT_NAMES } from "../queries";

export interface AgentSlotsFieldProps {
  value: AgentSlot[];
  onChange: (slots: AgentSlot[]) => void;
  disabled?: boolean;
  isApp: boolean;
}

type Choice = { id: string; name: string; active?: boolean };

// Generate a key once. Existing keys are part of the app's API and must
// survive name changes. Never derive them from an agent id sent to the frame.
function nextKey(name: string, links: AgentSlot[]) {
  const base = slugifyShareName(name) || "agent";
  let key = base;
  for (let i = 2; links.some((slot) => slot.key === key); i++) key = base + "-" + i;
  return key;
}

export function AgentSlotsField({ isApp, ...rest }: AgentSlotsFieldProps) {
  return isApp ? <AgentSlotsFieldRows {...rest} /> : null;
}

function AgentSlotsFieldRows({ value, onChange, disabled }: Omit<AgentSlotsFieldProps, "isApp">) {
  const t = useTranslations("artifacts");
  const [search, setSearch] = React.useState("");
  const [term, setTerm] = React.useState("");
  const [customKey, setCustomKey] = React.useState("");
  const [advanced, setAdvanced] = React.useState(false);
  const searchId = React.useId();
  React.useEffect(() => {
    const timer = setTimeout(() => setTerm(search.trim()), 200);
    return () => clearTimeout(timer);
  }, [search]);

  const { data, loading, error } = useQuery(LINKABLE_AGENTS, {
    variables: { filters: [{ active: { eq: true } }, ...(term ? [{ name: { contains: term } }] : [])] },
  });
  const agents: Choice[] = data?.agentsPagination?.items ?? [];
  const ids = [...new Set(value.map((slot) => slot.agentId))];
  const assigned = useQuery(LINKED_AGENT_NAMES, { variables: { ids }, skip: !ids.length });
  const names: Choice[] = assigned.data?.agentByIds ?? [];
  const key = advanced ? customKey.trim() : "";
  const duplicate = !!key && value.some((slot) => slot.key === key);
  // Apps can have two distinct custom buttons for the same agent.
  const available = agents.filter((agent) => key || !ids.includes(agent.id));
  const pending = loading || term !== search.trim();

  return (
    <section className="space-y-3">
      <div>
        <h3 className="text-sm font-medium">{t("agentSlotsLabel")}</h3>
        <p className="mt-1 text-sm leading-5 text-muted-foreground">{t("agentLinksHelp")}</p>
      </div>
      {value.length > 0 && (
        <ul className="divide-y rounded-md border">
          {value.map((slot) => {
            const agent = names.find((a) => a.id === slot.agentId) ?? agents.find((a) => a.id === slot.agentId);
            const label = agent && agent.active !== false ? agent.name
              : assigned.loading ? t("agentLinksLoading") : t("agentLinkUnavailable");
            const showKey = advanced || !agent || value.filter((other) => other.agentId === slot.agentId).length > 1;
            return (
              <li key={slot.key} className="flex items-center gap-2 pl-3 pr-1 text-sm">
                <AgentIcon aria-hidden="true" className="size-4 shrink-0 text-primary" />
                <span className="min-w-0 flex-1 truncate font-medium">{label}</span>
                {showKey && <code className="max-w-[35%] truncate text-xs text-muted-foreground" title={slot.key}>{slot.key}</code>}
                <Button type="button" variant="ghost" size="icon"
                  aria-label={t("agentSlotRemove", { key: label + " (" + slot.key + ")" })}
                  disabled={disabled} onClick={() => onChange(value.filter((s) => s.key !== slot.key))}>
                  <X aria-hidden="true" className="size-4" />
                </Button>
              </li>
            );
          })}
        </ul>
      )}
      <details className="text-xs text-muted-foreground" onToggle={(e) => setAdvanced(e.currentTarget.open)}>
        <summary className="w-fit cursor-pointer rounded-sm py-1 hover:text-foreground focus-visible:ring-2 focus-visible:ring-ring">
          {t("agentLinkAdvanced")}
        </summary>
        <p className="my-1">{t("agentSlotsKeyHint")}</p>
        <Input value={customKey} onChange={(e) => setCustomKey(e.target.value)}
          placeholder={t("agentSlotKeyPlaceholder")} aria-label={t("agentSlotKeyPlaceholder")}
          disabled={disabled} className="mt-2 text-foreground" />
        {duplicate && <p role="alert" className="mt-1 text-destructive">{t("agentSlotDuplicateKey")}</p>}
      </details>
      <div className="overflow-hidden rounded-md border">
        <label htmlFor={searchId} className="flex items-center gap-2 border-b px-3 focus-within:ring-2 focus-within:ring-inset focus-within:ring-ring">
          <Search aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
          <input id={searchId} type="search" autoComplete="off" disabled={disabled}
            aria-label={t("agentSlotAgentPlaceholder")} placeholder={t("agentSlotAgentPlaceholder")}
            className="h-10 min-w-0 flex-1 bg-transparent text-base outline-none placeholder:text-muted-foreground md:text-sm"
            value={search} onChange={(event) => setSearch(event.target.value)} />
        </label>
        <div className="max-h-48 overflow-y-auto p-1 text-sm" aria-busy={pending}>
          {error ? (
            <p role="alert" className="p-2 text-destructive">{t("agentSlotsLoadFailed")}</p>
          ) : pending ? (
            <p role="status" className="p-2 text-muted-foreground">{t("agentLinksLoading")}</p>
          ) : (
            <>
              {available.map((agent) => (
                <button type="button" key={agent.id} disabled={disabled || duplicate}
                  className="flex min-h-10 w-full items-center gap-2 rounded-sm px-2 text-left hover:bg-accent focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring disabled:opacity-50"
                  onClick={() => {
                    onChange([...value, { key: key || nextKey(agent.name, value), agentId: agent.id }]);
                    setCustomKey("");
                    setSearch("");
                  }}>
                  <AgentIcon aria-hidden="true" className="size-4 shrink-0 text-muted-foreground" />
                  <span className="min-w-0 flex-1 truncate">{agent.name}</span>
                  <span className="inline-flex items-center gap-1 text-xs font-medium text-primary">
                    <Link2 aria-hidden="true" className="size-3.5" />{t("agentSlotAdd")}
                  </span>
                </button>
              ))}
              {!available.length && <p role="status" className="p-2 text-muted-foreground">{t("noMoreAgents")}</p>}
              {data?.agentsPagination?.pageInfo?.hasNextPage && <p className="p-2 text-xs text-muted-foreground">{t("refineAgentSearch")}</p>}
            </>
          )}
        </div>
      </div>
      <p className="text-xs leading-5 text-muted-foreground">{t("agentLinkPermissions")}</p>
    </section>
  );
}
