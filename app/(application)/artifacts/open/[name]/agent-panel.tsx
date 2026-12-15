"use client";

/**
 * AgentPanel — the real chat surface, docked beside the artifact.
 *
 * This is a HOST, not a second chat: it supplies an alternate
 * `ChatShellContext` and mounts the shared `SessionScreen` (which instantiates
 * the one `useChatSession` controller) and the shared `HistoryRail` inside the
 * `SidePanel` primitive. `app/public/agents/[id]/components/public-chat-shell.tsx`
 * is the same move for the guest route; what that file did NOT do — and this
 * one must not either — is fork the controller the way its
 * `use-public-chat-session.ts` sibling did (plan non-goal: "no new chat
 * implementation").
 *
 * Three host-specific decisions:
 *
 * - **URLs stay on the artifact.** The rail's rows and New chat point at
 *   `/artifacts/open/<name>?session=<sid>` through `HistoryRailPaths`, and
 *   `sessionPath` (Task 6) sends the lazy session create's `replaceState` to
 *   the same place. Without the latter the first send would rewrite the
 *   artifact page's URL to `/chat/<agent>/<session>` under the user's feet.
 * - **The history rail starts collapsed.** The panel is ~400px; a docked 256px
 *   rail would leave no conversation column. `ChatHeader`'s History trigger
 *   (`toggleHistory`) brings it in, exactly as it does in the full page.
 * - **Collapse is not close.** Collapsing hides the docked panel (its subtree
 *   stays mounted, so the conversation and its stream survive) and leaves a
 *   thin edge in its place, giving the artifact its width back without ending
 *   the session. Closing unmounts the panel; see `open`.
 * - **Mid-turn, the close affordances collapse instead.** While the
 *   controller is `streaming` or `submitted`, the X and Escape route to the
 *   collapse at `≥ lg` (`handleCloseAffordance`). Unmounting would take
 *   `useTurnProgress` with it while the backend keeps the turn running, and
 *   the artifact would go on showing its load-time snapshot after the agent
 *   had finished writing — the spec's named anti-goal. Below `lg`, where
 *   there is no collapse to route to, the close is honoured with a toast
 *   rather than refused, so the panel can never trap the user.
 *
 * Below `lg` `SidePanel` is a Sheet, so the panel overlays the artifact
 * instead of squeezing it and this component occupies no width in the row —
 * which is exactly what `onWidthChange` then reports (0), because it measures
 * its own root rather than asking the panel how wide it thinks it is. The
 * collapse control and the edge are therefore NOT offered there: collapse
 * buys the artifact no width when the panel never took any, and a Sheet's
 * content is portalled out of this subtree, so hiding cannot reach it — the
 * control would have to close the sheet, which Radix unmounts, discarding the
 * conversation a control labelled "collapse" just promised to keep. Below
 * `lg` the X is the right and only affordance — which is also why a mid-turn
 * close is told rather than refused there.
 *
 * Must be mounted inside the app shell's `SidebarProvider`: it collapses the
 * nav for as long as it is open, and the hook that does that reads the sidebar
 * context unconditionally — so `AgentPanel` needs the provider even while
 * `open` is false.
 */

import { useControllableState } from "@radix-ui/react-use-controllable-state";
import type { UIMessage } from "ai";
import { PanelRightClose, PanelRightOpen } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

/* eslint-disable no-restricted-imports --
 * Cross-feature imports (artifacts → chat). The tier rule's own remedy
 * ("promote shared code to components/widgets or lib/") cannot apply here: the
 * thing being reused is the chat surface itself — the shell context, the
 * history rail and the session screen, which pull in the controller, Apollo and
 * the AI SDK transport — and promoting that subsystem is a refactor of its own.
 * The alternative is forking it, which this plan explicitly forbids. The guest
 * chat shell makes the same reach (app/public/agents/[id]/components/
 * public-chat-shell.tsx); it simply sits outside a feature folder, so no rule
 * fires on it. Narrowed to these four imports on purpose — the fourth
 * (`ChatSessionController`, task 9) is a TYPE ONLY, for the ref that receives
 * the live controller instance via SessionScreen's `onController` (see that
 * prop's doc comment): an artifact's `exulu:panel:open` request has to reach
 * the mounted controller, and this is the only place that controller is ever
 * exposed outside the chat feature. */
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
/* eslint-enable no-restricted-imports */
import {
  LG_QUERY,
  SidePanel,
  useMediaQuery,
} from "@/components/primitives/side-panel";
import { Button } from "@/components/ui/button";
import type { OpenPanelRequest } from "@/lib/artifacts/agent-panel-protocol";
import { cn } from "@/lib/utils";
import type { Agent } from "@/types/models/agent";
import type { AgentSession } from "@/types/models/agent-session";

