"use client";

/**
 * SidekickPanel — the Sidekick's docked chat, beside every screen.
 *
 * A HOST, not a second chat, on the pattern of the artifact viewer's
 * `AgentPanel` (app/(application)/artifacts/open/[name]/agent-panel.tsx —
 * read its header first): it supplies its own `ChatShellContext` and mounts
 * the shared `SessionScreen` (the one `useChatSession` controller) and the
 * shared `HistoryRail` inside the `SidePanel` primitive.
 *
 * What differs from the artifact panel, and why:
 *
 * - **No URL at all.** This panel sits beside whatever page the user is on,
 *   so the conversation lives in the provider's `sessionId`, not in the
 *   address bar. The shell context's `selectSession` (see
 *   ChatShellContextValue) makes the rail open a session through state and
 *   makes every new-chat action skip its `router.push`; a push to the host
 *   page's own URL would re-run that page's server component (on /chat it
 *   would hand the page's own chat a new `initialSession` and reset it).
 *   The lazy session create still does its `replaceState`, so `sessionPath`
 *   returns the current URL unchanged.
 * - **Sessions are loaded here, client-side.** The artifact page loads its
 *   session on the server; a shell-level panel has no page of its own, so it
 *   fetches the session row and its first 50 messages with the same queries
 *   and the same shape the chat route uses, and remounts the screen (the
 *   shell nonce) when they arrive.
 * - **A session this screen created is adopted, not reloaded.** After the
 *   lazy create the provider learns the new id (so it survives navigation
 *   and reloads), but reloading it would remount the screen mid-stream.
 *   `handleController` records the id as the screen's own before it tells
 *   the provider, and the load effect skips an id the screen already shows.
 * - **It shows that it works.** `handleController` also derives what the
 *   turn is doing (`turnActivity`) for the `WorkingEdge` around the content;
 *   it is a string in state, so only a change of it re-renders the host.
 * - **Its history is the Sidekick's only.** The rail is the shared one, given
 *   the Sidekick agent, and `useChatSessions` lists one agent's sessions.
 *
 * Mount inside the app shell (Apollo, UserContext): it is rendered by
 * `AppShell` next to the workspace column, and reads its state from
 * `SidekickProvider`. It also runs the agent lookup that decides whether the
 * top-bar button shows: an agent query that comes back empty (an ineligible
 * user, an older backend) hides the button, and a panel restored open shows
 * a short "not available" state instead.
 */

import { useApolloClient, useQuery, type ApolloClient } from "@apollo/client";
import type { UIMessage } from "ai";
import { useTranslations } from "next-intl";
import * as React from "react";

// Reaching into the chat feature on purpose, as agent-panel.tsx does: the
// chat surface itself (shell context, history rail, session screen) and its
// queries, which this host must not fork. No tier zone covers
// components/sidekick, so no lint disable is needed here (agent-panel.tsx
// needs one because it sits in a feature folder). `ChatSessionController` is
// a type only, for the handle SessionScreen gives its host via `onController`.
import {
  ChatShellContext,
  type ChatShellContextValue,
} from "@/app/(application)/chat/components/chat-shell";
import {
  HistoryRail,
  type HistoryRailPaths,
} from "@/app/(application)/chat/components/history-rail";
import { SessionScreen } from "@/app/(application)/chat/components/session-screen";
import type { ChatSessionController } from "@/app/(application)/chat/hooks";
import {
  turnActivity,
  type TurnActivity,
} from "@/app/(application)/chat/use-turn-progress";
import {
  GET_AGENT_BY_ID,
  GET_AGENT_MESSAGES,
  GET_AGENT_SESSION_BY_ID,
} from "@/app/(application)/chat/queries";
import { EmptyState } from "@/components/primitives/empty-state";
import { Button } from "@/components/ui/button";
import { Loading } from "@/components/primitives/loading";
import { LG_QUERY, SidePanel } from "@/components/primitives/side-panel";
import { ConfigContext } from "@/components/shell/config-context";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";

import { SIDEKICK_PANEL_ID, useSidekickInternals } from "./sidekick-provider";
import { renderSidekickStart } from "./sidekick-start";
import { WorkingEdge } from "./working-edge";

/** Stable identity: SessionScreenInner is memoized on its props. */
const NO_MESSAGES: UIMessage[] = [];

const PANEL_WIDTH = 480;
const PANEL_MIN = 360;
const PANEL_MAX = 900;

/** The conversation the mounted SessionScreen was built from. */
type Screen = {
  /** The shell's newChatNonce: SessionScreen remounts when it changes. */
  nonce: number;
  session: AgentSession | null;
  messages: UIMessage[];
  /** The session this screen created itself (lazy create), once it has. */
  adoptedId: string | null;
};

