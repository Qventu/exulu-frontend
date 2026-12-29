"use client";

/**
 * PublicChatScreen — the guest chat frame (public-agents spec §5).
 *
 * Reuses the authenticated MessageColumn + Composer verbatim by handing them a
 * fully-implemented ChatSessionController (usePublicChatSession). Those
 * components read `user` off UserContext, whose module default is `null` and
 * whose Provider only exists inside the authenticated shell — so this screen
 * supplies a minimal `{ user: null }` Provider. Both components null-guard the
 * value (`user ? ... : false`, `user && ...`), so a null user is safe; the only
 * `user.id` reads sit behind flag-gated surfaces (transcription) that stay off
 * on public pages. ConfigContext + LanguageProvider come from the public layout.
 *
 * Mode split (Task 11):
 * - anonymous: transport posts the full history to the same-origin proxy;
 *   a standalone h-dvh column, no history rail.
 * - authenticated: an inner body instantiates the server-session manager
 *   (Apollo hook) and mounts the SHARED internal HistoryRail via
 *   PublicChatShell (docked ≥lg, Sheet below), sessions are URL-driven via
 *   ?session=<sid>, and the transport switches to last-message + Session
 *   header with lazy server sessions.
 *
 * BOTH modes are wrapped in PublicApolloProvider. The reused authenticated
 * Composer/MessageColumn call Apollo hooks UNCONDITIONALLY on mount —
 * Composer → useIncrementPromptUsage() + useMutation(UPDATE_CONTEXT_PRESET),
 * and its always-mounted PromptSelectorModal → usePrompts() (useQuery, no
 * skip); MessageColumn → FeedbackDialog → useMutation(CREATE_FEEDBACK).
 * useApolloClient throws without a provider, so an anonymous guest crashed on
 * first render. Wrapping anonymous mode too fixes that: getToken() resolves
 * null for a guest (no next-auth session), so the client simply carries no
 * auth header. Nothing fires a mutation on mount, and the one query that DOES
 * fire on mount (usePrompts) degrades quietly — the client's defaultOptions
 * set errorPolicy "all", so a guest 401 returns `{ data: undefined }` instead
 * of throwing, and the modal reads `data?...items || []`.
 */

import type { UIMessage } from "ai";
import { LogOut, PanelLeft } from "@/components/icons";
import { signOut } from "next-auth/react";
import { useTranslations } from "next-intl";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { useChatShell } from "@/app/(application)/chat/components/chat-shell";
import { Composer } from "@/app/(application)/chat/components/composer";
import { MessageColumn } from "@/app/(application)/chat/components/message-column";
import {
  ChatDropTarget,
  type ChatDropController,
} from "@/app/(application)/chat/components/session-files/chat-drop-target";
import { SidePanel } from "@/components/primitives/side-panel";
import { LocaleSwitcher } from "@/components/shell/locale-switcher";
import { SessionFilesContent } from "@/components/widgets/files-panel/panel-content";
import { Button } from "@/components/ui/button";
import { useKeyboardInset } from "@/hooks/use-keyboard-inset";
import type { PublicAgentMeta } from "@/lib/api/public-agents";
import type { AgentSession } from "@/types/models/agent-session";
import type { Agent } from "@/types/models/agent";
import { AgentAvatar, publicPortrait } from "@/components/agent-avatar";

import { PublicApolloProvider } from "./public-apollo-provider";
import { PublicChatShell } from "./public-chat-shell";
import { usePublicChatSession } from "./use-public-chat-session";
import {
  usePublicSessionManager,
  type PublicSessionManager,
} from "./use-public-session-manager";