import { applyOpenRequest } from "@/lib/artifacts/apply-open-request";
import { needsFreshSession } from "@/lib/artifacts/session-reuse";
import { useTransientNavCollapse } from "@/lib/artifacts/use-transient-nav-collapse";

/** Stable identity: SessionScreenInner is memoized on its props. */
const NO_MESSAGES: UIMessage[] = [];

/**
 * A session this panel started for an open request whose project did not
 * match the mounted one (task 6, see `needsFreshSession`). `nonce` is the
 * `newChatNonce` the fresh SessionScreen is keyed on; `project` is what its
 * lazy create lands in — `null` for none. `over` is the `initialSession` prop
 * it displaced: see `activeFresh` for why it is remembered.
 */
type FreshSession = {
  nonce: number;
  project: string | null;
  over: AgentSession | null;
};

export interface AgentPanelProps {
  agent: Agent;
  /** The session to open with, or null for a fresh chat. */
  initialSession: AgentSession | null;
  initialMessages: UIMessage[];
  /** The artifact's share name — the `[name]` of the page hosting this panel. */
  artifactName: string;
  artifactTitle?: string;
  /**
   * Mounted only while true. Closing unmounts the conversation (the turn
   * itself survives server-side — see the spec on `persistThroughDisconnect`,
   * which is exactly why an unmount mid-turn is a staleness trap); to keep it
   * mounted while giving the artifact its width back, the user collapses the
   * panel instead — and mid-turn at `≥ lg` this component collapses for them
   * rather than calling `onClose` (see `handleCloseAffordance`).
   */
  open: boolean;
  onClose: () => void;
  /** The viewer's handle can fold and restore the same live conversation. */
  collapsed?: boolean;
  /** A persistent viewer handle replaces the standalone collapsed strip. */
  expandTriggerRef?: React.RefObject<HTMLButtonElement | null>;
  onCollapsedChange?: (collapsed: boolean) => void;
  /**
   * Called on mount and on every resize with the width in px THIS PANEL
   * occupies: the dragged panel width when docked, the thin edge when
   * collapsed, and 0 below `lg` where the panel overlays the artifact instead
   * of squeezing it. A closed panel reports nothing (it is unmounted) — the
   * host knows it closed it.
   *
   * It is **not** the number the host puts on the artifact channel. The
   * artifact is told the width IT has (spec: "the parent posts the artifact's
   * new viewport width over the port so the artifact can reflow itself"),
   * which the host measures off the artifact's own box — a panel width cannot
   * answer "do I still have room for three columns?" without the total, and
   * the docked → Sheet breakpoint flip can change the artifact's width with
   * no call to this at all. A host wanting the artifact's width must measure
   * the artifact; `viewer-client.tsx` does.
   *
   * So what this is FOR is the call, not the number: a collapse is a change
   * this component makes, and reporting it lets the host re-measure in the
   * same commit instead of waiting for its own observer's next frame. The
   * width stays in the signature because it is a measured fact about this
   * component that its own tests assert per state (400 docked, 32 collapsed,
   * 0 in sheet mode) — that is the proof the geometry is read correctly, and
   * dropping the parameter would delete it.
   */
  onWidthChange: (width: number) => void;
  /**
   * Turn/tool progress for the artifact's channel. Declared here because the
   * chat controller exists ONLY inside this component — `SessionScreen`
   * instantiates it and the viewer page cannot reach it. But the derivation
   * itself (`useTurnProgress`) lives in the chat feature and runs inside
   * `SessionScreenInner`, over the one controller instance IT owns — this
   * component has no reach into that controller either (see
   * `controllerRef`'s doc comment: a ref, imperative, read-only-on-demand,
   * not a render-time value a derivation hook could run over). So this is a
   * plain pass-through, straight to `SessionScreen`'s own `onProgress` prop.
   */
  onProgress: (reason: "tool" | "turn") => void;
  /**
   * An artifact's `exulu:panel:open` request (task 4's `OpenPanelRequest`),
   * tagged with a nonce by the viewer every time it fires. Applied against
   * the mounted controller via `applyOpenRequest` — prefilling the composer
   * and/or attaching files, never sending.
   *
   * Nonce-tagged rather than passed as the bare request so a SECOND request
   * for the SAME slot, while this exact panel instance stays mounted (the
   * artifact's button can be clicked more than once without the panel
   * closing in between), is still detected as a fresh event — a value
   * comparison on the request object would see no change and silently drop
   * it. `null` while nothing is pending; a request already applied is not
   * re-applied on an unrelated re-render (tracked by nonce, not identity).
   */
  openRequest: { request: OpenPanelRequest; nonce: number } | null;
  /**
   * Fires the moment this component commits to dispatching `openRequest`
   * (not when the dispatched work finishes) — the viewer's cue to clear its
   * own `openRequest` state. This is the ONLY door covered by the owner-typed
   * guard above (clicking the plain header CTA, or closing the panel): the
   * in-panel history rail and "New chat" navigate WITHIN this route
   * (`?session=<id>`), which the page re-renders with a new `initialSession`
   * prop WITHOUT unmounting the viewer — only `AgentPanel` itself remounts,
   * because `panelSession.id` is in its key. A remount resets THIS
   * component's own `appliedNonceRef`, so without this callback the still
   * non-null `openRequest` the viewer is holding would be re-applied against
   * the brand new controller. The viewer owns clearing it because it is the
   * one piece of state that survives every door a remount can come through.
   */
  onRequestApplied: () => void;
}