const PRISTINE: Screen = {
  nonce: 0,
  session: null,
  messages: NO_MESSAGES,
  adoptedId: null,
};

/** The live session id of a controller, or null before the lazy create. */
const liveSessionId = (controller: ChatSessionController | null) => {
  const id = controller?.session?.id;
  return id && id !== "new" ? id : null;
};

/** The lazy create's URL swap must leave the host page's URL as it is. */
const currentUrl = () =>
  `${window.location.pathname}${window.location.search}${window.location.hash}`;

/**
 * The session row and its first 50 messages — the same queries and the same
 * shape as chat/[agent]/[session]/page.tsx, client-side. Null when the row is
 * not there for this user (deleted, or not theirs). Throws on a failed load:
 * the client runs with `errorPolicy: "all"`, so a GraphQL error arrives as
 * `errors` beside null data, and reading that as "no messages" would open the
 * conversation empty with no notice.
 */
async function loadSession(
  client: ApolloClient<object>,
  id: string,
): Promise<{ session: AgentSession; messages: UIMessage[] } | null> {
  const [sessionResult, messagesResult] = await Promise.all([
    client.query({ query: GET_AGENT_SESSION_BY_ID, variables: { id } }),
    client.query({
      query: GET_AGENT_MESSAGES,
      variables: {
        page: 1,
        limit: 50,
        sort: { field: "createdAt", direction: "DESC" },
        filters: { session: { eq: id } },
      },
    }),
  ]);
  for (const result of [sessionResult, messagesResult]) {
    if (result.error || (result.errors && result.errors.length > 0)) {
      throw result.error ?? new Error(result.errors![0].message);
    }
  }
  const session = (sessionResult.data?.agent_sessionById ?? null) as
    | AgentSession
    | null;
  if (!session) return null;
  const items = (messagesResult.data?.agent_messagesPagination?.items ??
    []) as Array<{ content: string }>;
  // Newest first out of the query; the conversation reads oldest first.
  const messages = items.map((item) => JSON.parse(item.content) as UIMessage).reverse();
  return { session, messages };
}

export function SidekickPanel() {
  const t = useTranslations("sidekick");
  const { eligible, agentId, open, setOpen, setAgentMissing } =
    useSidekickInternals();

  const agentQuery = useQuery(GET_AGENT_BY_ID, {
    variables: { id: agentId },
    skip: !eligible || !agentId,
  });
  const agent = (agentQuery.data?.agentById ?? null) as Agent | null;
  const settled = eligible && !agentQuery.loading && agentQuery.called;
  // An error is not an answer: a transient failure keeps the button, and the
  // next open retries (AgentLookupFailed). Only an empty result hides it.
  const failed = settled && !agent && !!agentQuery.error;
  const missing = settled && !agent && !agentQuery.error;

  React.useEffect(() => {
    setAgentMissing(missing);
  }, [missing, setAgentMissing]);

  if (!eligible || !open) return null;

  const close = () => setOpen(false);

  return (
    // The app shell has no definite height (chat-shell.tsx says why), so the
    // docked panel takes its own: the viewport minus the fixed h-12 top bar,
    // pinned below it while the page scrolls. Below lg SidePanel is a Sheet,
    // portalled out of here, and this wrapper takes no width.
    <div className="flex shrink-0 lg:sticky lg:top-12 lg:mt-12 lg:h-[calc(100dvh-3rem)] lg:self-start">
      {agent ? (
        <SidekickConversation agent={agent} onClose={close} />
      ) : (
        <SidePanel
          id={SIDEKICK_PANEL_ID}
          open
          onOpenChange={(next) => {
            if (!next) close();
          }}
          title={t("title")}
          resizable
          storageKey="sidekick-panel"
          width={PANEL_WIDTH}
          minWidth={PANEL_MIN}
          maxWidth={PANEL_MAX}
          mobileSize="full"
        >
          {failed ? (
            <AgentLookupFailed retry={() => void agentQuery.refetch()} />
          ) : missing ? (
            <div className="flex h-full items-center justify-center p-4">
              <EmptyState
                variant="quiet"
                title={t("unavailableTitle")}
                description={t("unavailableDescription")}
              />
            </div>
          ) : (
            <div className="flex h-full items-center justify-center p-4">
              <Loading className="size-5" />
            </div>
          )}
        </SidePanel>
      )}
    </div>
  );
}

/** Mounted on each open while the agent lookup has failed: retries once on
 *  mount, and offers a manual retry. */
