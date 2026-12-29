"use client";

/**
 * The single chat hooks home (work item 2.3, owner: orchestration).
 *
 * - useChatSession   — the ChatSessionController: AI-SDK transport, lazy
 *                      session creation, token accounting, model override,
 *                      capability toggles, pre-approvals, pinned knowledge
 *                      scope, next-message attachments, suggestions, files
 *                      panel state, budget block. Decomposed 1:1 from the
 *                      legacy app/(application)/chat/[agent]/[session]/chat.tsx
 *                      monolith — every transport invariant is preserved
 *                      verbatim (see design/pages/chat.md §4 risks).
 * - useChatSessions  — the session list (history rail + search page data).
 * - useSessionMutations — named create / rename / delete / bulk delete.
 * - useAvailableModels  — LiteLLM-catalog vs Models-table switch.
 *
 * STABLE localStorage keys (regression contract — byte-identical to legacy):
 *   `pre-approved-tool-calls-${sessionId}`  (JSON string[] of tool ids)
 *   "chat.sessionFilesPanel.open"           ("true" | "false")
 */

import { useMutation, useQuery } from "@apollo/client";
import { useChat } from "@ai-sdk/react";
import {
  ChatAddToolApproveResponseFunction,
  DefaultChatTransport,
  FileUIPart,
  UIMessage,
  lastAssistantMessageIsCompleteWithApprovalResponses,
} from "ai";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { DemoChatTransport } from "@/lib/demo/chat-transport";
import { getCurrentPosition, turnsFor } from "@/lib/demo/current-position";
import { isDemoMode } from "@/lib/demo/flag";

import { UserContext } from "@/app/(application)/authenticated";
import { ConfigContext } from "@/components/shell/config-context";
import { useLanguage } from "@/components/shell/language-provider";
import { getPresignedUrl } from "@/components/primitives/file-picker";
import { getToken } from "@/lib/api/client";
import { getSessionClaimChecks, postClaimCheck, type ClaimCheckRequest } from "@/lib/api/claim-check";
import {
  MAX_ADOPT_KEYS,
  sessionFilesApi,
  type SessionFile,
} from "@/lib/api/session-files";
import { checkChatSessionWriteAccess } from "@/lib/check-chat-session-write-access";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";
import type { Item } from "@/types/models/item";

import {
  CREATE_AGENT_SESSION,
  GET_AGENT_SESSION_BY_ID,
  GET_AGENT_SESSIONS,
  chatSessionFilters,
  GET_LITELLM_CATALOG,
  GET_MY_MEMORIES,
  GET_USER_BY_ID,
  REMOVE_AGENT_SESSION_BY_ID,
  MARK_SESSION_SEEN,
  UPDATE_AGENT_SESSION_ITEMS,
  UPDATE_AGENT_SESSION_TITLE,
  myMemoriesKey,
} from "./queries";
import {
  COMPACTION_INSUFFICIENT,
  CONTEXT_COMPACTION_REQUIRED,
  computeContextOccupancy,
  deriveContextBudget,
  deriveContextState,
  type ContextState,
} from "./lib/context-budget";
import {
  WORKING_POLL_MS,
  shouldWatchForAnswer,
} from "@/lib/session-activity";
import { notifySessionActivityChanged } from "@/lib/session-activity-signal";
import { useHistoryRefresh } from "./use-history-refresh";
import { withApprovedTools } from "./approved-tools-body";
import { withoutRevokedKeys } from "@/lib/sidekick/approval-keys";
import { savedIdsFromMessages } from "./components/memory-panel-data";
import { answerTextOf, collectSources, hasPendingToolApproval, parseClaimCheckTrigger } from "./components/claim-check-data";
import type { ClaimCheckState } from "./components/claim-check";
import { createProjectCallIds } from "./lib/create-project";
import { useChatProjectFiles, type ChatProjectFiles } from "./use-project-files";
import { useSessionOwners, type SessionOwnerNames } from "./use-session-owners";
import { useInputSeed, type InputSeedMode, type PendingInput } from "./use-input-seed";

// ---------------------------------------------------------------------------
// Shared types (binding contracts)
// ---------------------------------------------------------------------------

export type ChatStatus = "submitted" | "streaming" | "ready" | "error";

/**
 * Delay between a turn finishing here and marking the session read. The
 * backend stamps last_answer_at in its stream onFinish, which runs after the
 * finish part has already reached this tab — marking immediately would often
 * land first and leave the row looking unread.
 */
const SEEN_AFTER_TURN_MS = 1_500;

export interface TokenCounts {
  totalTokens: number;
  reasoningTokens: number;
  inputTokens: number;
  outputTokens: number;
  cachedInputTokens: number;
}

export interface UseChatSessionArgs {
  agent: Agent;
  initialSession: AgentSession | null; // null on /new
  initialMessages: UIMessage[];
  /** ChatShell's lazy-create window marker (stable identity — passed as a
   *  prop through SessionScreen rather than read from context here, so the
   *  React.memo around the conversation column keeps holding). */
  beginLazyCreate: () => () => void;
  /**
   * Where createSession's URL swap (see below) should land, given the new
   * session's id. Defaults to the internal /chat/<agent>/<id> route —
   * byte-identical to the historical hardcoded literal. A host that mounts
   * SessionScreen somewhere else (e.g. the artifact panel, on
   * /artifacts/open/<name>) supplies its own destination so the first send
   * doesn't rewrite that host's URL out from under it.
   */
  sessionPath?: (sessionId: string) => string;
  /**
   * Whether the persisted "chat.sessionFilesPanel.open" preference may
   * re-open the files panel on mount. Default true (full-page chat, where
   * the preference was set and where a docked panel costs nothing).
   *
   * A host whose column is too narrow to afford the panel passes false: the
   * preference is global, so a user who once left the panel open in chat
   * would otherwise get it restored in every other surface that mounts this
   * hook — including one where the panel is almost never what they want (the
   * artifact viewer's agent panel: those files live in a knowledge base, not
   * in the session). Only the RESTORE is suppressed; an explicit
   * setFilesPanelOpen(true) still opens and still persists.
   */
  restoreFilesPanel?: boolean;
  /**
   * Project for a session this screen creates lazily. Ignored when
   * initialSession is set: an existing conversation keeps whatever project it
   * has. The artifact panel passes the project an artifact's open request
   * named, and only once the viewer's access to it was confirmed — this hook
   * trusts the id it is given, as the project page's new-session dialog does.
   */
  project?: string | null;
  /**
   * Extra fields for the body of every request this controller sends. Read
   * at send time (through a ref), never captured at mount, so a host whose
   * fields change while the screen stays mounted always sends the current
   * ones. The Sidekick panel passes `() => ({ sidekickContext })`; every
   * other host leaves it out and sends exactly what it sent before.
   */
  extraBody?: () => Record<string, unknown>;
  /**
   * The backend has no model of its own to fall back on for this agent (the
   * Sidekick without a recommended model): until a model override is chosen
   * the controller reports `modelMissing` and the composer does not send.
   */
  modelRequired?: boolean;
}

/**
 * The decomposed chat.tsx monolith state. Instantiated EXACTLY ONCE in
 * session-screen.tsx and passed down by prop. No sibling may duplicate any
 * of this state.
 */