/** Minimal Agent cast: only fields the chat components actually read. */
function toAgent(meta: PublicAgentMeta, animations?: AnimationUrls): Agent {
  return {
    id: meta.id,
    name: meta.name,
    description: meta.description,
    image: publicPortrait(meta.image),
    welcomemessage: meta.welcomemessage,
    welcomemessage_translations: meta.welcomemessage_translations,
    slug: meta.slug,
    // Absolute URLs, not storage keys: AgentVisual resolves a key through an
    // authenticated presigned-URL endpoint, which a guest cannot call, so it
    // would fall back to a generic icon. These point at the public
    // /public-agents/:id/animation/:kind route instead and are built
    // server-side, where the backend base URL is available.
    animation_idle: animations?.idle,
    animation_responding: animations?.responding,
  } as unknown as Agent;
}

/** Public, already-resolved Lottie URLs built by the server page. */
export interface AnimationUrls {
  idle?: string;
  responding?: string;
}

/** Mobile-only history trigger (opens the rail's Sheet). Authenticated only —
 *  it reads useChatShell(), which only exists inside PublicChatShell. */
function MobileHistoryTrigger() {
  const t = useTranslations("publicAgents.chat");
  const { setHistorySheetOpen } = useChatShell();
  return (
    <Button
      variant="ghost"
      size="icon"
      className="lg:hidden"
      onClick={() => setHistorySheetOpen(true)}
      aria-label={t("history")}
    >
      <PanelLeft className="size-4" aria-hidden="true" />
    </Button>
  );
}

const CONVERSATION_COLUMN = "flex min-h-0 min-w-0 flex-1 flex-col";

/**
 * The conversation and its composer. Where guests have session files it is
 * also where a dropped or pasted file lands, as in the internal chat
 * (ChatDropTarget); everywhere else it is a plain column, so a guest without
 * files is never shown a drop overlay for something they cannot use.
 */
function ConversationColumn({
  dropController,
  children,
}: {
  dropController: ChatDropController | null;
  children: React.ReactNode;
}) {
  if (!dropController) return <div className={CONVERSATION_COLUMN}>{children}</div>;
  return (
    <ChatDropTarget controller={dropController} className={CONVERSATION_COLUMN}>
      {children}
    </ChatDropTarget>
  );
}

/**
 * The shared chat body. `sessionManager` is present only in authenticated mode
 * (it wraps Apollo hooks) — its presence turns on the server-session transport,
 * the Clear/Sign-out chrome, and the mobile history trigger. In authenticated
 * mode the body is a flex-1 column beside the docked HistoryRail (the rail is
 * mounted by PublicChatShell); anonymous mode keeps the railless h-dvh layout.
 */
