"use client";

/**
 * AttachMenu — the composer's ＋ menu ("The Quiet Column", chat.md items 64/65/66/69/70/72).
 *
 * One Popover replaces the legacy Files / Prompts / Context / Skills / Tools
 * button row (chat.tsx:1171–1274). Entries:
 *   - Add knowledge   → opens ItemsSelectionModal (item 66; managed-context note, item 72)
 *   - Insert prompt   → opens PromptSelectorModal (item 65)
 *   - Session files   → controller.setFilesPanelOpen(true) (item 64)
 *   - Skills & tools  → opens CapabilitySheet (items 69/70 entry)
 *
 * A quiet "N off" badge bubbles onto the ＋ trigger so a non-default
 * capability state stays visible at L1 (chat.md ladder rows 69–70).
 *
 * NOTE (recorded deviation): no direct-OS-file-upload entry exists — none
 * exists today either; uploads live in the session-files panel.
 */

import * as React from "react";
import { useTranslations } from "next-intl";
import {
  Archive,
  Brain,
  FileText,
  FolderOpen,
  Plus,
  Wrench,
  type AppIcon,
} from "@/components/icons";

import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { withoutConnectorRows } from "@/lib/connectors";
import { cn } from "@/lib/utils";

import type { ChatSessionController } from "../hooks";

export interface AttachMenuProps {
  controller: ChatSessionController;
  onOpenPrompts: () => void;
  onOpenContext: () => void;
  onOpenCapabilities: () => void;
  onCompactRequest: () => void;
}

function MenuEntry({
  icon: Icon,
  label,
  description,
  trailing,
  onSelect,
  disabled = false,
}: {
  icon: AppIcon;
  label: string;
  description?: string;
  trailing?: React.ReactNode;
  onSelect: () => void;
  disabled?: boolean;
}) {
  return (
    <button
      type="button"
      onClick={onSelect}
      disabled={disabled}
      aria-disabled={disabled}
      className={cn(
        "flex w-full items-start gap-3 rounded-md px-2 py-2.5 text-left transition-colors duration-150",
        // Touch targets ≥44px below md (responsive.md §2).
        "min-h-[44px] md:min-h-0 md:py-2",
        disabled
          ? "cursor-not-allowed opacity-50"
          : "hover:bg-accent focus-visible:outline-none focus-visible:ring-1 focus-visible:ring-ring",
      )}
    >
      <Icon className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
      <span className="min-w-0 flex-1">
        <span className="block text-sm text-foreground">{label}</span>
        {description ? (
          <span className="mt-0.5 block text-xs text-muted-foreground">
            {description}
          </span>
        ) : null}
      </span>
      {trailing}
    </button>
  );
}

export function AttachMenu({
  controller,
  onOpenPrompts,
  onOpenContext,
  onOpenCapabilities,
  onCompactRequest,
}: AttachMenuProps) {
  const t = useTranslations("chat");
  const [open, setOpen] = React.useState(false);

  const { agent } = controller;
  // Connector rows are not switchable in the chat (lib/connectors.ts).
  const tools = React.useMemo(() => withoutConnectorRows(agent.tools), [agent.tools]);
  const hasCapabilities = (agent.skills?.length ?? 0) > 0 || tools.length > 0;

  // "N off" counts only ids that belong to this agent's capabilities so a
  // stale disabled id can never inflate the badge.
  const capabilityIds = React.useMemo(
    () => [...(agent.skills ?? []), ...tools].map((item) => item.id),
    [agent.skills, tools],
  );
  const disabledCount = capabilityIds.filter((id) =>
    controller.disabledTools.includes(id),
  ).length;

  const session = controller.session;
  const isNewSession = !session || session.id === "new";
  const isBusy =
    controller.status === "streaming" || controller.status === "submitted";
  const compactDisabled = isNewSession || isBusy || controller.compacting;
  const compactDisabledDescription = isNewSession
    ? t("attach.compactDisabledNew")
    : isBusy
      ? t("attach.compactDisabledStreaming")
      : controller.compacting
        ? t("attach.compactDisabledRunning")
        : t("attach.compactDescription");

  const select = (action: () => void) => {
    setOpen(false);
    action();
  };

  return (
    <Popover open={open} onOpenChange={setOpen}>
      <PopoverTrigger asChild>
        <Button
          type="button"
          variant="ghost"
          size="icon"
          className="relative size-11 shrink-0 md:size-9"
          aria-label={t("attach.open")}
        >
          <Plus className="size-5" aria-hidden="true" />
          {disabledCount > 0 && (
            <Badge
              variant="secondary"
              className="absolute -right-1 -top-1 h-4 whitespace-nowrap px-1.5 text-[10px] leading-none"
            >
              {t("attach.disabledCount", { count: disabledCount })}
            </Badge>
          )}
        </Button>
      </PopoverTrigger>
      <PopoverContent side="top" align="start" className="w-72 p-1">
        <MenuEntry
          icon={Brain}
          label={t("attach.addKnowledge")}
          description={
            controller.managedContextEnabled
              ? t("attach.addKnowledgeManagedNote")
              : t("attach.addKnowledgeDescription")
          }
          onSelect={() => select(onOpenContext)}
        />
        <MenuEntry
          icon={FileText}
          label={t("attach.insertPrompt")}
          description={t("attach.insertPromptDescription")}
          onSelect={() => select(onOpenPrompts)}
        />
        <MenuEntry
          icon={FolderOpen}
          label={t("attach.sessionFiles")}
          description={
            agent.sandbox_enabled
              ? t("attach.sessionFilesDescription")
              : t("attach.sessionFilesDisabled")
          }
          disabled={!agent.sandbox_enabled}
          onSelect={() => select(() => void controller.setFilesPanelOpen(true))}
        />
        {hasCapabilities && (
          <MenuEntry
            icon={Wrench}
            label={t("attach.skillsAndTools")}
            description={t("attach.skillsAndToolsDescription")}
            trailing={
              disabledCount > 0 ? (
                <Badge
                  variant="secondary"
                  className="mt-0.5 h-4 shrink-0 whitespace-nowrap px-1.5 text-[10px] leading-none"
                >
                  {t("attach.disabledCount", { count: disabledCount })}
                </Badge>
              ) : undefined
            }
            onSelect={() => select(onOpenCapabilities)}
          />
        )}
        <MenuEntry
          icon={Archive}
          label={t("attach.compact")}
          description={compactDisabledDescription}
          disabled={compactDisabled}
          onSelect={() => select(onCompactRequest)}
        />
      </PopoverContent>
    </Popover>
  );
}