export interface ChatSessionController {
  // identity & access
  agent: Agent;
  session: AgentSession | null;
  writeAccess: boolean;
  creatorEmail?: string;
  // transport (AI SDK passthrough)
  messages: UIMessage[];
  status: ChatStatus;
  /**
   * A turn is running on the server that this tab is not receiving — the
   * viewer arrived (or came back) mid-answer. `status` is "ready" throughout,
   * so anything deciding whether a conversation is busy has to consult this
   * too (see turnInFlight in lib/session-activity).
   */
  catchingUp: boolean;
  sendUserMessage: (text: string) => Promise<void>;
  sendQuestionAnswer: (answerText: string) => void;
  stop: () => void;
  regenerate: () => void;
  setMessages: (m: UIMessage[] | ((prev: UIMessage[]) => UIMessage[])) => void;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
  ensureSession: () => Promise<AgentSession | null>;
  error: string | null;
  errorRaw: string | null;
  clearError: () => void;
  // token accounting (items 27/38)
  tokenCounts: TokenCounts;
  maxInputLength: number;
  // per-request model override (item 26)
  modelOverride: string | null;
  setModelOverride: (modelId: string | null) => void;
  /** `modelRequired` was given and no override is chosen yet: sending waits.
   *  Optional so hosts that build their own controller can leave it out. */
  modelMissing?: boolean;
  // capability toggles (items 69–71)
  disabledTools: string[];
  toggleTool: (id: string) => void;
  enableAll: (ids: string[]) => void;
  disableAll: (ids: string[]) => void;
  // tool pre-approvals (item 50)
  preApprovedTools: string[];
  approveToolForChat: (toolId: string) => void;
  revokePreApprovedTool: (toolId: string) => void;
  // pinned knowledge scope (items 66/67) — gids are "ctx" or "ctx/item"
  sessionItems: string[] | null;
  addSessionItems: (gids: string[]) => Promise<void>;
  removeSessionItem: (gid: string) => Promise<void>;
  replaceSessionItems: (gids: string[]) => Promise<void>;
  // next-message attachments (items 74/75)
  fileItems: string[] | null;
  addFileItem: (s3Key: string) => void;
  removeFileItem: (s3Key: string) => void;
  // follow-up suggestions (item 63)
  suggestions: string[];
  // session files panel (items 64/79)
  filesPanelOpen: boolean;
  /**
   * `persist` (default `true`) mirrors the open/closed state to the stable
   * "chat.sessionFilesPanel.open" localStorage key, which is this user's
   * GLOBAL default for every future chat. That default must be the user's
   * own choice, not a side effect of something else opening the panel on
   * their behalf — pass `false` for a transient open (the artifact-panel
   * open-request flow, task 9: an artifact attaching files must show them
   * to the user without opting every unrelated chat into "files panel open
   * by default" forever).
   */
  setFilesPanelOpen: (open: boolean, persist?: boolean) => Promise<void>;
  sessionFilesCount: number | null;
  /**
   * The session's project folder (sidebar section, header chip, "@" list).
   * `null`: no project, or the caller may not see its files. Optional
   * because surfaces without project sessions (guest chat) leave it out.
   */
  projectFiles?: ChatProjectFiles | null;
  /** The open panel's project poll feeds back in here; `null` = access lost. */
  syncProjectFiles?: (
    listing: { canWrite: boolean; files: SessionFile[] } | null,
  ) => void;
  /**
   * Adopt already-uploaded S3 keys (the artifact-panel attach flow: an
   * artifact iframe uploads with the VIEWER's token, then hands the chat
   * panel the resulting keys) into this session's own file prefix, so the
   * agent's sandbox sees them on the next turn. Mirrors `addSessionItems`
   * exactly: lazy `ensureSession`, a toast on `errors.sessionCreateFailed`
   * if that fails, then the adopt call, then `refreshFilesCount`.
   * Deliberately NOT riding on the session-create mutation — session
   * creation is lazy, and coupling the two means handling that race.
   */
  addSessionFiles: (keys: string[]) => Promise<void>;
  // prefill seed channel (artifact-agent-panel plan, task 9) ----------------
  // There is no `controller.setInput`: the composer owns `input` as its own
  // `useState` (composer.tsx:114). The existing `?q=` deep link only works
  // because the composer reads `useSearchParams()` itself, seeded ONCE per
  // mount behind `deepLinkSeededRef` — deliberately, so a stale closure can
  // never win a race against the user's first keystroke. That guard also
  // means a SECOND artifact-panel button click, in an already-mounted
  // panel, would be silently ignored by that path.
  //
  // So this is a separate, nonce-carrying, CONSUME-ONCE signal: `seedInput`
  // bumps the nonce on every call — even called twice with identical text —
  // and the composer applies it keyed on the nonce (not the text), then
  // calls `consumePendingInput()` so a later unrelated re-render can never
  // re-apply the same slot. The `?q=`/`?items=` deep link and its guard stay
  // exactly as they are; this is a different channel for a different race.
  //
  // `append`: true adds the text as its own paragraph under the draft (a
  // suggested prompt); "inline" inserts it at the cursor (the "@" reference
  // of a file just dropped or pasted into the chat).
  pendingInput: PendingInput | null;
  seedInput: (text: string, append?: InputSeedMode) => void;
  consumePendingInput: () => void;
  // memory panel (memory redesign spec §4.3)
  memoryPanelOpen: boolean;
  setMemoryPanelOpen: (open: boolean) => void;
  myMemoriesCount: number | null;
  // budget (item 73)
  budgetExceeded: boolean;
  // managed context (item 72)
  managedContextEnabled: boolean;
  // context-window management (spec 2026-07-07)
  contextWindow: number | null;
  contextOccupancy: number;
  contextState: ContextState;
  compacting: boolean;
  compactConversation: (steer?: string) => Promise<boolean>;
  // claim check (spec §5) — keyed by message id so MessageColumn can read a
  // message's state without prop-drilling.
  claimChecks: Record<string, ClaimCheckState>;
}

// ---------------------------------------------------------------------------
// useChatSession
// ---------------------------------------------------------------------------

/** Raw read, byte-identical to the legacy onSubmit: the body value sent as
 *  `approvedTools` is either the raw JSON string or an empty array. */
function readApprovedToolsRaw(sessionId: string | undefined): string | never[] {
  try {
    return (
      window.localStorage.getItem(`pre-approved-tool-calls-${sessionId}`) || []
    );
  } catch {
    return [];
  }
}

function readPreApprovedList(sessionId: string | undefined): string[] {
  if (!sessionId) return [];
  try {
    const raw = window.localStorage.getItem(
      `pre-approved-tool-calls-${sessionId}`,
    );
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed.filter((x) => typeof x === "string") : [];
  } catch {
    return [];
  }
}

/**
 * The body to post for one finished assistant message, or null when no check
 * should run. Pure so the decision is testable without React: the hook below
 * only owns *when* to call it and where to put the answer.
 */
export function claimCheckRequestFor({ message, question, session, agentId, locale }: {
  message: UIMessage;
  question: string;
  session: string | undefined;
  agentId: string;
  locale: string;
}): ClaimCheckRequest | null {
  const trigger = parseClaimCheckTrigger(message.metadata);
  if (!trigger) return null;
  // The turn is not over. A pause for tool approval emits `finish` and sets
  // the SDK status to "ready", so without this the check runs on the
  // half-answer; and because the SDK resumes the SAME assistant message id,
  // the caller's fired-set would then block the real check. Refusing here
  // rather than in the effect is deliberate: the effect adds to
  // `claimCheckFired` only AFTER this returns a body, so a null keeps the id
  // unclaimed and the resumed turn gets its check.
  if (hasPendingToolApproval(message)) return null;
  const sources = collectSources(message, trigger.sources);
  // One manifest entry can yield several sources — a web search cites
  // several pages, a session item has several chunks (claim-check-data.ts) —
  // so a length comparison is wrong: a fully-covered turn can recover MORE
  // sources than the manifest has entries (and, with the wrong fixture, a
  // turn where one entry contributed nothing can still match on COUNT if
  // another entry over-contributes — see the trigger test fixture named for
  // exactly that). What must hold is that EVERY entry contributed
  // something. An entry that produced nothing means the answer may rest on
  // evidence this client cannot send, and verifying against part of the
  // evidence scores grounded claims unsupported — a false "your answer was
  // unfounded" about the reader's own answer, the worst output this system
  // can produce.
  //
  // Multi-source ids are namespaced `${entryId}#<suffix>`, so a source
  // belongs to an entry when its id either equals the entry's id or starts
  // with `${entryId}#`. Anchored on the known entry id rather than split on
  // "#" and compared: nothing forbids an entry's own id (an `item_id`, say)
  // from containing a literal "#", and splitting it would look the entry up
  // under a truncated key — a silent false refusal on a fully covered turn,
  // with no error and nothing in the logs.
  const contributedBy = (entryId: string) =>
    sources.some((s) => s.id === entryId || (s.id ?? "").startsWith(`${entryId}#`));
  const uncovered = trigger.sources.filter((entry) => !contributedBy(entry.id));
  if (uncovered.length > 0) {
    // The one signal this branch was missing. Refusing is correct and
    // deliberate, but it is also silent: an admin asking "why is there no
    // panel on this answer" had nothing to look at — no log line, no error,
    // no user-visible difference from "the agent has the check off". Dev
    // only, so nothing changes for a reader.
    if (process.env.NODE_ENV === "development") {
      // eslint-disable-next-line no-console
      console.debug(
        "[claim-check] no check: the manifest named sources this message could not produce:",
        uncovered.map((entry) => `${entry.type}:${entry.id}`).join(", "),
      );
    }
    return null;
  }
  const answer = answerTextOf(message);
  if (!answer.trim()) return null;
  return {
    question,
    answer,
    sources,
    agent: agentId,
    ...(session ? { session, messageId: message.id } : {}),
    locale,
  };
}