function AgentLookupFailed({ retry }: { retry: () => void }) {
  const t = useTranslations("sidekick");
  const retryRef = React.useRef(retry);
  React.useEffect(() => {
    retryRef.current();
  }, []);
  return (
    <div className="flex h-full items-center justify-center p-4">
      <EmptyState
        variant="error"
        title={t("loadFailedTitle")}
        description={t("loadFailedDescription")}
        action={{ label: t("retry"), onClick: retry }}
      />
    </div>
  );
}

function SidekickConversation({
  agent,
  onClose,
}: {
  agent: Agent;
  onClose: () => void;
}) {
  const t = useTranslations("sidekick");
  const client = useApolloClient();
  const { sessionId, setSessionId, getContext } = useSidekickInternals();
  const config = React.useContext(ConfigContext);
  // Without a recommended model the backend refuses a turn that names none
  // (400 "Choose a model for the Sidekick."), so the composer waits for one.
  const modelRequired = !config?.sidekick?.recommendedModel;

  // --- the screen context sent with every message ------------------------------
  // A stable function (SessionScreen is memoized, and a new one on every
  // navigation would re-render the whole conversation) that reads the
  // provider's latest getContext when the controller sends, never the one
  // from when the panel mounted.
  const getContextRef = React.useRef(getContext);
  React.useEffect(() => {
    getContextRef.current = getContext;
  }, [getContext]);
  const extraBody = React.useCallback(
    () => ({ sidekickContext: getContextRef.current() }),
    [],
  );

  const [screen, setScreen] = React.useState<Screen>(PRISTINE);
  const shownId = screen.session?.id ?? screen.adoptedId;

  // --- the controller SessionScreen instantiates ---------------------------
  // SessionScreenInner hands it up after every render. The first report from
  // a freshly keyed screen is its starting point; a later change from no
  // session to one is the lazy create, which the provider has to learn.
  const controllerRef = React.useRef<ChatSessionController | null>(null);
  // What the turn is doing, for the working edge. A string, so the report
  // after every streamed token re-renders nothing until it changes.
  const [activity, setActivity] = React.useState<TurnActivity>("idle");
  const seenRef = React.useRef<{ nonce: number; id: string | null } | null>(
    null,
  );
  const handleController = React.useCallback(
    (controller: ChatSessionController) => {
      controllerRef.current = controller;
      setActivity(turnActivity(controller));
      const id = liveSessionId(controller);
      const seen = seenRef.current;
      if (!seen || seen.nonce !== screen.nonce) {
        seenRef.current = { nonce: screen.nonce, id };
        return;
      }
      if (id === seen.id) return;
      seen.id = id;
      if (!id) return;
      const nonce = screen.nonce;
      // Recorded as this screen's own first, so the load effect below does
      // not fetch it and remount the conversation mid-stream.
      setScreen((current) =>
        current.nonce === nonce ? { ...current, adoptedId: id } : current,
      );
      setSessionId(id);
    },
    [screen.nonce, setSessionId],
  );

  // --- following the provider's sessionId ----------------------------------
  const requestRef = React.useRef(0);
  const [loadingId, setLoadingId] = React.useState<string | null>(null);
  // The id whose load failed. The effect leaves it alone until the user
  // retries, and the stored id is kept: a network blip must not forget the
  // conversation.
  const [failedId, setFailedId] = React.useState<string | null>(null);
  React.useEffect(() => {
    if (sessionId === shownId) return;
    if (sessionId !== null && sessionId === failedId) return;
    const request = ++requestRef.current;
    if (sessionId === null) {
      // Cleared from outside the panel's own New chat (which resets the
      // screen itself): show a pristine conversation.
      setLoadingId(null);
      setScreen((current) => ({ ...PRISTINE, nonce: current.nonce + 1 }));
      return;
    }
    setLoadingId(sessionId);
    loadSession(client, sessionId)
      .then((result) => {
        if (request !== requestRef.current) return;
        setLoadingId(null);
        // Gone, not the user's, or not a Sidekick conversation: start fresh
        // rather than host another agent's session here.
        if (!result || result.session.agent !== agent.id) {
          setSessionId(null);
          return;
        }
        setScreen((current) => ({
          nonce: current.nonce + 1,
          session: result.session,
          messages: result.messages,
          adoptedId: null,
        }));
      })
      .catch((error: unknown) => {
        if (request !== requestRef.current) return;
        setLoadingId(null);
        console.error("[sidekick] session load failed", error);
        setFailedId(sessionId);
      });
  }, [sessionId, shownId, failedId, client, agent.id, setSessionId]);
  const loadFailed = sessionId !== null && sessionId === failedId;

  // --- the alternate ChatShellContext --------------------------------------
  const [historySheetOpen, setHistorySheetOpen] = React.useState(false);
  // Starts collapsed: a docked 256px rail would leave the panel no
  // conversation column. ChatHeader's History trigger brings it in.
  const [railCollapsed, setRailCollapsed] = React.useState(true);
  const toggleHistory = React.useCallback(() => {
    const isDesktop =
      typeof window !== "undefined" && window.matchMedia(LG_QUERY).matches;
    if (isDesktop) setRailCollapsed((prev) => !prev);
    else setHistorySheetOpen((prev) => !prev);
  }, []);

  // The whole of a new chat: nothing navigates (selectSession is set).
  const startNewChat = React.useCallback(() => {
    setHistorySheetOpen(false);
    requestRef.current += 1;
    setLoadingId(null);
    setFailedId(null);
    setScreen((current) => ({ ...PRISTINE, nonce: current.nonce + 1 }));
    setSessionId(null);
  }, [setSessionId]);

  const selectSession = React.useCallback(
    (id: string) => {
      setHistorySheetOpen(false);
      setSessionId(id);
    },
    [setSessionId],
  );

  // Inert, as in the artifact panel: there is no `[session]` route segment
  // here for the lazy-create window to gate, and startNewChat always resets.
  const beginLazyCreate = React.useCallback(() => () => {}, []);

  const shell = React.useMemo<ChatShellContextValue>(
    () => ({
      agent,
      historySheetOpen,
      setHistorySheetOpen,
      railCollapsed,
      setRailCollapsed,
      toggleHistory,
      newChatNonce: screen.nonce,
      startNewChat,
      hostShowsAgentName: true,
      // A Sidekick session has no URL of its own: the address bar is the
      // host page's. Collaborators reach it through their own panel history.
      hideShareLink: true,
      // Change cards, and no "enable this skill on the agent" (the agent
      // here is the Sidekick itself).
      sidekickSurface: true,
      beginLazyCreate,
      selectSession,
    }),
    [
      agent,
      historySheetOpen,
      railCollapsed,
      toggleHistory,
      screen.nonce,
      startNewChat,
      beginLazyCreate,
      selectSession,
    ],
  );

  // The rail's links still point at the full chat page, so a modified click
  // (new tab) opens the conversation there; a plain click goes through
  // selectSession and stays in the panel.
  const paths = React.useMemo<HistoryRailPaths>(
    () => ({
      session: (id: string) => `/chat/${agent.id}/${encodeURIComponent(id)}`,
      newChat: `/chat/${agent.id}/new`,
      search: null,
    }),
    [agent.id],
  );

  return (
    <ChatShellContext.Provider value={shell}>
      <SidePanel
        id={SIDEKICK_PANEL_ID}
        open
        onOpenChange={(next) => {
          if (!next) onClose();
        }}
        title={t("title")}
        resizable
        storageKey="sidekick-panel"
        width={PANEL_WIDTH}
        minWidth={PANEL_MIN}
        maxWidth={PANEL_MAX}
        mobileSize="full"
      >
        <WorkingEdge activity={activity}>
          {/* overflow-clip: only MessageColumn scrolls (agent-panel.tsx). */}
          <div
            className="relative flex h-full min-h-0 w-full overflow-clip"
            aria-busy={loadingId !== null || undefined}
          >
            <HistoryRail
              agent={agent}
              paths={paths}
              activeSessionId={shownId ?? undefined}
              hideAgentSwitcher
            />
            <SessionScreen
              agent={agent}
              initialSession={screen.session}
              initialMessages={screen.messages}
              sessionPath={currentUrl}
              onController={handleController}
              compact
              extraBody={extraBody}
              modelRequired={modelRequired}
              aboveComposer={renderSidekickStart}
            />
            {loadingId !== null ? (
              <div className="absolute inset-0 flex items-center justify-center bg-background/80">
                <Loading className="size-5" />
              </div>
            ) : loadFailed ? (
              <div
                role="alert"
                className="absolute inset-0 flex flex-col items-center justify-center gap-3 bg-background/95 p-4 text-center"
              >
                <p className="text-sm text-muted-foreground">
                  {t("sessionLoadFailed")}
                </p>
                <div className="flex gap-2">
                  <Button type="button" size="sm" onClick={() => setFailedId(null)}>
                    {t("retry")}
                  </Button>
                  <Button type="button" size="sm" variant="outline" onClick={startNewChat}>
                    {t("newChat")}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        </WorkingEdge>
      </SidePanel>
    </ChatShellContext.Provider>
  );
}
