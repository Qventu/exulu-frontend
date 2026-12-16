"use client";

/**
 * SessionRow — the history-rail / history-sheet row recipe (chat.md ladder
 * rows 13–15; "The Quiet Column", work item 2.3, owner "sessions").
 *
 * - Truncating title + ALWAYS-visible RelativeTime (`text-xs` muted) — fixes
 *   U6's hover-only timestamps.
 * - Active state by pathname (`bg-muted`).
 * - A session somebody else created (shared with the viewer) names its owner
 *   on the meta line; the viewer's own sessions carry no such label.
 * - Personal pinning for readers. Write-gated rename and delete in the OverflowMenu (`revealOnHover` — the primitive keeps the
 *   trigger visible on touch/focus, T7) with Rename (dialog, Enter submits —
 *   item 14, rail entry; the ChatHeader inline edit is the second entry, both
 *   via useSessionMutations) and Delete behind the shared ConfirmDialog
 *   (item 15 — fixes U3's no-confirmation delete).
 * - ≥44 px touch target below `md` (responsive.md touch rules).
 *
 * Replaces the row markup inside the legacy
 * app/(application)/chat/[agent]/chat-sessions.tsx.
 */

import { PenLine, Pin, PinOff, Trash2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import { usePathname, useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { UserContext } from "@/app/(application)/authenticated";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { OverflowMenu, type OverflowMenuItem } from "@/components/primitives/overflow-menu";
import { RelativeTime } from "@/components/primitives/relative-time";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { checkChatSessionWriteAccess } from "@/lib/check-chat-session-write-access";
import { isForeignSession } from "@/lib/session-owner";
import { cn } from "@/lib/utils";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";

import type { UseSessionMutationsResult } from "../hooks";
import { useChatPins } from "./chat-pins";
import { useChatShell } from "./chat-shell";
import { SessionActivityBadge } from "@/components/widgets/session-activity-badge";
import { visibleSessionActivity } from "@/lib/session-activity";

/**
 * The session list query populates `.agent` as an object (contract:
 * UseChatSessionsResult — "cast at use site").
 */
export type SessionListItem = Omit<AgentSession, "agent"> & {
  agent: Agent | string;
};

export interface SessionRowProps {
  session: SessionListItem;
  agentId: string;
  /** Single useSessionMutations instance owned by the rail (no per-row hooks). */
  mutations: UseSessionMutationsResult;
  /** Called on navigation so the mobile history Sheet can close itself. */
  onNavigate?: () => void;
  /** Row link target. Default: current /chat/${agentId}/${session.id}. */
  href?: string;
  /** Active state override. Default: pathname?.includes(session.id). */
  active?: boolean;
  /**
   * Fallback target when deleting the ACTIVE session (must not strand the
   * user on a dead route). Default: current /chat/${agentId}/new.
   */
  newChatHref?: string;
  /** Injectable clock for the activity marker (tests pass a fixed now). */
  now?: number;
  /**
   * Display name of the session's creator, resolved by the list for all rows
   * at once (useSessionOwners). Shown only on a session the viewer did not
   * create; without it such a row says just that the chat is shared.
   */
  ownerName?: string;
  /** Never label the owner (the guest chat's rail). */
  hideOwner?: boolean;
}

/**
 * "· Name" on a session's meta line (or "· Shared" while the name is unknown).
 * The title attribute carries the whole sentence for a name cut by the rail.
 */
export function SessionOwnerLabel({
  name,
  separated = true,
}: {
  name?: string;
  /** False when nothing stands before the label, so no separator is drawn. */
  separated?: boolean;
}) {
  const t = useTranslations("chat");
  return (
    <span
      className="min-w-0 truncate"
      title={name ? t("history.ownedBy", { name }) : t("history.sharedWithYou")}
    >
      {separated ? <span aria-hidden="true">· </span> : null}
      {name ?? t("history.shared")}
    </span>
  );
}

export function SessionRow({
  session,
  agentId,
  mutations,
  onNavigate,
  href,
  active: activeProp,
  newChatHref,
  now,
  ownerName,
  hideOwner = false,
}: SessionRowProps) {
  const t = useTranslations("chat");
  const tCommon = useTranslations("common");
  const pathname = usePathname();
  const router = useRouter();
  const { startNewChat, selectSession } = useChatShell();
  const pins = useChatPins();
  const { user } = React.useContext(UserContext);

  const [renameOpen, setRenameOpen] = React.useState(false);
  const [renameValue, setRenameValue] = React.useState("");
  const [deleteOpen, setDeleteOpen] = React.useState(false);

  const active =
    activeProp !== undefined
      ? activeProp
      : Boolean(pathname?.includes(session.id));
  const resolvedHref = href ?? `/chat/${agentId}/${session.id}`;
  const activity = visibleSessionActivity(session, { now, isOpen: active });
  const displayTitle = session.title || t("history.untitled");
  const foreign = !hideOwner && isForeignSession(session, user?.id);

  const sessionAgentId =
    typeof session.agent === "string" ? session.agent : session.agent?.id;
  const writeAccess = user
    ? checkChatSessionWriteAccess(
        { ...session, agent: sessionAgentId } as AgentSession,
        user,
      )
    : false;

  const actions: OverflowMenuItem[] = [];
  if (pins) {
    const pinned = pins.ids.has(session.id);
    actions.push({
      label: t(pinned ? "history.unpin" : "history.pin"),
      icon: pinned ? PinOff : Pin,
      disabled: pins.saving,
      onSelect: () => void pins.toggle(session.id),
    });
  }
  if (writeAccess) {
    actions.push(
      {
        label: t("history.rename"),
        icon: PenLine,
        onSelect: () => {
          setRenameValue(session.title || "");
          setRenameOpen(true);
        },
      },
      {
        label: tCommon("delete"),
        icon: Trash2,
        destructive: true,
        onSelect: () => setDeleteOpen(true),
      },
    );
  }

  const submitRename = async () => {
    const title = renameValue.trim();
    if (!title || mutations.renaming) return;
    const ok = await mutations.renameSession(session.id, title);
    if (!ok) {
      toast.error(t("history.renameFailed"));
      return;
    }
    toast.success(t("history.renamed"));
    setRenameOpen(false);
  };

  return (
    <>
      <div
        className={cn(
          "group relative flex items-center rounded-md transition-colors duration-150 motion-reduce:transition-none",
          active ? "bg-muted" : "hover:bg-accent",
        )}
      >
        <Link
          href={resolvedHref}
          aria-current={active ? "page" : undefined}
          onClick={(event) => {
            // A host without URLs (ChatShellContextValue.selectSession) opens
            // the session itself; a modified click still opens the link.
            if (
              selectSession &&
              !event.metaKey &&
              !event.ctrlKey &&
              !event.shiftKey &&
              !event.altKey &&
              event.button === 0
            ) {
              event.preventDefault();
              selectSession(session.id);
            }
            onNavigate?.();
          }}
          className="flex min-h-11 min-w-0 flex-1 flex-col justify-center gap-0.5 rounded-md px-2 py-1.5 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-2"
        >
          <span className="truncate text-sm font-medium">{displayTitle}</span>
          {/* One meta line, two possible occupants: while something is
              happening the status matters more than "2d ago", and both do not
              fit the rail's width. The timestamp comes back when the row goes
              quiet (it is otherwise always visible — fixes U6). */}
          <span className="flex min-w-0 items-center gap-1.5 text-xs text-muted-foreground">
            {activity ? (
              <SessionActivityBadge
                session={session}
                now={now}
                isOpen={active}
                className="shrink-0"
              />
            ) : session.updatedAt ? (
              <RelativeTime date={session.updatedAt} className="shrink-0" />
            ) : null}
            {/* Whose chat it is — only on a chat that is not the viewer's own. */}
            {foreign ? (
              <SessionOwnerLabel
                name={ownerName}
                separated={Boolean(activity || session.updatedAt)}
              />
            ) : null}
          </span>
        </Link>

        {actions.length > 0 ? (
          <OverflowMenu
            revealOnHover
            label={t("history.rowMenuLabel")}
            className="mr-1 shrink-0 max-md:size-11"
            items={actions}
          />
        ) : null}
      </div>

      {/* Rename (item 14, rail entry) — Enter submits. */}
      <Dialog open={renameOpen} onOpenChange={setRenameOpen}>
        <DialogContent className="sm:max-w-md">
          <DialogHeader>
            <DialogTitle>{t("history.renameTitle")}</DialogTitle>
            <DialogDescription>
              {t("history.renameDescription")}
            </DialogDescription>
          </DialogHeader>
          <Input
            value={renameValue}
            onChange={(event) => setRenameValue(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === "Enter") {
                event.preventDefault();
                void submitRename();
              }
            }}
            placeholder={t("history.namedChatPlaceholder")}
            aria-label={t("history.namedChatPlaceholder")}
            className="text-base md:text-sm"
            autoFocus
          />
          <DialogFooter>
            <Button
              type="button"
              variant="outline"
              onClick={() => setRenameOpen(false)}
            >
              {tCommon("cancel")}
            </Button>
            <Button
              type="button"
              onClick={() => void submitRename()}
              disabled={mutations.renaming || !renameValue.trim()}
            >
              {t("history.rename")}
            </Button>
          </DialogFooter>
        </DialogContent>
      </Dialog>

      {/* Delete (item 15) — the shared ConfirmDialog, never a bare mutation (U3). */}
      <ConfirmDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        title={t("history.deleteTitle")}
        description={t("history.deleteDescription", { title: displayTitle })}
        confirmLabel={tCommon("delete")}
        onConfirm={async () => {
          const ok = await mutations.deleteSession(session.id);
          if (!ok) {
            toast.error(t("history.deleteFailed"));
            // Reject → the dialog stays open for retry/cancel.
            throw new Error("Failed to delete session");
          }
          toast.success(t("history.deleted"));
          // Deleting the conversation you are reading must not strand you on
          // a dead route — fall back to a fresh chat. Push alone no-ops after
          // a lazy session create (stale router tree — see
          // ChatShellContextValue.startNewChat).
          if (active) {
            startNewChat();
            if (!selectSession) router.push(newChatHref ?? `/chat/${agentId}/new`);
          }
        }}
      />
    </>
  );
}