export function useChatSession({
  agent,
  initialSession,
  initialMessages,
  beginLazyCreate,
  sessionPath = (id: string) => `/chat/${agent.id}/${id}`,
  restoreFilesPanel = true,
  project = null,
  extraBody,
  modelRequired = false,
}: UseChatSessionArgs): ChatSessionController {
  const t = useTranslations("chat");
  const configContext = React.useContext(ConfigContext);
  const { user } = React.useContext(UserContext);
  const { locale } = useLanguage();
  const canCapture = !!configContext?.sidekick?.agentId &&
    agent.id.toLowerCase() === configContext.sidekick.agentId.toLowerCase() &&
    typeof document !== "undefined" && typeof MessageChannel !== "undefined";

  // --- errors ---------------------------------------------------------------
  const [error, setError] = React.useState<string | null>(null);
  const [errorRaw, setErrorRaw] = React.useState<string | null>(null);
  const clearError = React.useCallback(() => {
    setError(null);
    setErrorRaw(null);
  }, []);

  // --- budget (item 73) — cap reached blocks sending -------------------------
  const budgetExceeded = !!(
    user?.budget &&
    user.budget.max_budget != null &&
    user.budget.max_budget > 0 &&
    user.budget.spend >= user.budget.max_budget
  );

  // --- attachments (items 74/75) ---------------------------------------------
  const [files, setFiles] = React.useState<FileUIPart[] | null>(null);
  const [fileItems, setFileItems] = React.useState<string[] | null>(null);

  // --- pinned knowledge scope (items 66/67) ----------------------------------
  const [sessionItems, setSessionItems] = React.useState<string[] | null>(
    initialSession?.session_items || null,
  );

  // --- per-request model override (item 26) ----------------------------------
  const [modelOverride, setModelOverrideState] = React.useState<string | null>(
    null,
  );
  const modelOverrideRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    modelOverrideRef.current = modelOverride;
  }, [modelOverride]);
  const setModelOverride = React.useCallback(
    (modelId: string | null) => {
      // null / the agent's own model clears the override (contract).
      setModelOverrideState(
        !modelId || modelId === agent.model ? null : modelId,
      );
    },
    [agent.model],
  );
  const modelMissing = modelRequired && !modelOverride;

  // --- host-supplied body fields ----------------------------------------------
  // The transport below is built once, on the first render, so it reaches the
  // host's latest function through this ref.
  const extraBodyRef = React.useRef(extraBody);
  React.useEffect(() => {
    extraBodyRef.current = extraBody;
  }, [extraBody]);

  // --- capability toggles (items 69–71) --------------------------------------
  const [disabledTools, setDisabledTools] = React.useState<string[]>([]);
  // Latest-value mirror: sendQuestionAnswer can be invoked from a memoized
  // message item whose closure predates the latest toggle state.
  const disabledToolsRef = React.useRef<string[]>(disabledTools);
  React.useEffect(() => {
    disabledToolsRef.current = disabledTools;
  }, [disabledTools]);
  const toggleTool = React.useCallback((id: string) => {
    setDisabledTools((prev) =>
      prev.includes(id) ? prev.filter((name) => name !== id) : [...prev, id],
    );
  }, []);
  const enableAll = React.useCallback((ids: string[]) => {
    setDisabledTools((prev) => prev.filter((id) => !ids.includes(id)));
  }, []);
  const disableAll = React.useCallback((ids: string[]) => {
    setDisabledTools((prev) => Array.from(new Set([...prev, ...ids])));
  }, []);

  // --- suggestions (item 63) --------------------------------------------------
  const [suggestions, setSuggestions] = React.useState<string[]>([]);
  const suggestionAbortRef = React.useRef<AbortController | null>(null);

  // --- instance liveness -------------------------------------------------------
  // The nonce-keyed remount (session-screen.tsx) can tear this instance down
  // while a lazy session create is in flight; orphaned continuations must not
  // fire global side effects (URL swap, sendMessage) against the fresh screen.
  const aliveRef = React.useRef(true);
  React.useEffect(() => {
    aliveRef.current = true; // Strict Mode re-runs effects after a simulated unmount
    return () => {
      aliveRef.current = false;
    };
  }, []);
  // Generation stamp for the lazy-create flow. aliveRef alone misses
  // param-only [session] navigations, where the App Router PRESERVES this
  // instance (see the reset effect below): an in-flight create then belongs
  // to the abandoned flow and must not swap the URL, overwrite the session
  // state, or send. Bumped by the reset effect on every session change.
  const sessionEpochRef = React.useRef(0);

  // --- session identity (item 34: lazy creation) ------------------------------
  const [currentSession, setCurrentSession] = React.useState<AgentSession | null>(
    initialSession,
  );
  const currentSessionRef = React.useRef<AgentSession | null>(initialSession);
  React.useEffect(() => {
    currentSessionRef.current = currentSession;
  }, [currentSession]);

  const [writeAccess, setWriteAccess] = React.useState<boolean>(
    initialSession ? checkChatSessionWriteAccess(initialSession, user) : true,
  );

  const [createAgentSession] = useMutation(CREATE_AGENT_SESSION, {
    // STRING operation names kept so observers of both the monolith documents
    // and the chat/queries.ts copies refresh (binding contract).
    refetchQueries: [GET_AGENT_SESSIONS, "GetAgentSessions", GET_USER_BY_ID, "GetUserById"],
  });
  const [updateAgentSessionItems] = useMutation(UPDATE_AGENT_SESSION_ITEMS);

  // --- creator attribution (item 29 support) ----------------------------------
  const creatorQuery = useQuery(GET_USER_BY_ID, {
    variables: { id: currentSession?.created_by },
    skip: !currentSession?.created_by,
  });
  const creatorEmail: string | undefined =
    creatorQuery.data?.userById?.email ?? undefined;

  // --- managed context (item 72) ----------------------------------------------
  const managedContextEnabled = React.useMemo(() => {
    return (
      agent.tools
        ?.find((tool) => tool.id === "agentic_context_search")
        ?.config.find((c) => c.name === "managed_context")?.variable === "true" ||
      // @ts-ignore — backend sometimes delivers a real boolean here
      agent.tools
        ?.find((tool) => tool.id === "agentic_context_search")
        ?.config.find((c) => c.name === "managed_context")?.variable === true
    );
  }, [agent.tools]);

  // --- context-window management -------------------------------------------
  const litellmCatalogQuery = useQuery(GET_LITELLM_CATALOG, {
    fetchPolicy: "cache-first",
  });

  const contextWindow = React.useMemo<number | null>(() => {
    if (modelOverride && modelOverride !== agent.model) {
      const entry = (litellmCatalogQuery.data?.litellmCatalog ?? []).find(
        (m: { model_name: string }) => m.model_name === modelOverride,
      );
      const w = entry?.max_input_tokens ?? entry?.max_tokens;
      // Unknown override window → null (hide the meter) rather than the base
      // agent's window, which may wildly overstate a smaller model.
      return typeof w === "number" && w > 0 ? w : null;
    }
    return typeof agent.maxContextLength === "number" && agent.maxContextLength > 0
      ? agent.maxContextLength
      : null;
  }, [modelOverride, agent.model, agent.maxContextLength, litellmCatalogQuery.data]);

  const [serverContextBlocked, setServerContextBlocked] = React.useState(false);
  const [compacting, setCompacting] = React.useState(false);

  // --- input budget (item 60): 80% of the REAL context window × ~4 chars/token
  const maxInputLength = contextWindow
    ? Math.floor(contextWindow * 0.8 * 4)
    : 50000;

  // --- transport (items 32/33/71 — invariants verbatim from the monolith) -----
  const {
    messages,
    sendMessage,
    status,
    stop,
    regenerate,
    setMessages,
    addToolApprovalResponse,
  } = useChat({
    messages: initialMessages,
    sendAutomaticallyWhen: lastAssistantMessageIsCompleteWithApprovalResponses,
    // Throttle the messages and data updates to 100ms (10 renders/s). At the
    // previous 50ms, a single slow tick on a large conversation saturated the
    // main thread; 100ms halves the per-second render budget with no visible
    // loss of streaming smoothness.
    experimental_throttle: 100,
    onData(part) {
      const session = currentSessionRef.current?.id;
      const backend = configContext?.backend;
      if (!canCapture || !session || !backend || part.type !== "data-artifact-capture") return;
      if (!("transient" in part) || part.transient !== true) return;
      // Do not block the SDK's stream reader. A lost tab or failed upload
      // expires on the server so the turn can still finish.
      void import("@/lib/sidekick/artifact-capture")
        .then(({ answerArtifactCapture }) => answerArtifactCapture(part.data, session, backend, getToken))
        .catch(() => {});
    },
    onError: (err) => {
      if (err?.message?.includes(CONTEXT_COMPACTION_REQUIRED)) {
        setServerContextBlocked(true);
        return; // dedicated blocked-composer state, not the generic alert
      }
      if (process.env.NODE_ENV === "development") {
        console.error("[Chat Error]", err?.message);
      }
      setErrorRaw(err?.message || null);
      try {
        // A JSON error body names its text `message`, or `detail` for a
        // route refusal (403/400) — e.g. the Sidekick's "Choose a model".
        // A JSON body with neither is never shown raw: the alert says
        // "unexpected" and the body stays in the Details disclosure
        // (errorRaw, set above).
        const parsed = JSON.parse(err?.message);
        const text =
          typeof parsed?.message === "string"
            ? parsed.message
            : typeof parsed?.detail === "string"
              ? parsed.detail
              : null;
        setError(text || t("errors.unexpected"));
      } catch {
        setError(err?.message || t("errors.unexpected"));
      }
    },
    transport: isDemoMode()
      ? new DemoChatTransport({
          // Resolved per send, not captured here: this options object is built
          // when the controller mounts, which can precede the tour writing its
          // position, and a snapshot would leave the wrong chapter's script in
          // place for good.
          turns: () => turnsFor(getCurrentPosition().chapter),
        })
      : new DefaultChatTransport({
          api: `${configContext?.backend}${agent.slug}/${agent.id}`,
          // only send the last message to the server: we load
          // the history from the database.
          prepareSendMessagesRequest: async ({ messages, id: chatId, body }) => {
            const token = await getToken();
            if (!token) {
              throw new Error("No valid session token available.");
            }
            const session = currentSessionRef.current;
            if (!session) {
              throw new Error("No session available.");
            }
            const override = modelOverrideRef.current;
            return {
              body: {
                // The host's fields first, so they can never replace the
                // ones below. Merged here and only here: this callback runs
                // for every request (sendUserMessage, sendQuestionAnswer,
                // regenerate and the automatic resend after an approval
                // answer), and calling the host's function now is what makes
                // it current at send time.
                ...(extraBodyRef.current?.() ?? {}),
                // Every request the transport makes passes through here —
                // including the automatic re-submit after an approval answer,
                // which carries no body of its own. Reading the pre-approval
                // list here is what makes "Allow for this chat" hold for the
                // rest of the turn instead of only from the next message on.
                ...withApprovedTools(body as Record<string, unknown> | undefined, session.id),
                ...(canCapture ? { artifactCapture: "canvas-v1" } : {}),
                message: messages[messages.length - 1],
                id: chatId,
                session: session.id,
              },
              headers: {
                User: user.id,
                Session: session.id,
                Authorization: `Bearer ${token}`,
                Stream: "true",
                ...(override && override !== agent.model
                  ? { "X-Exulu-Model-Override": override }
                  : {}),
              },
            };
          },
        }),
  });

  const contextOccupancy = React.useMemo(() => computeContextOccupancy(messages), [messages]);
  const contextBudget = contextWindow ? deriveContextBudget(contextWindow) : null;
  const contextState = deriveContextState(contextOccupancy, contextBudget, serverContextBlocked);

  // --- reset on session navigation (page params change without remount) -------
  React.useEffect(() => {
    sessionEpochRef.current += 1;
    setCurrentSession(initialSession);
    currentSessionRef.current = initialSession;
    setWriteAccess(
      initialSession ? checkChatSessionWriteAccess(initialSession, user) : true,
    );
    setSessionItems(initialSession?.session_items || null);
    // Keep the visible conversation in sync when the route's session changes
    // without a remount (App Router preserves client state across param-only
    // navigations — the legacy monolith reset currentSession the same way).
    setMessages(initialMessages);
    handledProjectCalls.current = new Set(createProjectCallIds(initialMessages));
    clearProjectLookup();
    clearError();
    setServerContextBlocked(false);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSession, user]);

  // --- chat-list activity: seen marker + catching up (see lib/session-activity) --
  //
  // Two jobs, both about a viewer who left mid-answer and came back:
  //
  //  1. Having the conversation open means everything in it has been read, so
  //     the list's "answer waiting" marker clears. Re-marked on tab focus and
  //     a beat after each finished turn, because the server stamps
  //     last_answer_at in its onFinish — just AFTER the stream's finish part
  //     reaches this tab, so marking at that instant would race it.
  //
  //  2. A turn that is still running belongs to no stream here: this page was
  //     rendered from stored messages. So the session row is watched while it
  //     is working, and once it stops, the route is refreshed — which re-runs
  //     the server component and feeds the stored turn back in through
  //     initialMessages, rather than this hook hand-merging messages into a
  //     transport it does not own.
  const router = useRouter();
  const [markSessionSeen] = useMutation(MARK_SESSION_SEEN);
  const openSessionId = currentSession?.id;

  const markSeen = React.useCallback(() => {
    if (!openSessionId) return;
    // A read marker is never worth surfacing an error for, and this is the
    // one call in the hook whose result nothing waits on — so it swallows
    // everything, including a mutate that hands back no promise at all.
    //
    // The lists are told AFTER the write lands, never before: re-reading
    // ahead of it would just load the stale last_seen_at and leave the
    // unread dot sitting on a conversation that is open on screen.
    void Promise.resolve(markSessionSeen({ variables: { id: openSessionId } }))
      .then(() => notifySessionActivityChanged())
      .catch(() => {});
  }, [openSessionId, markSessionSeen]);

  React.useEffect(() => {
    if (!openSessionId) return;
    markSeen();
    const onVisibilityChange = () => {
      if (document.visibilityState === "visible") markSeen();
    };
    document.addEventListener("visibilitychange", onVisibilityChange);
    return () =>
      document.removeEventListener("visibilitychange", onVisibilityChange);
  }, [openSessionId, markSeen]);

  React.useEffect(() => {
    if (!openSessionId || status !== "ready") return;
    const timer = setTimeout(markSeen, SEEN_AFTER_TURN_MS);
    return () => clearTimeout(timer);
  }, [openSessionId, status, markSeen]);

  // A turn starting or ending changes what every mounted chat list should
  // show for this conversation, and nothing else would tell them. Transitions
  // only — the first render is the list's own fetch, not a change.
  const lastStatusRef = React.useRef<string | null>(null);
  React.useEffect(() => {
    const previous = lastStatusRef.current;
    lastStatusRef.current = status;
    if (previous === null || previous === status) return;
    notifySessionActivityChanged();
  }, [status]);

  // Entered on arrival only: "the conversation I just opened was mid-answer".
  // Driven by initialSession (the server-rendered row) rather than the polled
  // one, so a finished poll cannot feed itself back in and watch forever.
  const [catchingUp, setCatchingUp] = React.useState(false);
  React.useEffect(() => {
    setCatchingUp(shouldWatchForAnswer(initialSession, status));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [initialSession]);

  const watchedSession = useQuery(GET_AGENT_SESSION_BY_ID, {
    variables: { id: openSessionId },
    skip: !catchingUp || !openSessionId,
    fetchPolicy: "network-only",
    pollInterval: WORKING_POLL_MS,
  });

  const watchedRow = watchedSession.data?.agent_sessionById;
  React.useEffect(() => {
    if (!catchingUp || !watchedRow) return;
    if (shouldWatchForAnswer(watchedRow, status)) return; // still going
    setCatchingUp(false);
    router.refresh();
  }, [catchingUp, watchedRow, status, router]);

  // --- project created by the agent (create_project tool) ---------------------
  // The session row gains a project when the tool finishes, but this hook read
  // `session.project` once on mount. A finished call seen NOW (not one already
  // in the history, which a reopened chat gets from the row itself) triggers a
  // refetch of the row; its project id then feeds useChatProjectFiles. A call
  // counts as handled only once its lookup has settled, a row that is still
  // without a project is retried once, and a call that finishes while a lookup
  // is in flight is looked up again right after it.
  const handledProjectCalls = React.useRef<Set<string> | null>(null);
  if (handledProjectCalls.current === null) handledProjectCalls.current = new Set(createProjectCallIds(initialMessages));
  const pendingProjectCalls = React.useRef<Set<string>>(new Set());
  const inFlightProjectCalls = React.useRef<string[]>([]);
  const projectRetryTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const [projectLookup, setProjectLookup] = React.useState<{ sessionId: string; attempt: number } | null>(null);

  const clearProjectLookup = () => {
    if (projectRetryTimer.current) clearTimeout(projectRetryTimer.current);
    projectRetryTimer.current = null;
    pendingProjectCalls.current = new Set();
    inFlightProjectCalls.current = [];
    setProjectLookup(null);
  };

  React.useEffect(() => {
    for (const id of createProjectCallIds(messages)) {
      if (!handledProjectCalls.current!.has(id)) pendingProjectCalls.current.add(id);
    }
    if (projectLookup || projectRetryTimer.current || pendingProjectCalls.current.size === 0) return;
    const sessionId = currentSessionRef.current?.id;
    if (!sessionId || sessionId === "new") return;
    inFlightProjectCalls.current = [...pendingProjectCalls.current];
    setProjectLookup({ sessionId, attempt: 0 });
  }, [messages, projectLookup]);

  React.useEffect(
    () => () => {
      if (projectRetryTimer.current) clearTimeout(projectRetryTimer.current);
    },
    [],
  );

  const projectLookupQuery = useQuery(GET_AGENT_SESSION_BY_ID, {
    variables: { id: projectLookup?.sessionId },
    skip: !projectLookup,
    fetchPolicy: "network-only",
  });
  const projectLookupRow = projectLookupQuery.data?.agent_sessionById;
  React.useEffect(() => {
    if (!projectLookup || projectLookupQuery.loading) return;
    const settle = () => {
      for (const id of inFlightProjectCalls.current) {
        handledProjectCalls.current!.add(id);
        pendingProjectCalls.current.delete(id);
      }
      inFlightProjectCalls.current = [];
      setProjectLookup(null);
    };
    const project = projectLookupRow?.project as string | null | undefined;
    if (project) {
      if (currentSessionRef.current?.id === projectLookup.sessionId) {
        const next = { ...currentSessionRef.current, project } as AgentSession;
        currentSessionRef.current = next;
        setCurrentSession(next);
      }
      settle();
      return;
    }
    if (projectLookupRow && projectLookup.attempt === 0) {
      // The row exists but has no project yet: look once more shortly.
      const { sessionId } = projectLookup;
      setProjectLookup(null);
      projectRetryTimer.current = setTimeout(() => {
        projectRetryTimer.current = null;
        if (currentSessionRef.current?.id !== sessionId) return;
        setProjectLookup({ sessionId, attempt: 1 });
      }, 1500);
      return;
    }
    settle(); // no row, an error, or the retry also found nothing: give up quietly
  }, [projectLookup, projectLookupRow, projectLookupQuery.loading, projectLookupQuery.error]);

  // --- token accounting (items 27/38) ------------------------------------------
  // Derived with useMemo (not state + effect): the effect variant queued a
  // second full re-render after every throttled stream tick.
  const tokenCounts = React.useMemo<TokenCounts>(() => {
    const sum = (key: keyof TokenCounts) =>
      messages?.reduce((acc, message) => {
        const meta = message.metadata as Partial<TokenCounts> | undefined;
        return acc + (meta?.[key] || 0);
      }, 0) ?? 0;
    return {
      totalTokens: sum("totalTokens"),
      reasoningTokens: sum("reasoningTokens"),
      inputTokens: sum("inputTokens"),
      outputTokens: sum("outputTokens"),
      cachedInputTokens: sum("cachedInputTokens"),
    };
  }, [messages]);

  // --- lazy session creation (item 34) -----------------------------------------
  // Latest-value mirror of the sessionPath prop, same reason as
  // modelOverrideRef/disabledToolsRef above: createSession is async, and must
  // read whatever destination is current when the mutation resolves, not
  // whatever was passed in on the render that kicked the create off.
  const sessionPathRef = React.useRef(sessionPath);
  React.useEffect(() => {
    sessionPathRef.current = sessionPath;
  }, [sessionPath]);
  // Same mirror for the project a lazy create lands in (see `project` on
  // UseChatSessionArgs). Only createSession reads it, and createSession only
  // runs while there is no session yet — so "ignored when initialSession is
  // set" needs no check of its own.
  const projectRef = React.useRef(project);
  React.useEffect(() => {
    projectRef.current = project;
  }, [project]);

  const createSession = async (
    title: string,
  ): Promise<AgentSession | null> => {
    const epoch = sessionEpochRef.current;
    // Torn down (nonce remount, cross-agent switch) or navigated to another
    // session on this preserved instance — the visible screen owns the flow.
    const flowIsCurrent = () =>
      aliveRef.current && epoch === sessionEpochRef.current;
    // While the mutation is in flight the URL still ends in /new, so the
    // shell's desync gate would misread a New Chat click as "already
    // pristine" — open the window so it bumps anyway.
    const endLazyCreate = beginLazyCreate();
    // Read once, before the await: the row stored below must name the project
    // the session was actually created in.
    const lazyProject = projectRef.current;
    try {
      const result = await createAgentSession({
        variables: {
          agent: agent.id,
          user: user.id,
          title,
          rights_mode: "private",
          RBAC: {
            users: [],
            roles: [],
          },
          // Only when set: an absent key, not `project: null`, is what every
          // other lazy create has always sent.
          ...(lazyProject ? { project: lazyProject } : {}),
        },
      });

      if (result.data?.agent_sessionsCreateOne?.item) {
        // Orphaned continuation: no state writes, no URL swap — the created
        // (empty) session still lands in the rail via the mutation's refetch.
        if (!flowIsCurrent()) return null;

        const newSession = result.data.agent_sessionsCreateOne
          .item as AgentSession;
        newSession.created_by = user.id;
        // The mutation selects only `id`; without this the project chip and
        // file list (useChatProjectFiles, keyed on session.project) would wait
        // for a refetch nothing triggers.
        if (lazyProject) newSession.project = lazyProject;
        // Sync the ref immediately — the transport may read it before React
        // re-renders (the legacy effect-only sync was a latent race).
        currentSessionRef.current = newSession;
        setCurrentSession(newSession);
        setWriteAccess(true);

        // Update URL quietly without triggering Next.js routing — NO remount
        // (a real router.replace would swap in loading.tsx and kill the
        // in-flight stream). CONSEQUENCE: the App Router tree keeps
        // `[session] = "new"`, so any later navigation to /chat/[agent]/new
        // diffs as a no-op — new-chat actions must pair their push with
        // ChatShell's startNewChat() (nonce-keyed SessionScreen remount).
        window.history.replaceState(
          null,
          "",
          sessionPathRef.current(newSession.id),
        );

        return newSession;
      }
      if (!flowIsCurrent()) return null;
      setError(t("errors.sessionCreateFailed"));
      return null;
    } catch (err) {
      if (process.env.NODE_ENV === "development") {
        console.error("Failed to create session:", err);
      }
      if (!flowIsCurrent()) return null;
      const errorMessage =
        err instanceof Error ? err.message : t("errors.sessionCreateFailed");
      setError(errorMessage);
      toast.error(t("errors.sessionCreateTitle"), { description: errorMessage });
      return null;
    } finally {
      endLazyCreate();
    }
  };

  const ensureSession = async (): Promise<AgentSession | null> => {
    const existing = currentSessionRef.current;
    if (existing && existing.id !== "new") return existing;
    return createSession("");
  };

  // --- sending -------------------------------------------------------------------
  const sendUserMessage = async (text: string): Promise<void> => {
    if (budgetExceeded) {
      toast.error(t("errors.budgetReachedTitle"), {
        description: t("errors.budgetReachedDescription"),
      });
      return;
    }

    if (contextState === "blocked") {
      toast.error(t("context.blockedToastTitle"), {
        description: t("context.blockedToastDescription"),
      });
      return;
    }

    let sessionToUse = currentSessionRef.current;
    if (!sessionToUse || sessionToUse.id === "new") {
      const epoch = sessionEpochRef.current;
      const createdSession = await createSession(text.substring(0, 50));
      if (!aliveRef.current || epoch !== sessionEpochRef.current) {
        // Torn down or navigated to another session while the create was in
        // flight (New Chat / session-row click mid-mutation) — drop the send
        // silently; the visible screen owns the flow now.
        return;
      }
      if (!createdSession) {
        toast.error(t("errors.title"), {
          description: t("errors.sessionCreateFailed"),
        });
        return;
      }
      sessionToUse = createdSession;
    }

    // approvedTools is read from localStorage at send time (stable key).
    const approvedTools = readApprovedToolsRaw(sessionToUse.id);

    suggestionAbortRef.current?.abort();
    setSuggestions([]);
    sendMessage(
      {
        text,
        files: files || [],
      },
      {
        body: {
          disabledTools: disabledTools,
          approvedTools: approvedTools,
        },
      },
    );
    setFiles(null);
    setFileItems(null);
  };

  // item 47: question_ask answers are dispatched as "[answer:…]" with no files.
  const sendQuestionAnswer = (answerText: string): void => {
    const approvedTools = readApprovedToolsRaw(currentSessionRef.current?.id);
    suggestionAbortRef.current?.abort();
    setSuggestions([]);
    sendMessage(
      { text: "[answer:" + answerText + "]", files: [] },
      { body: { disabledTools: disabledToolsRef.current, approvedTools } },
    );
  };

  // --- compaction (spec §4/§5) ------------------------------------------------
  const compactConversation = async (steer?: string): Promise<boolean> => {
    const session = currentSessionRef.current;
    if (!session || session.id === "new") return false;
    if (status === "streaming" || status === "submitted" || compacting) return false;
    setCompacting(true);
    try {
      const token = await getToken();
      if (!token) throw new Error("No valid session token available.");
      const compactPath = (agent.slug ?? "").replace(/\/run$/, "/compact");
      const res = await fetch(`${configContext?.backend}${compactPath}/${agent.id}`, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          User: user.id,
          Session: session.id,
          Authorization: `Bearer ${token}`,
          ...(modelOverrideRef.current && modelOverrideRef.current !== agent.model
            ? { "X-Exulu-Model-Override": modelOverrideRef.current }
            : {}),
        },
        body: JSON.stringify({ steer: steer?.trim() || undefined }),
      });
      const bodyText = await res.text();
      if (!res.ok) {
        if (bodyText.includes(COMPACTION_INSUFFICIENT)) {
          setError(t("context.insufficientError"));
        } else {
          let message = bodyText;
          try {
            message = JSON.parse(bodyText).message ?? bodyText;
          } catch {
            // plain-text error body
          }
          setError(message || t("errors.unexpected"));
        }
        return false;
      }
      const data = JSON.parse(bodyText) as { checkpoint: UIMessage };
      // Appending the checkpoint makes it the newest occupancy anchor — the
      // meter drops immediately; the divider renders from metadata.compaction.
      setMessages((prev) => [...prev, data.checkpoint]);
      setServerContextBlocked(false);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : t("errors.unexpected"));
      return false;
    } finally {
      setCompacting(false);
    }
  };

  // --- follow-up suggestions (item 63) — verbatim from the monolith ------------
  React.useEffect(() => {
    if (!agent.suggestions_enabled) return;
    if (status === "streaming" || status === "submitted") return;
    if (!messages || messages.length === 0) return;
    const lastAssistant = messages[messages.length - 1];
    if (!lastAssistant || lastAssistant.role !== "assistant") return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;

    suggestionAbortRef.current?.abort();
    const ctrl = new AbortController();
    suggestionAbortRef.current = ctrl;

    (async () => {
      try {
        // Follow-up suggestions are a REST call, so the demo's GraphQL
        // fixtures never covered it. Left alone it fires at the backend the
        // demo does not run and fails with ERR_CONNECTION_REFUSED, leaving the
        // suggestion row unresolved directly above the composer.
        if (isDemoMode()) return;

        const token = await getToken();
        if (!token) return;

        const res = await fetch(
          `${configContext?.backend}/agents/suggestions/${agent.id}`,
          {
            method: "POST",
            signal: ctrl.signal,
            headers: {
              "Content-Type": "application/json",
              User: user.id,
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({
              messages: [lastUser, lastAssistant],
            }),
          },
        );
        if (!res.ok) return;
        const data = await res.json();
        const arr = Array.isArray(data?.suggestions) ? data.suggestions : [];
        setSuggestions(arr.slice(0, 3).map(String));
      } catch {
        // Aborted or network error — silently drop. Suggestions are non-essential.
      }
    })();

    return () => ctrl.abort();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    status,
    messages.length,
    agent.suggestions_enabled,
    agent.id,
    configContext?.backend,
    user.id,
  ]);

  // --- tool pre-approvals (item 50) — mirror of the stable localStorage key ----
  const [preApprovedTools, setPreApprovedTools] = React.useState<string[]>([]);
  React.useEffect(() => {
    setPreApprovedTools(readPreApprovedList(currentSession?.id));
  }, [currentSession?.id]);

  const approveToolForChat = React.useCallback((toolId: string) => {
    const id = currentSessionRef.current?.id;
    if (!id) {
      toast.error(t("approval.onceOnly"));
      return;
    }
    try {
      const list = readPreApprovedList(id);
      if (!list.includes(toolId)) list.push(toolId);
      window.localStorage.setItem(
        `pre-approved-tool-calls-${id}`,
        JSON.stringify(list),
      );
      setPreApprovedTools(list);
    } catch {
      toast.error(t("approval.onceOnly"));
    }
  }, [t]);

  const revokePreApprovedTool = React.useCallback((toolId: string) => {
    const id = currentSessionRef.current?.id;
    if (!id) return;
    try {
      // The Sidekick's update tool stores two keys; revoking either drops both.
      const list = withoutRevokedKeys(readPreApprovedList(id), toolId);
      window.localStorage.setItem(
        `pre-approved-tool-calls-${id}`,
        JSON.stringify(list),
      );
      setPreApprovedTools(list);
    } catch {
      toast.error(t("approval.revokeFailed"));
    }
  }, [t]);

  // --- pinned knowledge scope mutations (items 66/67) ----------------------------
  const addSessionItems = async (gids: string[]): Promise<void> => {
    const session = await ensureSession();
    if (!session) {
      toast.error(t("errors.title"), {
        description: t("errors.sessionCreateFailed"),
      });
      return;
    }
    const existing = new Set(sessionItems || []);
    const fresh = gids.filter((gid) => !existing.has(gid));
    if (fresh.length === 0) return;
    const update = [...(sessionItems || []), ...fresh];
    updateAgentSessionItems({
      variables: { id: session.id, session_items: update },
    });
    setSessionItems(update);
  };

  const removeSessionItem = async (gid: string): Promise<void> => {
    const session = await ensureSession();
    if (!session) {
      toast.error(t("errors.title"), {
        description: t("errors.sessionCreateFailed"),
      });
      return;
    }
    const update = (sessionItems || []).filter((i) => i !== gid);
    updateAgentSessionItems({
      variables: { id: session.id, session_items: update },
    });
    setSessionItems(update);
  };

  const replaceSessionItems = async (gids: string[]): Promise<void> => {
    const session = await ensureSession();
    if (!session) {
      toast.error(t("errors.title"), {
        description: t("errors.sessionCreateFailed"),
      });
      return;
    }
    const update = [...new Set(gids)];
    updateAgentSessionItems({
      variables: { id: session.id, session_items: update },
    });
    setSessionItems(update);
  };

  // --- next-message attachments (items 74/75) -------------------------------------
  const addFileItem = React.useCallback((s3Key: string) => {
    setFileItems((prev) => [...(prev || []), s3Key]);
  }, []);
  const removeFileItem = React.useCallback((s3Key: string) => {
    setFileItems((prev) => {
      const next = (prev || []).filter((i) => i !== s3Key);
      return next.length > 0 ? next : null;
    });
  }, []);

  // s3 keys → presigned FileUIParts (data-URL fallback for s3-less items),
  // verbatim from the monolith's updateMessageFiles.
  React.useEffect(() => {
    if (!fileItems) {
      setFiles(null);
      return;
    }
    const items: Item[] = fileItems.map(
      (item) =>
        ({
          s3key: item,
          name: item,
          type: "file",
        }) as unknown as Item,
    );
    (async () => {
      const nextFiles = await Promise.all(
        items.map(async (item) => {
          if (!item.s3key) {
            // Take all item fields and turn into a data url
            let content = "";
            Object.entries(item).forEach(([key, value]) => {
              content += `${key}: ${value}\n`;
            });
            return {
              type: "file" as const,
              mediaType: item.type,
              filename: item.name,
              url: `data:text/plain;base64,${btoa(content)}`,
            };
          }
          return {
            type: "file" as const,
            mediaType: item.type,
            filename: item.name,
            url: await getPresignedUrl(item.s3key),
          };
        }),
      );
      setFiles(nextFiles);
    })();
  }, [fileItems]);

  // --- session files panel (items 64/79) -------------------------------------------
  const [filesPanelOpen, setFilesPanelOpenState] = React.useState(false);
  React.useEffect(() => {
    // See restoreFilesPanel's doc comment: a host too narrow for the panel
    // opts out of the global preference, not out of opening it at all.
    if (!restoreFilesPanel) return;
    try {
      const stored = window.localStorage.getItem("chat.sessionFilesPanel.open");
      if (stored === "true") setFilesPanelOpenState(true);
    } catch {
      // localStorage can throw in private browsing / SSR; default-closed is fine.
    }
  }, [restoreFilesPanel]);

  const setFilesPanelOpen = async (
    open: boolean,
    persist: boolean = true,
  ): Promise<void> => {
    if (open) {
      const session = await ensureSession();
      if (!session) {
        toast.error(t("errors.title"), {
          description: t("errors.sessionCreateFailed"),
        });
        return;
      }
    }
    setFilesPanelOpenState(open);
    // See the doc comment on the controller interface's `setFilesPanelOpen`:
    // a transient open must not become the user's new global default.
    if (!persist) return;
    try {
      window.localStorage.setItem("chat.sessionFilesPanel.open", String(open));
    } catch {
      // Persistence is best-effort.
    }
  };

  // --- session files count (header chip, chat.md row 64) ----------------------------
  const [sessionFilesCount, setSessionFilesCount] = React.useState<number | null>(
    null,
  );
  const refreshFilesCount = React.useCallback(async (sessionId: string) => {
    try {
      const res = await sessionFilesApi.list(sessionId);
      setSessionFilesCount(res.files?.length ?? 0);
    } catch {
      // Count is decorative — never block chat on it.
    }
  }, []);

  React.useEffect(() => {
    const id = currentSession?.id;
    if (!id || id === "new") {
      setSessionFilesCount(null);
      return;
    }
    refreshFilesCount(id);
  }, [currentSession?.id, refreshFilesCount]);

  // --- the session's project folder (project files, sidebar section) --------------
  const { projectFiles, refreshProjectFiles, syncProjectFiles } =
    useChatProjectFiles(currentSession?.project || null);

  // Refresh after each completed turn (streaming → ready): the agent may
  // have written files, and a promote may have run as a tool.
  const prevStatusRef = React.useRef<ChatStatus>(status as ChatStatus);
  React.useEffect(() => {
    const prev = prevStatusRef.current;
    prevStatusRef.current = status as ChatStatus;
    const id = currentSessionRef.current?.id;
    if (prev === "streaming" && status === "ready" && id && id !== "new") {
      refreshFilesCount(id);
      void refreshProjectFiles();
    }
  }, [status, refreshFilesCount, refreshProjectFiles]);

  // --- attach already-uploaded keys (artifact-panel open request, task 9) ----------
  const addSessionFiles = async (keys: string[]): Promise<void> => {
    // The adopt endpoint rejects a batch containing the same key twice
    // outright — all-or-nothing, deliberately, because the server must not
    // guess which duplicate the caller meant. Dedupe here rather than there,
    // mirroring addSessionItems' own existing-filter above.
    //
    // Checked, and deduped, BEFORE ensureSession: addSessionItems calls
    // ensureSession first and only then discovers there is nothing fresh to
    // pin, which — for THIS function — would eagerly create a chat session
    // for zero files. Unreachable through applyOpenRequest today (it never
    // calls this with an empty list), but the next direct caller would hit
    // it, so the check moved rather than copying a mirror that has its own
    // cost here.
    const unique = [...new Set(keys)];
    if (unique.length === 0) return;

    const session = await ensureSession();
    if (!session) {
      toast.error(t("errors.title"), {
        description: t("errors.sessionCreateFailed"),
      });
      return;
    }
    // The server 403s the WHOLE request over MAX_ADOPT_KEYS, with no
    // `detail` on the error body (so the generic `request()` throw only
    // carries the status text) — chunk rather than let an artifact's
    // attach list grow past the cap and have the caller see a bare
    // "Forbidden" for a batch that should have mostly worked. Sequential,
    // not Promise.all, for the same reason the backend route itself adopts
    // sequentially: each accepted key is read whole into memory to mirror
    // into the sandbox.
    for (let i = 0; i < unique.length; i += MAX_ADOPT_KEYS) {
      await sessionFilesApi.adopt(session.id, unique.slice(i, i + MAX_ADOPT_KEYS));
    }
    await refreshFilesCount(session.id);
  };

  // --- prefill seed channel (artifact-agent-panel plan, task 9) --------------------
  // See the doc comment on ChatSessionController's `pendingInput` for why
  // this exists at all; the state lives in use-input-seed.ts so the guest
  // controller runs the same channel.
  const { pendingInput, seedInput, consumePendingInput } = useInputSeed();

  // --- memory panel (memory redesign spec §4.3) -------------------------------------
  const [memoryPanelOpen, setMemoryPanelOpen] = React.useState(false);
  const memoryContextId = agent.memory ?? null;
  const myMemoriesQuery = useQuery(GET_MY_MEMORIES(memoryContextId ?? "x"), {
    variables: { filters: [{ created_by: { eq: user?.id } }], page: 1, limit: 1 },
    skip: !memoryContextId || !user?.id,
    fetchPolicy: "cache-and-network",
  });
  const myMemoriesCount: number | null =
    memoryContextId && user?.id
      ? (myMemoriesQuery.data?.[myMemoriesKey(memoryContextId)]?.pageInfo?.itemCount ?? null)
      : null;

  // Refetch the count after a remember/update/forget card resolves in this
  // session. Derived via useMemo into a primitive (the Set's SIZE, not the
  // Set itself, and not an inline call in the deps array) so the effect's
  // dependency is a stable number — a new Set instance every render would
  // otherwise re-fire the effect on every render (render-loop guard).
  const savedIdsCount = React.useMemo(
    () => savedIdsFromMessages(messages).size,
    [messages],
  );
  React.useEffect(() => {
    if (!memoryContextId || !user?.id) return;
    void myMemoriesQuery.refetch();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [savedIdsCount]);

  // --- claim check (spec §5): fired once per finished assistant message, never
  // during the stream. Keyed by message id so a re-render cannot re-fire it. --
  const [claimChecks, setClaimChecks] = React.useState<Record<string, ClaimCheckState>>({});
  const claimCheckFired = React.useRef<Set<string>>(new Set());
  // A dedicated prev-status ref (not prevStatusRef above — that effect reads
  // *and* writes it in the same tick, so sharing it would make whichever
  // effect runs second always see "no transition"). Seeded with the mount-time
  // status so a session opened already "ready" (a reload) never reads as a
  // stream that "just ended" — only a live streaming/submitted -> ready change
  // observed *during this component's lifetime* counts. Without this, every
  // reload of a session whose last answer still carries the trigger fragment
  // would re-post the check — exactly the ~8 provider calls a reload must not
  // repeat, and the reason rehydration exists at all.
  const claimCheckPrevStatusRef = React.useRef<ChatStatus>(status as ChatStatus);

  React.useEffect(() => {
    const prev = claimCheckPrevStatusRef.current;
    claimCheckPrevStatusRef.current = status as ChatStatus;
    // The check is a REST call, and `request` answers `null` for any path the
    // demo's fixture table does not cover — which would hand the panel a
    // result it then dereferences. The sibling follow-up-suggestions effect
    // short-circuits here for the same reason.
    if (isDemoMode()) return;
    if (prev !== "streaming" && prev !== "submitted") return; // no transition into "ready" this render
    if (status !== "ready") return;
    if (!messages || messages.length === 0) return;
    const lastAssistant = messages[messages.length - 1];
    if (!lastAssistant || lastAssistant.role !== "assistant") return;
    if (claimCheckFired.current.has(lastAssistant.id)) return;
    const lastUser = [...messages].reverse().find((m) => m.role === "user");
    if (!lastUser) return;
    const session = currentSessionRef.current;
    const body = claimCheckRequestFor({
      message: lastAssistant,
      question: answerTextOf(lastUser),
      session: session && session.id !== "new" ? session.id : undefined,
      agentId: agent.id,
      locale,
    });
    if (!body) return;
    claimCheckFired.current.add(lastAssistant.id);
    setClaimChecks((prevChecks) => ({ ...prevChecks, [lastAssistant.id]: { status: "running" } }));
    // Guard against a post-unmount write, but deliberately NOT via this
    // effect's own cleanup: `messages` churns on almost every render (the AI
    // SDK hands back a new array on nearly every tick) long after this fires,
    // so a `cancelled` flag tied to *this* effect's re-execution would flip
    // true on the very next incidental re-render — while the request is
    // still genuinely in flight — and leave `claimChecks` stuck at "running"
    // forever. `aliveRef` only turns false on a real unmount (its own effect
    // has `[]` deps), so it is the correct signal here; the rehydrate effect
    // below correctly uses its own cleanup instead, because its dependency
    // (`currentSession?.id`) only changes on an actual session switch.
    (async () => {
      try {
        const result = await postClaimCheck(body);
        if (!aliveRef.current) return;
        setClaimChecks((prevChecks) => ({ ...prevChecks, [lastAssistant.id]: { status: "done", result } }));
      } catch {
        if (!aliveRef.current) return;
        setClaimChecks((prevChecks) => ({ ...prevChecks, [lastAssistant.id]: { status: "failed" } }));
      }
    })();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [status, messages]);

  // Rehydrate stored checks when a session is opened — a reload must not
  // re-spend the provider calls a completed check already paid for. A check
  // with no stored row (never finished server-side) simply never gets an
  // entry here, which is the point: no entry means `ClaimCheck` renders
  // nothing for it, rather than a "running" state stuck forever.
  React.useEffect(() => {
    const id = currentSession?.id;
    if (!id || id === "new") return;
    // Same reason as the fire effect above: no REST fixture in demo mode.
    if (isDemoMode()) return;
    let cancelled = false;
    (async () => {
      // getSessionClaimChecks never throws (it swallows every failure into an
      // empty map), so there is no second error-handling layer to add here.
      const stored = await getSessionClaimChecks(id);
      if (cancelled) return;
      const ids = Object.keys(stored);
      if (ids.length === 0) return;
      for (const msgId of ids) claimCheckFired.current.add(msgId);
      setClaimChecks((prevChecks) => {
        const next = { ...prevChecks };
        for (const msgId of ids) {
          // Never clobber a check this session itself started and is still
          // running — only backfill messages with no local state yet.
          if (next[msgId]?.status === "running") continue;
          next[msgId] = { status: "done", result: stored[msgId]! };
        }
        return next;
      });
    })();
    return () => {
      cancelled = true;
    };
  }, [currentSession?.id]);

  return {
    agent,
    session: currentSession,
    writeAccess,
    creatorEmail,
    messages,
    status: status as ChatStatus,
    catchingUp,
    sendUserMessage,
    sendQuestionAnswer,
    stop: () => {
      stop();
    },
    regenerate: () => {
      regenerate();
    },
    setMessages,
    addToolApprovalResponse,
    ensureSession,
    error,
    errorRaw,
    clearError,
    tokenCounts,
    maxInputLength,
    modelOverride,
    setModelOverride,
    modelMissing,
    disabledTools,
    toggleTool,
    enableAll,
    disableAll,
    preApprovedTools,
    approveToolForChat,
    revokePreApprovedTool,
    sessionItems,
    addSessionItems,
    removeSessionItem,
    replaceSessionItems,
    fileItems,
    addFileItem,
    removeFileItem,
    suggestions,
    filesPanelOpen,
    setFilesPanelOpen,
    sessionFilesCount,
    projectFiles,
    syncProjectFiles,
    addSessionFiles,
    pendingInput,
    seedInput,
    consumePendingInput,
    memoryPanelOpen,
    setMemoryPanelOpen,
    myMemoriesCount,
    budgetExceeded,
    managedContextEnabled,
    contextWindow,
    contextOccupancy,
    contextState,
    compacting,
    compactConversation,
    claimChecks,
  };
}

// ---------------------------------------------------------------------------
// useChatSessions — the list (history rail + /chat/[agent]/search)
// ---------------------------------------------------------------------------

export interface UseChatSessionsArgs {
  agentId: string;
  /** Title-contains filter, applied when length ≥ 3 (legacy behavior). */
  search?: string;
  limit?: number;
}

export interface UseChatSessionsResult {
  /** The list query populates `.agent` as an object — cast at use site. */
  sessions: AgentSession[];
  itemCount: number;
  loading: boolean;
  /** Skeleton gate — true only until the first network response
   *  (returnPartialData semantics kept from the legacy sidebar). */
  initialLoading: boolean;
  refetch: () => void;
  /**
   * Creator id (as string) → display name, for the sessions of the list that
   * are not the viewer's own. One lookup for the whole list; empty when there
   * is nothing to resolve or the viewer may not read user records.
   */
  ownerNames: SessionOwnerNames;
}

export function useChatSessions({
  agentId,
  search,
  limit = 20,
}: UseChatSessionsArgs): UseChatSessionsResult {
  const [initialLoadDone, setInitialLoadDone] = React.useState(false);

  const sessionsQuery = useQuery(GET_AGENT_SESSIONS, {
    returnPartialData: true,
    fetchPolicy: "network-only",
    nextFetchPolicy: "network-only",
    variables: {
      page: 1,
      limit,
      filters: chatSessionFilters({ agentId, search }),
    },
    onCompleted: () => {
      setInitialLoadDone(true);
    },
  });

  const sessions: AgentSession[] =
    sessionsQuery?.data?.agent_sessionsPagination?.items ||
    sessionsQuery?.previousData?.agent_sessionsPagination?.items ||
    [];
  const itemCount: number =
    sessionsQuery?.data?.agent_sessionsPagination?.pageInfo?.itemCount ??
    sessionsQuery?.previousData?.agent_sessionsPagination?.pageInfo?.itemCount ??
    0;

  useHistoryRefresh(sessions, sessionsQuery);
  const ownerNames = useSessionOwners(sessions);

  return {
    sessions,
    itemCount,
    loading: sessionsQuery.loading,
    initialLoading: !initialLoadDone && sessionsQuery.loading,
    refetch: () => {
      sessionsQuery.refetch();
    },
    ownerNames,
  };
}

// ---------------------------------------------------------------------------
// useSessionMutations — named create (item 18) / rename (14) / delete (15/23)
// ---------------------------------------------------------------------------

export interface UseSessionMutationsResult {
  /** Item 18 — named session creation (type "FLOW", as dormant mode today). */
  createNamedSession: (title: string) => Promise<AgentSession | null>;
  renameSession: (id: string, title: string) => Promise<boolean>;
  deleteSession: (id: string) => Promise<boolean>;
  deleteSessions: (ids: string[]) => Promise<{ deleted: number; failed: number }>;
  creating: boolean;
  renaming: boolean;
  deleting: boolean;
}

export function useSessionMutations(agentId: string): UseSessionMutationsResult {
  const { user } = React.useContext(UserContext);

  const [createAgentSession, createResult] = useMutation(CREATE_AGENT_SESSION, {
    refetchQueries: [GET_AGENT_SESSIONS, "GetAgentSessions"],
  });
  const [updateSessionTitle, renameResult] = useMutation(
    UPDATE_AGENT_SESSION_TITLE,
    {
      refetchQueries: [GET_AGENT_SESSIONS, "GetAgentSessions", "MyPinnedChats"],
    },
  );
  const [removeSession, removeResult] = useMutation(REMOVE_AGENT_SESSION_BY_ID, {
    refetchQueries: [GET_AGENT_SESSIONS, "GetAgentSessions", "MyPinnedChats"],
  });

  const createNamedSession = async (
    title: string,
  ): Promise<AgentSession | null> => {
    if (!title.trim()) return null;
    try {
      // Variable set kept verbatim from the legacy dialog (incl. the dormant
      // `type: "FLOW"` / timestamps the operation does not declare).
      const result = await createAgentSession({
        variables: {
          user: user.id,
          agent: agentId,
          type: "FLOW",
          title: title.trim(),
          createdAt: new Date().toISOString(),
          updatedAt: new Date().toISOString(),
        },
      });
      if (result.errors || !result.data?.agent_sessionsCreateOne?.item?.id) {
        return null;
      }
      return result.data.agent_sessionsCreateOne.item as AgentSession;
    } catch {
      return null;
    }
  };

  const renameSession = async (id: string, title: string): Promise<boolean> => {
    if (!title.trim()) return false;
    try {
      const result = await updateSessionTitle({
        variables: { id, title: title.trim() },
      });
      return !result.errors;
    } catch {
      return false;
    }
  };

  const deleteSession = async (id: string): Promise<boolean> => {
    try {
      const result = await removeSession({ variables: { id } });
      return !result.errors;
    } catch {
      return false;
    }
  };

  const deleteSessions = async (
    ids: string[],
  ): Promise<{ deleted: number; failed: number }> => {
    const settled = await Promise.allSettled(
      ids.map((id) => removeSession({ variables: { id } })),
    );
    let deleted = 0;
    let failed = 0;
    for (const result of settled) {
      if (result.status === "fulfilled" && !result.value.errors) deleted += 1;
      else failed += 1;
    }
    return { deleted, failed };
  };

  return {
    createNamedSession,
    renameSession,
    deleteSession,
    deleteSessions,
    creating: createResult.loading,
    renaming: renameResult.loading,
    deleting: removeResult.loading,
  };
}

// ---------------------------------------------------------------------------
// useAvailableModels — LiteLLM catalog vs Models table (item 26)
// ---------------------------------------------------------------------------

export interface ChatModelOption {
  id: string;
  name: string;
  type: string | null;
  provider: string;
  active: boolean;
  brand?: string | null;
  region?: string | null;
}

/** LiteLLM catalog as the single source of model options; speech models filtered out. */
export function useAvailableModels(): {
  models: ChatModelOption[];
  loading: boolean;
} {
  const litellmCatalogQuery = useQuery(GET_LITELLM_CATALOG, {
    fetchPolicy: "cache-and-network",
  });

  const models: ChatModelOption[] = (
    litellmCatalogQuery.data?.litellmCatalog ?? []
  )
    .map((m: any) => ({
      id: m.model_name,
      name: m.model_name,
      type: m.type ?? null,
      provider: m.upstream_model ?? "",
      active: true,
      brand: m.brand ?? null,
      region: m.region ?? null,
    }))
    .filter(
      (m: ChatModelOption) =>
        m.type !== "speech_to_text" && m.type !== "text_to_speech",
    );

  return {
    models,
    loading: litellmCatalogQuery.loading,
  };
}