/** Mount inside `SidebarProvider` — see the file header's last paragraph. */
export function AgentPanel({ open, ...rest }: AgentPanelProps) {
  // Unconditional (hook rules) and inert while closed: the app nav stands down
  // for as long as the panel is up, without writing the user's sidebar cookie.
  // This is also why the provider is required even when `open` is false.
  useTransientNavCollapse(open);
  if (!open) return null;
  return <MountedAgentPanel {...rest} />;
}

function MountedAgentPanel({
  agent,
  initialSession,
  initialMessages,
  artifactName,
  artifactTitle,
  onClose,
  collapsed: collapsedProp,
  expandTriggerRef,
  onCollapsedChange,
  onWidthChange,
  onProgress,
  openRequest,
  onRequestApplied,
}: Omit<AgentPanelProps, "open">) {
  const t = useTranslations("artifacts");
  const basePath = `/artifacts/open/${encodeURIComponent(artifactName)}`;

  // --- reaching the controller SessionScreen instantiates below ------------
  // The only handle this component ever gets on it: SessionScreenInner runs an
  // effect after every render that calls this with the controller it just
  // instantiated (session-screen.tsx, the `[controller, onController]` effect
  // — `controller` is a fresh object literal per render, so the effect does
  // fire every time), so the ref is always the current instance. A plain ref
  // rather than state on purpose — updating it must not itself cause a
  // re-render, and nothing here needs to react to the controller changing,
  // only to read it on demand.
  const controllerRef = React.useRef<ChatSessionController | null>(null);

  // --- which SessionScreen is mounted (task 6) ------------------------------
  // `newChatNonce` keys SessionScreen's inner part (session-screen.tsx), so
  // bumping it remounts the conversation with a new controller. Two doors
  // bump it: the user's New chat (`startNewChat` below) and an open request
  // whose project does not match the mounted session's (`fresh`, set by the
  // effect below). One counter for both, so there is one remount mechanism.
  const [newChatNonce, setNewChatNonce] = React.useState(0);
  // While set (and active, below), SessionScreen and HistoryRail are rendered
  // as if there were no `initialSession`: the conversation the page loaded
  // stays untouched, in the rail and server-side, and the new screen creates
  // its session lazily inside `fresh.project`.
  const [fresh, setFresh] = React.useState<FreshSession | null>(null);
  // Only while the page still hands down the session it displaced. A rail
  // row for THAT conversation navigates to `?session=<its id>`: the viewer's
  // key for this component does not change (same id), but the page renders a
  // new `initialSession` object, and that navigation must show the
  // conversation the user clicked rather than stay on the fresh screen. No
  // remount is needed for it — useChatSession's "reset on session
  // navigation" effect takes the new prop, as it does in full-page chat.
  // Warning: this keys on object identity. A `router.refresh()` reaching this
  // page would hand down a new object for the SAME session and end a live fresh
  // screen. Anyone adding a refresh here must switch this check to a navigation
  // signal (e.g. the session id in the URL) instead.
  const activeFresh = fresh && fresh.over === initialSession ? fresh : null;
  // An inactive fresh state is dead: dropped, so nothing stale is left for a
  // later render (or a later New chat) to read.
  React.useEffect(() => {
    if (fresh && !activeFresh) setFresh(null);
  }, [fresh, activeFresh]);

  // The `newChatNonce` of the SessionScreen whose controller is in the ref.
  // Re-created per nonce, so the remounted screen hands up its controller
  // tagged with ITS nonce: the open-request effect compares the two before
  // trusting the handle (see the stale-handle guard there).
  const controllerNonceRef = React.useRef<number | null>(null);
  const handleController = React.useCallback(
    (controller: ChatSessionController) => {
      controllerRef.current = controller;
      controllerNonceRef.current = newChatNonce;
    },
    [newChatNonce],
  );

  // Applies at most once per nonce. React fires a child's effects before its
  // parent's within the same commit, and SessionScreen (a descendant of this
  // component) is ALWAYS mounted whenever this component is — even while
  // `collapsedNow` hides it with `display:none` below, never unmounted — so
  // `controllerRef.current` is already set by the time this effect runs,
  // including on the very first commit where the panel opens with a request
  // already pending — and on the commit that remounts SessionScreen for a
  // fresh session (below): the new SessionScreenInner is a descendant too, so
  // its mount effect has put the NEW controller in the ref before this effect
  // re-runs on the `fresh`/`newChatNonce` change.
  const appliedNonceRef = React.useRef<number | null>(null);
  React.useEffect(() => {
    if (!openRequest) return;
    if (appliedNonceRef.current === openRequest.nonce) return;
    const controller = controllerRef.current;
    // Unreachable given the ordering above (SessionScreen is always mounted
    // whenever this component is, and a child's effects run before its
    // parent's). Guarded anyway so a missing handle cannot mark the nonce
    // applied for work that never ran — but NOT as a retry: this effect's
    // deps are the request, the callback and the translator, none of which
    // change on an unrelated render, so nothing would re-run it. If this ever
    // fires, the request is dropped and the fix is the ordering, not a retry.
    if (!controller) return;
    // Stale-handle guard (task 6): the handle must belong to the SessionScreen
    // mounted for this render's nonce. Equally unreachable under the ordering
    // above; if it ever were not, the request waiting on a fresh session
    // would otherwise be applied to the very conversation it was moved away
    // from. Dropped instead, the same trade as the guard above.
    if (controllerNonceRef.current !== newChatNonce) return;

    // --- the reuse rule (task 6) ---------------------------------------------
    // A request lands in the mounted session only when both name the same
    // project, none equalling none (session-reuse.ts says why both
    // directions matter). The frame strips a project its access probe did
    // not confirm, so `request.project` present means "confirmed", and no
    // session is ever created with a project that was not.
    //
    // The current project is the live session's while there is one; before
    // the lazy create there is no row yet, so it is what this screen WILL
    // create in — the fresh session's project, or none. `|| null` rather than
    // `?? null`, the same reading useChatProjectFiles takes of the row.
    const session = controller.session;
    const currentProject =
      session && session.id !== "new"
        ? session.project || null
        : (activeFresh?.project ?? null);
    const requestedProject = openRequest.request.project ?? null;
    if (needsFreshSession(currentProject, requestedProject)) {
      // Remount into a fresh session, and apply NOTHING here: the nonce is
      // not marked and the viewer is not told, so the request is still
      // pending when this effect re-runs on the remount commit — against
      // the new controller, whose current project then matches, exactly once.
      const nonce = newChatNonce + 1;
      setFresh({ nonce, project: requestedProject, over: initialSession });
      setNewChatNonce(nonce);
      // `?session=` would reopen the old conversation on a reload; everything
      // else (`?agent=`, the hash) stays. Written raw for the reason the
      // viewer writes its own URL state raw: a router navigation would re-run
      // the page and reload the artifact. The fresh session's lazy create
      // puts its own id back (sessionPath below).
      const url = new URL(window.location.href);
      if (url.searchParams.has("session")) {
        url.searchParams.delete("session");
        window.history.replaceState(
          null,
          "",
          `${url.pathname}${url.search}${url.hash}`,
        );
      }
      return;
    }

    // Marked the moment dispatch is committed to, before the async work
    // below even starts — this is also the signal `onRequestApplied` relays
    // to the viewer (see that prop's doc comment): once a request has been
    // handed to a controller, it must never be handed to another one,
    // including a DIFFERENT controller behind a later remount of this exact
    // component (the in-panel history rail, "New chat").
    appliedNonceRef.current = openRequest.nonce;
    onRequestApplied();
    // The panel's own files-panel open is transient (see
    // ChatSessionController.setFilesPanelOpen's `persist` param) — an
    // artifact's attach must not flip every future, unrelated chat's
    // default to "files panel open" via the persisted localStorage flag.
    void applyOpenRequest(openRequest.request, {
      seedInput: controller.seedInput,
      addSessionItems: controller.addSessionItems,
      addSessionFiles: controller.addSessionFiles,
      setFilesPanelOpen: (open: boolean) => controller.setFilesPanelOpen(open, false),
    }).catch((err) => {
      // Was `void`, so any items/files failure (an over-cap batch, a
      // rejected adopt, a network error) was an UNHANDLED rejection with
      // zero user feedback — exactly the silent failure the spec's "the
      // user must see what the agent is about to receive" rule exists to
      // prevent. The prompt itself can't be the cause (seedInput cannot
      // throw), so what's missing is always an attachment, never the text
      // already on screen.
      console.error("[agent-panel] openRequest application failed", err);
      toast.error(t("openRequestFailed"), {
        description: err instanceof Error ? err.message : undefined,
      });
    });
  }, [openRequest, onRequestApplied, t, activeFresh, initialSession, newChatNonce]);

  const [collapsed, setCollapsed] = useControllableState({
    prop: collapsedProp,
    defaultProp: false,
    onChange: onCollapsedChange,
  });
  // `undefined` until hydrated, so this is "we KNOW we are below lg" — the
  // same reading SidePanel itself takes of the same query (it exports both so
  // a host deciding how the panel behaves cannot drift from it).
  const sheetMode = useMediaQuery(LG_QUERY) === false;
  // Collapse is a ≥lg affordance only (see the file header). Deriving it
  // instead of guarding each use also settles the resize case: a panel
  // collapsed on a wide window that is then narrowed past lg comes back as the
  // Sheet rather than vanishing behind an edge that is no longer rendered.
  const collapsedNow = collapsed && !sheetMode;

  // What the X / Escape / a sheet dismissal actually do. Mid-turn they must
  // not silently end the artifact's refresh feed (see onOpenChange below).
  //
  // `≥ lg`: collapse. That is exactly the affordance collapse exists for —
  // the subtree stays mounted behind `display:none`, so the controller, the
  // stream and `useTurnProgress` all survive and the artifact keeps filling
  // in, while the artifact gets its width back.
  //
  // Below `lg`: collapse is deliberately NOT offered (the panel is a Sheet
  // that Radix portals out of this subtree, so hiding cannot reach it, and it
  // costs the artifact no width in the first place). Refusing the close there
  // would trap the user behind a panel they cannot dismiss for as long as the
  // turn runs, so the close is honoured — but never silently: the toast is
  // what keeps the user from believing the artifact is up to date.
  //
  // The status is read off the ref at event time rather than held in state:
  // `controllerRef` is resynced by an effect after every render of
  // SessionScreenInner, so it carries the status as of the last commit, and
  // subscribing to it would re-render this whole host on every chunk.
  const handleCloseAffordance = React.useCallback(() => {
    const status = controllerRef.current?.status;
    const midTurn = status === "streaming" || status === "submitted";
    if (!midTurn) {
      onClose();
      return;
    }
    if (!sheetMode) {
      setCollapsed(true);
      toast.info(t("panelCollapsedWhileWorking"));
      return;
    }
    toast.warning(t("panelClosedWhileWorking"));
    onClose();
  }, [onClose, setCollapsed, sheetMode, t]);

  // --- what this panel takes from the artifact ------------------------------
  // Measured off this component's own root instead of read out of SidePanel:
  // the root is a flex child of the viewer's row, so a docked panel measures
  // its dragged width, a collapsed one measures the edge, and a Sheet — which
  // Radix portals out of the flow — measures 0 with no special case.
  const rootRef = React.useRef<HTMLDivElement>(null);
  const onWidthChangeRef = React.useRef(onWidthChange);
  React.useEffect(() => {
    onWidthChangeRef.current = onWidthChange;
  }, [onWidthChange]);

  const reportedWidthRef = React.useRef<number | null>(null);
  const reportWidth = React.useCallback(() => {
    const element = rootRef.current;
    if (!element) return;
    const width = Math.round(element.getBoundingClientRect().width);
    // Resize observers fire per frame during a drag; the host posts every
    // report into the artifact's port, so only send real changes.
    if (width === reportedWidthRef.current) return;
    reportedWidthRef.current = width;
    onWidthChangeRef.current(width);
  }, []);

  // Keyed on the collapse so a state change THIS component made is reported in
  // the same commit, rather than waiting for the observer's next frame — the
  // artifact reflows off these numbers. The observer still covers the changes
  // this component does not make: a resize drag, a breakpoint flip.
  React.useEffect(() => {
    const element = rootRef.current;
    if (!element) return;
    reportWidth();
    // Guarded rather than assumed: a test environment without a ResizeObserver
    // still gets the mount report instead of a crash.
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(reportWidth);
    observer.observe(element);
    return () => observer.disconnect();
  }, [collapsedNow, reportWidth]);

  // --- focus must not fall on the floor -------------------------------------
  // Collapsing puts the focused collapse button inside a display:none subtree,
  // and expanding takes the edge button away — in both directions activeElement
  // would fall back to <body>, and SidePanel's own focus effect cannot help
  // because its `open` never changes. So hand focus to whichever control
  // replaced the one that just went away.
  const edgeButtonRef = React.useRef<HTMLButtonElement>(null);
  const collapseButtonRef = React.useRef<HTMLButtonElement>(null);
  const collapseSettledRef = React.useRef(false);
  React.useEffect(() => {
    // Not on mount: there SidePanel moves focus into the panel itself, and
    // stealing it to a control would undo that.
    if (!collapseSettledRef.current) {
      collapseSettledRef.current = true;
      return;
    }
    // The viewer's own toggle stays visible in both states. Leave focus
    // there so the same key can restore the conversation.
    if (document.activeElement !== document.body && !rootRef.current?.contains(document.activeElement)) return;
    if (collapsedNow) (expandTriggerRef ?? edgeButtonRef).current?.focus();
    else collapseButtonRef.current?.focus();
  }, [collapsedNow, expandTriggerRef]);

  // --- the alternate ChatShellContext --------------------------------------
  const [historySheetOpen, setHistorySheetOpen] = React.useState(false);
  // Starts collapsed: see the file header. Not persisted — the panel is a
  // transient surface beside an artifact, and borrowing the full page's
  // "chat.historyRail.collapsed" key would redecide that preference for it.
  const [railCollapsed, setRailCollapsed] = React.useState(true);

  // <lg opens the history Sheet, ≥lg toggles the docked rail — decided at
  // invocation time, mirroring ChatShell, so a resize between clicks always
  // targets the surface that is actually visible.
  const toggleHistory = React.useCallback(() => {
    const isDesktop =
      typeof window !== "undefined" && window.matchMedia(LG_QUERY).matches;
    if (isDesktop) {
      setRailCollapsed((prev) => !prev);
    } else {
      setHistorySheetOpen((prev) => !prev);
    }
  }, []);

  // The rail's New chat is a Link to `basePath`, so navigation is the caller's
  // job; the nonce is what makes the screen go pristine when that navigation
  // cannot (after a lazy create the URL was swapped with a raw replaceState the
  // router never saw, so pushing the bare URL diffs as "nothing changed").
  // SessionScreen keys itself on the nonce.
  //
  // Over a fresh session (task 6) a New chat must neither inherit its project
  // nor bring back the conversation it displaced. Clearing `fresh` would do
  // the latter: the remount would get the page's `initialSession` again, and
  // after the raw replaceState that dropped `?session=`, the New chat
  // navigation can diff as "nothing changed" — so the user's "new" chat
  // would BE the displaced one, and their next message would land in it.
  // So it stays fresh, over the same session, with no project. Without an
  // active fresh state this is the plain bump it always was.
  const startNewChat = React.useCallback(() => {
    setHistorySheetOpen(false);
    const nonce = newChatNonce + 1;
    setFresh(
      activeFresh ? { nonce, project: null, over: initialSession } : null,
    );
    setNewChatNonce(nonce);
  }, [activeFresh, initialSession, newChatNonce]);

  // Inert: ChatShell needs the lazy-create window to decide whether a New chat
  // click must bump the nonce, because its gate reads the router's `[session]`
  // segment. This host has no such segment and always bumps, so there is
  // nothing for the window to gate.
  const beginLazyCreate = React.useCallback(() => () => {}, []);

  const shell = React.useMemo<ChatShellContextValue>(
    () => ({
      agent,
      historySheetOpen,
      setHistorySheetOpen,
      railCollapsed,
      setRailCollapsed,
      toggleHistory,
      newChatNonce,
      startNewChat,
      // ChatHeader navigates on its own (its new-chat button, and the
      // after-delete return to a fresh chat); without this it would push
      // /chat/<agent>/new and take the user off the artifact page.
      newChatPath: basePath,
      hostShowsAgentName: true,
      beginLazyCreate,
    }),
    [
      agent,
      historySheetOpen,
      railCollapsed,
      toggleHistory,
      newChatNonce,
      startNewChat,
      basePath,
      beginLazyCreate,
    ],
  );

  const paths = React.useMemo<HistoryRailPaths>(
    () => ({
      session: (sessionId: string) =>
        `${basePath}?session=${encodeURIComponent(sessionId)}`,
      newChat: basePath,
      // No search page beside an artifact; the inline filter covers it.
      search: null,
    }),
    [basePath],
  );

  return (
    <ChatShellContext.Provider value={shell}>
      <div
        ref={rootRef}
        // State reflected the way components/ui/sidebar.tsx reflects its own,
        // so the collapse is inspectable from the DOM (host, tests, styling)
        // and not only from React state.
        data-state={collapsedNow ? "collapsed" : "expanded"}
        className="flex h-full min-h-0 shrink-0"
      >
        {collapsedNow && !expandTriggerRef ? (
          <div className="flex h-full w-8 shrink-0 items-center justify-center border-l bg-background">
            <Button
              ref={edgeButtonRef}
              type="button"
              variant="ghost"
              size="icon"
              className="size-8"
              aria-label={t("panelExpand")}
              title={t("panelExpand")}
              onClick={() => setCollapsed(false)}
            >
              <PanelRightOpen aria-hidden="true" className="size-4" />
            </Button>
          </div>
        ) : null}

        {/* `hidden` while collapsed rather than unmounted: display:none keeps
            the controller, the message list and an in-flight stream alive, so
            expanding returns to the same conversation. Below lg this never
            applies (`collapsedNow` is false there by construction), which is
            the point: a Sheet's content is portalled out of this subtree, so
            hiding could not reach it and the only way to "collapse" it would
            be to close it — and Radix unmounts closed sheet content, throwing
            away exactly what the control promises to keep. */}
        <div className={cn("flex h-full min-h-0", collapsedNow && "hidden")}>
          <SidePanel
            // Always open: a collapse is the `hidden` above, never a close, so
            // the Sheet below lg can never be the thing that swallows the
            // conversation.
            open
            onOpenChange={(next) => {
              // SidePanel's own close affordances (the header X, Escape, a
              // sheet dismissal) mean close — EXCEPT while a turn is in
              // flight, where closing is a silent-staleness trap: unmounting
              // this component takes `useTurnProgress` with it while the
              // backend's persistThroughDisconnect keeps the turn running, so
              // the agent finishes and writes and the artifact goes on showing
              // its load-time snapshot with nothing on screen to say so. That
              // is the spec's named anti-goal ("worse than the routine it
              // replaced, because the user has been given a reason to believe
              // it worked"), and Escape — one stray keypress — is one of the
              // doors into it.
              if (next) return;
              handleCloseAffordance();
            }}
            title={artifactTitle ? `${artifactTitle} · ${agent.name}` : agent.name}
            resizable
            storageKey="artifact-agent-panel"
            mobileSize="full"
            actions={
              // Not offered in Sheet mode — see the file header.
              sheetMode ? undefined : (
                <Button
                  ref={collapseButtonRef}
                  type="button"
                  variant="ghost"
                  size="icon"
                  className="size-8 shrink-0"
                  aria-label={t("panelCollapse")}
                  title={t("panelCollapse")}
                  onClick={() => setCollapsed(true)}
                >
                  <PanelRightClose aria-hidden="true" className="size-4" />
                </Button>
              )
            }
          >
            {/* overflow-clip: SidePanel's body is a scroll container, and anything
                in here that pokes past the panel (or a scrollIntoView from the
                conversation) would scroll the whole chat, header and composer
                included. Only MessageColumn scrolls; clip, unlike hidden, is
                not scrollable programmatically either. */}
            <div className="flex h-full min-h-0 w-full overflow-clip">
              <HistoryRail
                agent={agent}
                paths={paths}
                // URL-param driven here, not pathname: every session lives at
                // the same route. Nothing is active while a fresh session is
                // open: the loaded one is no longer on screen.
                activeSessionId={activeFresh ? undefined : initialSession?.id}
                // The slot picked the agent — switching it would open a
                // conversation the artifact never asked for.
                hideAgentSwitcher
              />
              <SessionScreen
                agent={agent}
                // A fresh session (task 6) starts with nothing; the loaded
                // conversation is left as it is, not cleared.
                initialSession={activeFresh ? null : initialSession}
                initialMessages={activeFresh ? NO_MESSAGES : initialMessages}
                // What the lazy create lands in. Only ever a project the
                // frame's access probe confirmed (see the reuse rule above).
                project={activeFresh ? activeFresh.project : undefined}
                // The same URL the rail links a session to, deliberately:
                // where a session LIVES is where a freshly created one must
                // land. Read at call time by the controller
                // (hooks.ts sessionPathRef), so identity per render is free.
                sessionPath={paths.session}
                // task 9: the only way this component ever gets a handle on
                // the controller it has no other reach into.
                onController={handleController}
                // task 10: SessionScreenInner derives the bump itself (it
                // owns the controller useTurnProgress needs); this is a
                // straight relay to the viewer's progressNonce counter.
                onProgress={onProgress}
                // This host IS the narrow column `compact` is about: the
                // conversation shares it with the rail and sits beside the
                // artifact, so a docked session-files panel (restored here
                // from a preference the user set in full-page chat, and
                // empty besides) left the composer 90px wide.
                compact
              />
            </div>
          </SidePanel>
        </div>
      </div>
    </ChatShellContext.Provider>
  );
}