function PublicChatBody({
  meta,
  agent,
  mode,
  userId,
  sessionManager,
  initialMessages,
}: {
  meta: PublicAgentMeta;
  agent: Agent;
  mode: "anonymous" | "authenticated";
  userId?: string | number;
  sessionManager?: PublicSessionManager;
  initialMessages?: UIMessage[];
}) {
  const t = useTranslations("publicAgents.chat");
  const authenticated = mode === "authenticated";
  // Files need an account and a stored session, so only signed-in guests get
  // them — and only when the agent has a file sandbox (the backend reports
  // and enforces both).
  const filesEnabled = authenticated && meta.guest_files_enabled === true;
  const { controller, clearConversation, filesSessionId, dropController } = usePublicChatSession({
    agent,
    mode,
    userId,
    sessionManager,
    initialMessages,
    filesEnabled,
  });
  const tChat = useTranslations("chat");

  return (
    <>
      {/* Authenticated: flex-1 column beside the docked rail (PublicChatShell
          owns the h-dvh host). Anonymous: standalone h-dvh column, no rail.
          NOTE: the UserContext.Provider lives ABOVE this component (screen
          root) — the HistoryRail is a SIBLING mounted by PublicChatShell and
          its useSessionMutations destructures the context value, so the
          provider must wrap the shell, not just this body. */}
      <div
        className={
          authenticated
            ? "flex min-h-0 min-w-0 flex-1 flex-col"
            : // h-dvh-keyboard: anonymous mode owns its own host, so it needs
              // the keyboard-aware height that PublicChatShell applies in
              // authenticated mode.
              "flex h-dvh-keyboard min-h-0 flex-col"
        }
      >
        <header className="flex h-12 shrink-0 items-center gap-3 border-b bg-background px-4">
          {authenticated ? <MobileHistoryTrigger /> : null}
          <AgentAvatar agent={agent} className="size-7" />
          <p className="min-w-0 truncate text-sm font-medium">{agent.name}</p>
          <div className="ml-auto flex items-center gap-1">
            {/* Guests have no account to hold a language preference, so this
                is their only way to change it. ?lang= presets it for them. */}
            <LocaleSwitcher />
            <Button
              variant="ghost"
              size="sm"
              onClick={clearConversation}
              aria-label={t("clear")}
            >
              <span>{t("clear")}</span>
            </Button>
            {authenticated && (
              <Button
                variant="ghost"
                size="sm"
                onClick={() =>
                  signOut({ callbackUrl: `/public/agents/${meta.id}` })
                }
                aria-label={t("signOut")}
              >
                <LogOut className="size-4" aria-hidden="true" />
                <span className="hidden sm:inline">{t("signOut")}</span>
              </Button>
            )}
          </div>
        </header>

        {/* Mirror session-screen.tsx: MessageColumn owns the conversation
            scroll (flex-1), the Composer is bottom chrome in a shrink-0 wrap. */}
        <ConversationColumn dropController={dropController}>
          {/* guestMode: credential/oauth short-circuits render a sign-in
              notice, never the live form (spec §4). */}
          <MessageColumn controller={controller} guestMode />
          <div className="shrink-0">
            {/* guestMode: no ＋ menu (prompts/knowledge/capabilities are
                internal-platform surfaces) in ANY public mode. guestFiles puts
                a single ＋ there instead, which opens the files panel, and
                turns on "@" for the files of that session. */}
            <Composer controller={controller} guestMode guestFiles={filesEnabled} guestFilesSessionId={filesSessionId} />
          </div>
        </ConversationColumn>
      </div>

      {/* Session files for signed-in guests: the same panel as the internal
          chat (upload, preview, download — including files the agent wrote),
          without "share as artifact", which leads into the internal library. */}
      {filesEnabled && (
        <SidePanel
          open={controller.filesPanelOpen && !!filesSessionId}
          onOpenChange={(open) => {
            void controller.setFilesPanelOpen(open);
          }}
          title={tChat("files.title")}
          resizable
          storageKey="public-chat-files"
          mobileSize="full"
        >
          {filesSessionId && (
            <SessionFilesContent sessionId={filesSessionId} shareable={false} />
          )}
        </SidePanel>
      )}
    </>
  );
}

/**
 * Remounts the conversation — and ONLY the conversation — when the session
 * changes or the shell signals a new chat. Sits inside PublicChatShell so the
 * history rail above it survives the switch; keying the whole screen instead
 * made the rail refetch and the page visibly reload on every session click.
 *
 * This is the public equivalent of the internal split, where the shell and
 * rail live in [agent]/layout.tsx and only [session]/page.tsx remounts.
 *
 * Keyed on the SERVER's session, not the manager's: the server id changes only
 * on a real navigation, whereas the manager's changes on a lazy create too —
 * which would remount mid-send and kill the in-flight stream the
 * replaceState in use-public-session-manager exists to protect.
 *
 * newChatNonce covers the one case navigation cannot: "New chat" after a lazy
 * create, where Next still believes it is at basePath and push() is a no-op.
 */
function ConversationBoundary({
  sessionId,
  children,
}: {
  sessionId?: string;
  children: React.ReactNode;
}) {
  const { newChatNonce } = useChatShell();
  return (
    <React.Fragment key={`${sessionId ?? "new"}:${newChatNonce}`}>
      {children}
    </React.Fragment>
  );
}

