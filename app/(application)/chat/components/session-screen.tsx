"use client";

/**
 * SessionScreen — the session-screen composition (work item 2.3, owner:
 * orchestration; design/pages/chat.md "The Quiet Column").
 *
 * Instantiates useChatSession EXACTLY ONCE and passes the controller down by
 * prop — the single-instance rule. Composition, top to bottom:
 *
 *   ChatHeader (owner: header)
 *   MessageColumn (owner: messages — owns the conversation scroll, flex-1)
 *   inline error alert (item 37; raw detail behind a "Details" disclosure = L4)
 *   Composer (owner: composer — incl. the read-only bar swap, items 36/78)
 *   SidePanel primitive hosting SessionFilesContent (item 79: resizable ≥lg,
 *   Sheet below — owner of the content: messages)
 *
 * The quiet column is wrapped in ChatDropTarget: a file dragged anywhere over
 * it shows a drop overlay, opens the files panel, and uploads into the
 * session's files on drop (session-files/chat-drop-target.tsx).
 *
 * Every in-column surface uses CHAT_COLUMN; the Composer owns the safe-area
 * bottom padding on its own root (responsive.md V3) — it is applied exactly
 * once, never re-wrapped here.
 */

import { TriangleAlert, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import type { UIMessage } from "ai";
import { SidePanel } from "@/components/primitives/side-panel";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";
import { useChatSession, type ChatSessionController } from "../hooks";
import { useProgressRelay, useTurnProgress } from "../use-turn-progress";
import { CHAT_COLUMN, useChatShell } from "./chat-shell";
import { WebSearchNotice } from "./web-search-notice";
import { ChatHeader } from "./chat-header";
import type { LinkedArtifact } from "@/lib/api/shared-artifacts";
import { LinkedArtifactPanel, LinkedArtifactsButton } from "./linked-artifacts";
import { Composer } from "./composer";
import { MemoryPanelContent } from "./memory-panel";
import { MessageColumn } from "./message-column";
import { ChatDropTarget } from "./session-files/chat-drop-target";
import { SessionFilesContent } from "@/components/widgets/files-panel/panel-content";

export interface SessionScreenProps {
  agent: Agent;
  initialSession: AgentSession | null; // null on /new
  initialMessages: UIMessage[];
  /** Forwarded to useChatSession (see its doc comment) — omit for the
   *  default internal /chat/<agent>/<id> lazy-create destination. */
  sessionPath?: (sessionId: string) => string;
  /**
   * Hands the instantiated controller to a host that cannot otherwise reach
   * it — `useChatSession` runs exactly once, here, inside
   * `SessionScreenInner` (single-instance rule), and the artifact panel
   * (artifacts/open/[name]/agent-panel.tsx) sits one layer above this
   * component with no handle on it at all. That host needs a LIVE
   * reference so an artifact's `exulu:panel:open` request — which can
   * arrive more than once while the SAME panel instance stays mounted —
   * always reaches the current controller, not a snapshot from whenever
   * the panel first opened.
   *
   * Deliberately typed as the whole `ChatSessionController`, chat's own
   * public type, rather than a narrower artifacts-specific shape: that
   * keeps this file from needing to know anything about `OpenPanelRequest`
   * or `applyOpenRequest` (both artifacts-feature concepts) — the artifacts
   * side calls the controller's own already-public methods
   * (`seedInput`/`addSessionItems`/`addSessionFiles`/`setFilesPanelOpen`)
   * itself, the same way Composer and ChatHeader do.
   *
   * Called every render (the controller is a fresh object literal each
   * time, same as every other `[controller]`-keyed effect in this feature),
   * so the receiving ref is always current — see the matching effect order
   * note in agent-panel.tsx for why that is safe within one commit.
   */
  onController?: (controller: ChatSessionController) => void;
  /**
   * Fires once per actual tool-completion or turn-completion transition (see
   * `useTurnProgress`), never on a bare re-render. `AgentPanel` is the only
   * caller today — it has no reach into this controller to derive the signal
   * itself (see `onController`'s doc comment for why), so this component
   * derives it HERE, over the one controller instance it owns, and relays it
   * up. Omit for a host with nothing to tell (every other `SessionScreen`
   * caller).
   */
  onProgress?: (reason: "tool" | "turn") => void;
  /**
   * The host column is narrow (the artifact viewer's agent panel, ~700px —
   * not the window, which SidePanel's breakpoints are about). Two
   * consequences, both of them about the side panels this file renders:
   *
   * - `restoreFilesPanel: false` — the persisted
   *   "chat.sessionFilesPanel.open" preference is global, so a user who left
   *   the panel open in full-page chat got it re-opened here, showing "No
   *   files yet": the documents an artifact conversation is about live in a
   *   knowledge base, not in the session's files. It is almost never what
   *   the user wants in this host, so it is not restored — only opened on
   *   purpose (attach menu, header button, drop, an artifact's open request).
   * - `dock={false}` on BOTH panels — docking takes its width from the
   *   conversation beside it rather than from spare viewport, which in a
   *   700px column left a 90px composer. Opened on purpose, they overlay.
   */
  compact?: boolean;
  /** Project for a session this screen creates lazily. Ignored when
   *  initialSession is set. Forwarded to useChatSession (see its doc
   *  comment); the artifact panel is the only caller today. */
  project?: string | null;
  /** Forwarded to useChatSession (see its doc comment): extra request body
   *  fields, read at send time. Only the Sidekick panel passes it. */
  extraBody?: () => Record<string, unknown>;
  /** Forwarded to useChatSession (see its doc comment). */
  modelRequired?: boolean;
  /**
   * Rendered in the column just above the composer, with this screen's
   * controller (the one instance, single-instance rule). The Sidekick panel
   * puts its model and language choice here. Pass a stable function: this
   * component is memoized on its props.
   */
  aboveComposer?: (controller: ChatSessionController) => React.ReactNode;
}

export function SessionScreen(props: SessionScreenProps) {
  // Keyed on the shell's new-chat nonce: after the lazy session create swaps
  // the URL via raw history.replaceState, the router tree still reads
  // `[session] = "new"`, so navigating to /chat/[agent]/new re-renders
  // nothing. startNewChat() bumps the nonce instead; the remount rebuilds the
  // controller from this page's props — which in that state are exactly the
  // pristine /new payload (initialSession null, no messages).
  // beginLazyCreate is read HERE and passed down as a (stable) prop: a
  // useChatShell() call inside the inner tree would re-subscribe it to the
  // whole shell context and defeat the memo below.
  const { newChatNonce, beginLazyCreate } = useChatShell();
  return (
    <SessionScreenInner
      key={newChatNonce}
      beginLazyCreate={beginLazyCreate}
      {...props}
    />
  );
}

// Memoized: the wrapper subscribes to the shell context, so without this a
// sheet/rail toggle would re-render the whole conversation column.
const SessionScreenInner = React.memo(function SessionScreenInner({
  agent,
  initialSession,
  initialMessages,
  beginLazyCreate,
  sessionPath,
  onController,
  onProgress,
  compact = false,
  project,
  extraBody,
  modelRequired,
  aboveComposer,
}: SessionScreenProps & { beginLazyCreate: () => () => void }) {
  const t = useTranslations("chat");
  const controller = useChatSession({
    agent,
    initialSession,
    initialMessages,
    beginLazyCreate,
    sessionPath,
    // See `compact` on SessionScreenProps.
    restoreFilesPanel: !compact,
    project,
    extraBody,
    modelRequired,
  });

  // Hands this instance to the host — see the doc comment on
  // SessionScreenProps.onController. Every render, deliberately: `controller`
  // is a fresh object literal each time (useChatSession returns a new one
  // per call, like every hook in this feature), so the only way the host's
  // reference stays current is to resync it every time this does.
  React.useEffect(() => {
    onController?.(controller);
  }, [controller, onController]);

  // Keep the live controller and composer mounted. A lazy create changes
  // controller.session, but only navigation changes initialSession.
  const [selection, setSelection] = React.useState<{
    item: LinkedArtifact;
    agentId: string;
    sessionId?: string;
  } | null>(null);
  const [artifactEdge, setArtifactEdge] = React.useState<HTMLDivElement | null>(null);
  const allowApps = !compact && agent.active !== false &&
    (!initialSession || initialSession.agent === agent.id);
  const artifact = allowApps && selection?.agentId === agent.id && selection.sessionId === initialSession?.id
    ? selection.item : null;
  const progress = useTurnProgress(controller, !!onProgress || !!artifact);
  useProgressRelay(progress, onProgress);

  return (
    <div className="flex min-h-0 min-w-0 flex-1">
      {/* The quiet column — also the drop target for session files. */}
      <ChatDropTarget
        controller={controller}
        className="flex min-h-0 min-w-0 flex-1 flex-col"
      >
        <ChatHeader controller={controller} artifactAction={allowApps && (
          <LinkedArtifactsButton key={agent.id} edge={artifactEdge} agent={agent} selected={artifact} onSelect={(item) => {
            if (controller.filesPanelOpen) void controller.setFilesPanelOpen(false, false);
            if (controller.memoryPanelOpen) controller.setMemoryPanelOpen(false);
            setSelection({ item, agentId: agent.id, sessionId: initialSession?.id });
          }} />
        )} />

        {/* Conversation — MessageColumn owns the scroll container (V2). */}
        <MessageColumn controller={controller} />
        <WebSearchNotice agent={agent} grants={controller.preApprovedTools} revoke={controller.revokePreApprovedTool} />

        {/* Item 37 — inline error alert, in-column at the shared width; raw
            error detail one level deeper behind a Details disclosure (L4). */}
        {controller.error && (
          <div className={`${CHAT_COLUMN} shrink-0 pb-2`}>
            <Alert variant="destructive" className="relative">
              <TriangleAlert className="size-4" aria-hidden="true" />
              <AlertTitle>{t("errors.title")}</AlertTitle>
              <AlertDescription>{controller.error}</AlertDescription>
              {controller.errorRaw &&
                controller.errorRaw !== controller.error && (
                  <AlertDescription>
                    <details className="mt-1">
                      <summary className="cursor-pointer text-xs underline underline-offset-2">
                        {t("errors.details")}
                      </summary>
                      <pre className="mt-1 max-h-40 overflow-auto whitespace-pre-wrap break-all font-mono text-xs">
                        {controller.errorRaw}
                      </pre>
                    </details>
                  </AlertDescription>
                )}
              <Button
                type="button"
                variant="ghost"
                size="icon"
                className="absolute right-1 top-1 size-11 md:size-8"
                aria-label={t("errors.dismiss")}
                onClick={controller.clearError}
              >
                <X className="size-4" aria-hidden="true" />
              </Button>
            </Alert>
          </div>
        )}

        {/* Composer region — bottom chrome. The Composer pads its own root
            with the safe-area inset (V3) in BOTH its read-only-bar and
            editable modes, so this wrapper must not add it again (devices
            with a non-zero bottom inset would get it twice). */}
        {aboveComposer?.(controller)}
        <div className="shrink-0">
          <Composer controller={controller} />
        </div>
      </ChatDropTarget>

      {allowApps && (
        <div ref={setArtifactEdge} className="relative flex shrink-0 items-center before:absolute before:inset-x-0 before:top-[calc(3rem-1px)] before:border-b before:border-border" />
      )}

      {artifact && (
        <LinkedArtifactPanel item={artifact} controller={controller} progress={progress}
          onClose={() => setSelection(null)} />
      )}

      {/* Item 79 — session files: resizable docked panel ≥lg, Sheet below.
          Open state lives in the controller (persisted; auto-creates the
          session on first open), so the panel only ever opens with a session. */}
      <SidePanel
        open={controller.filesPanelOpen && !!controller.session}
        onOpenChange={(open) => {
          void controller.setFilesPanelOpen(open);
        }}
        title={t("files.title")}
        resizable
        storageKey="chat-files"
        mobileSize="full"
        dock={!compact && !artifact}
      >
        {controller.session && (
          <SessionFilesContent
            sessionId={controller.session.id}
            project={
              controller.projectFiles
                ? {
                    id: controller.projectFiles.id,
                    name: controller.projectFiles.name,
                    canWrite: controller.projectFiles.canWrite,
                  }
                : undefined
            }
            onProjectListed={controller.syncProjectFiles}
            onProjectAccessLost={() => controller.syncProjectFiles?.(null)}
          />
        )}
      </SidePanel>

      {/* Task 13 — "What <agent> remembers" panel (memory redesign spec
          §4.3). Open state lives in the controller; the header chip is the
          only opener and is itself hidden until myMemoriesCount resolves
          non-null (guests never see it — see chat-header.tsx). */}
      <SidePanel
        open={controller.memoryPanelOpen}
        onOpenChange={controller.setMemoryPanelOpen}
        title={t("memory.panelTitle", { agent: controller.agent.name })}
        resizable
        storageKey="chat-memory"
        mobileSize="full"
        dock={!compact && !artifact}
      >
        <MemoryPanelContent controller={controller} />
      </SidePanel>
    </div>
  );
});