/** Authenticated body — instantiates the Apollo-backed session manager and the
 *  shared HistoryRail (via PublicChatShell). Only rendered inside
 *  PublicApolloProvider (usePublicSessionManager uses Apollo). */
function AuthenticatedChatBody({
  meta,
  agent,
  userId,
  initialSession,
  initialMessages,
}: {
  meta: PublicAgentMeta;
  agent: Agent;
  userId?: string | number;
  initialSession: AgentSession | null;
  initialMessages: UIMessage[];
}) {
  const basePath = `/public/agents/${meta.id}`;
  const sessionManager = usePublicSessionManager({
    agentId: agent.id,
    userId,
    initialSession: initialSession ? { id: initialSession.id } : null,
    basePath,
  });

  // The provider must sit ABOVE PublicChatShell: the HistoryRail it mounts
  // reaches useSessionMutations, which destructures the context value —
  // a null default crashes SSR. Minimal { id } is null-safe for every
  // guarded access (see the integration report's UserContext audit).
  const userValue = React.useMemo(() => ({ user: { id: userId } }), [userId]);

  return (
    <UserContext.Provider value={userValue}>
      <PublicChatShell
        agent={agent}
        basePath={basePath}
        activeSessionId={sessionManager.currentSession?.id}
        serverSessionId={initialSession?.id}
        onNewChat={sessionManager.startNewSession}
      >
        <ConversationBoundary sessionId={initialSession?.id}>
          <PublicChatBody
            meta={meta}
            agent={agent}
            mode="authenticated"
            userId={userId}
            sessionManager={sessionManager}
            // Seeded from the same source the boundary is keyed on, so the
            // messages always belong to the session that caused the remount.
            // Gating on the manager's currentSession instead would show an
            // empty conversation when opening a session from a fresh chat,
            // because it only catches up an effect later.
            initialMessages={initialSession ? initialMessages : []}
          />
        </ConversationBoundary>
      </PublicChatShell>
    </UserContext.Provider>
  );
}

export function PublicChatScreen({
  meta,
  mode,
  userId,
  initialSession = null,
  initialMessages = [],
  animations,
}: {
  meta: PublicAgentMeta;
  mode: "anonymous" | "authenticated";
  userId?: string | number;
  /** Public Lottie URLs, built server-side (see toAgent). */
  animations?: AnimationUrls;
  /** Authenticated only: server-loaded session from ?session=<sid>. */
  initialSession?: AgentSession | null;
  /** Authenticated only: server-loaded messages for that session. */
  initialMessages?: UIMessage[];
}) {
  const agent = React.useMemo(
    () => toAgent(meta, animations),
    [meta, animations],
  );

  // Publishes --keyboard-inset for the h-dvh-keyboard hosts below. Mounted at
  // the screen root so both modes get it from a single listener.
  useKeyboardInset();

  // BOTH modes are wrapped in PublicApolloProvider + SessionProvider: the
  // reused Composer/MessageColumn call Apollo hooks on mount even for guests
  // (see the file header), so a missing provider crashed anonymous chat. For
  // anonymous mode getToken() resolves null (no session) — the client just
  // carries no auth header; guests' GraphQL calls would 401 server-side, which
  // is fine because nothing fires on mount except a query that degrades under
  // errorPolicy "all".
  return (
    <PublicApolloProvider>
      {mode === "authenticated" ? (
        <AuthenticatedChatBody
          meta={meta}
          agent={agent}
          userId={userId}
          initialSession={initialSession}
          initialMessages={initialMessages}
        />
      ) : (
        // Anonymous: a null user resolves Composer/MessageColumn's
        // `user ?`/`user &&` guards to unauthenticated behavior.
        <UserContext.Provider value={ANON_USER_VALUE}>
          <PublicChatBody meta={meta} agent={agent} mode="anonymous" />
        </UserContext.Provider>
      )}
    </PublicApolloProvider>
  );
}

/** Stable anonymous context value — never re-created across renders. */
const ANON_USER_VALUE = { user: null };
