"use client";

import { useEffect, useLayoutEffect, useRef, type CSSProperties } from "react";

import {
  hostInfo,
  openPanelAck,
  panelViewport,
  parseOpenPanelRequest,
  turnProgress,
  type HostInfo,
  type OpenPanelAck,
  type OpenPanelRequest,
  type PanelSlot,
  type PanelViewport,
  type TurnProgress,
} from "@/lib/artifacts/agent-panel-protocol";

/**
 * The identity handshake's own version. The agent-panel channel that shares
 * the same port is versioned separately (`CHANNEL_V`), so a message belongs
 * to exactly one of the two protocols and neither can be read as the other.
 */
const V = 1;

type Grant = {
  type: "exulu:identity:grant";
  v: number;
  token: string;
  backendOrigin: string;
  user: { email: string | null; name: string | null };
};

type Denied = { type: "exulu:identity:denied"; v: number; reason: string };

const denied = (reason: string): Denied => ({
  type: "exulu:identity:denied",
  v: V,
  reason,
});

/**
 * Posts the one credential-bearing message, tolerating a closed channel.
 *
 * Deliberately separate from `announce` below rather than a wider union on
 * it: that function's parameter type excludes `Grant` and `Denied`, which is
 * a load-bearing type-level guarantee that the swallowing announcement path
 * can never be handed a token. This one accepts only those two, so the split
 * is enforced in both directions. The try/catch is here for the same reason
 * as the one below — a closed port must not surface an error — except that an
 * unhandled rejection is what it prevents, since both call sites are async.
 */
function postCredential(port: MessagePort, message: Grant | Denied) {
  try {
    port.postMessage(message);
  } catch (error) {
    console.warn("artifact identity: answer not delivered", error);
  }
}

/**
 * Posts one agent-panel message, tolerating a channel that is already gone.
 *
 * These messages are fire-and-forget announcements, and the port may have no
 * peer left — the frame navigated and dropped its end, or was never handed
 * one at all. A dead channel is not a condition the host can act on, so the
 * failure is swallowed rather than surfaced, and never retried: the artifact
 * re-reads host info and the viewport on its next connect anyway.
 */
function announce(
  port: MessagePort | null,
  message: HostInfo | PanelViewport | TurnProgress | OpenPanelAck,
) {
  if (!port) return;
  try {
    port.postMessage(message);
  } catch (error) {
    // Expected for a closed or neutered port, and nothing the host can act
    // on. But this catch is wide — a non-cloneable value in a slot would
    // land here too and leave the artifact silently believing it has no
    // panel — so leave a trace to find it by. `console.debug` is not an
    // option: no-console allows only warn/error.
    console.warn("artifact channel: announcement not delivered", error);
  }
}

/**
 * How long the frame waits on the host's project-access probe before it
 * answers `denied`. Below the artifact's own 10 second ack wait, so a slow
 * probe still ends in an ack rather than in the artifact giving up.
 */
export const PROJECT_PROBE_TIMEOUT_MS = 8000;

/**
 * The sandbox of a list preview (a thumbnail on the Artifacts page): scripts
 * and nothing else. Compared with the viewer's sandbox below it drops
 * popups (so a preview can open no window — and has no popup to hand its
 * port to), forms, downloads and modals (no alert/print from a thumbnail).
 * `allow-same-origin` and `allow-top-navigation` are absent from both.
 */
export const PREVIEW_SANDBOX = "allow-scripts";

/** Where the initial identity handshake of a frame stands; reported to a preview host only. */
export type IdentityPhase = "requested" | "granted" | "denied";

/**
 * Asks the host whether the viewer may open `projectId`, settling to `true`
 * only on a confirmed yes.
 *
 * Every other outcome — no probe on this host, a probe that throws
 * synchronously, one that rejects, one that resolves anything but `true`, one
 * that outlives `PROJECT_PROBE_TIMEOUT_MS` — collapses to `false`, and never
 * rejects: the caller turns `false` into the single `denied` answer, so the
 * artifact (untrusted code) cannot tell a missing project from a forbidden
 * one, or either from a slow backend, by what it receives.
 */
function probeProjectAccess(
  probe: ((projectId: string) => Promise<boolean>) | undefined,
  projectId: string,
): Promise<boolean> {
  if (!probe) return Promise.resolve(false);
  return new Promise<boolean>((resolve) => {
    const timer = setTimeout(() => resolve(false), PROJECT_PROBE_TIMEOUT_MS);
    const settle = (allowed: boolean) => {
      clearTimeout(timer);
      resolve(allowed);
    };
    let answer: Promise<boolean>;
    try {
      // Promise.resolve: a host returning a bare value must not throw on `.then`.
      answer = Promise.resolve(probe(projectId));
    } catch {
      settle(false);
      return;
    }
    answer.then(
      (allowed) => settle(allowed === true),
      () => settle(false),
    );
  });
}

/**
 * Renders a shared artifact, and — only when a platform administrator has
 * granted the capability — answers the artifact's identity handshake.
 *
 * The artifact runs in an opaque origin (no allow-same-origin), so it has no
 * cookie, no localStorage and no parent access. This component is the only
 * path by which it can learn who is viewing and where to send requests.
 *
 * The handshake is port-first and never posts a credential at a window.
 * `frame.contentWindow` is a WindowProxy whose identity survives a
 * navigation of the frame — a sandboxed frame with allow-scripts (but no
 * allow-top-navigation, which governs only the top-level context) can
 * navigate itself. If the token were posted straight at `contentWindow`
 * after an await, an artifact could request identity, navigate itself to an
 * attacker-controlled document, and have the credential delivered into
 * whatever now occupies the frame. So the channel handoff — carrying no
 * credential — happens synchronously, in the same task as the sender check,
 * before any await can let a navigation intervene. Only the MessagePort
 * transferred over that handoff ever carries the token, and a MessagePort is
 * bound to (and destroyed with) the document that received it.
 *
 * That same port then carries the agent-panel channel (see
 * lib/artifacts/agent-panel-protocol.ts), on its own version: the host
 * announces whether it has a panel, which slots are assigned, how wide the
 * artifact's viewport is and when an agent turn made progress, and the
 * artifact asks for a panel to be opened. Those messages carry no credential
 * either, and the port stays the only channel — nothing new is aimed at the
 * window.
 */
export function ArtifactFrame({
  html,
  title,
  artifactName,
  grantIdentity,
  panel,
  preview,
  className = "h-screen w-screen border-0",
}: {
  html: string;
  title: string;
  artifactName: string;
  grantIdentity: boolean;
  /**
   * Present only on a host that actually has an agent panel: the in-shell
   * viewer (/artifacts/open/[name]) passes it, the published share route has
   * its own root layout with none of the app providers and passes nothing. An
   * absent prop is announced as `panel: false` with no slots, which is how an
   * artifact knows to hide a trigger that could never work there.
   *
   * `slots` carries only {key,label} — agent ids never cross this channel —
   * and doubles as the allowlist every open request is checked against.
   */
  panel?: {
    slots: PanelSlot[];
    onOpenRequest: (req: OpenPanelRequest) => void;
    /** A chat host can only accept actions for its existing project. */
    canOpen?: (req: OpenPanelRequest) => boolean;
    viewport?: { width: number; open: boolean };
    progressNonce?: number;
    progressReason?: "tool" | "turn";
    /**
     * Whether the viewer may open this project. Consulted only for an open
     * request that names one; absent means no project is ever attached.
     */
    probeProject?: (projectId: string) => Promise<boolean>;
  };
  /**
   * Set only by a list preview (artifact-preview.tsx), never by a viewer. The
   * frame is then a non-interactive thumbnail: `PREVIEW_SANDBOX` instead of
   * the viewer's sandbox, out of the tab order and the accessibility tree,
   * no scrollbars. The identity handshake is the very same code path as the
   * viewer's — a login-required app renders its real first screen instead of
   * its "signing in" placeholder — and `panel` stays absent, so the artifact
   * is told `panel: false` with no slots and every open request is refused
   * with "no-panel".
   *
   * `onIdentity` reports the initial handshake (asked for / granted /
   * refused) so the preview can fall back to an icon; it carries no token.
   */
  preview?: {
    style?: CSSProperties;
    onIdentity?: (phase: IdentityPhase) => void;
  };
  /**
   * The share route renders the frame full-screen (the default); the
   * in-shell viewer under /artifacts/open passes "h-full w-full border-0"
   * to fill the content region instead.
   */
  className?: string;
}) {
  const ref = useRef<HTMLIFrameElement>(null);
  // At most one request per frame load is answered — a buggy artifact
  // re-posting on every render must not drive unbounded identity-route calls
  // (two backend fetches plus a getServerSession each) or unbounded retained
  // ports. Reset by the iframe's own `load` event, which fires again on any
  // navigation (including a re-navigation to the same srcDoc).
  const handledRef = useRef(false);
  // The viewer rebuilds the `panel` object on every render, so the port
  // handlers read it off a ref instead of closing over it: the identity
  // effect must not re-subscribe — and so re-arm the handshake — merely
  // because the parent rendered.
  //
  // Synced in a layout effect, not a passive one: a port message delivered
  // between a commit that shrank `panel.slots` and a passive flush would be
  // validated against the previous, wider list.
  const panelRef = useRef(panel);
  useLayoutEffect(() => {
    panelRef.current = panel;
  }, [panel]);
  // The artifact's end of the channel, established by the handshake below.
  // Until it exists there is nobody to announce anything to.
  const portRef = useRef<MessagePort | null>(null);
  // A port belongs to the document that was handed it, and the frame's own
  // `load` event is not that port's death notice: an artifact's script runs
  // during parsing, so the FIRST load always arrives *after* the handoff it
  // belongs to (verified — see the test), and retiring the port there would
  // kill the live document's channel. The load after that one is a
  // self-navigation, and it does retire the port: port2 can outlive the
  // document that received it (allow-popups is on, and a transferred port
  // lives with whatever document holds it), while announcements carry slot
  // keys, viewport and progress — host state a finished document must stop
  // receiving.
  //
  // KNOWN GAP, deliberate: a document that handshakes *after* its own load
  // (a click-triggered connect, window.onload, a dynamic import, or a legal
  // second handshake) has no load of its own still to come, so its port
  // survives one navigation too long — until the next document handshakes,
  // which a hostile one will not do. Retiring on the first post-handoff load
  // instead would close that, but it kills a live document's channel in the
  // mirror ordering: an artifact that reloads itself handshakes during the
  // new document's parse, and that document's own load would retire it,
  // silently, for the rest of the session. Both orderings are pinned by
  // tests. The two are indistinguishable from here — the host cannot observe
  // whether a port's holder has already fired its load, and `event.source`
  // is the same WindowProxy across a navigation by design — so closing the
  // gap needs the holder to say so: a liveness declaration or a post-load
  // re-handshake in the artifact-side client (see the channel protocol).
  const portSawLoadRef = useRef(false);
  // Arrival number of the latest panel-open request that passed the panel and
  // slot checks. A request whose project probe is still in flight when a later
  // valid one arrives has been overtaken: it is still acked, but it must not
  // reach `onOpenRequest` and reopen the panel over what the later request
  // asked for. A rejected request does not count — it opens nothing, so it
  // must not cost an earlier valid request its hand-over (which would tell the
  // artifact "accepted, attached" for a panel that never opens).
  const openSeqRef = useRef(0);
  // Read off a ref for the same reason `panel` is: a preview host that
  // rebuilds its callback must not re-arm the handshake.
  const onIdentityRef = useRef(preview?.onIdentity);
  useLayoutEffect(() => {
    onIdentityRef.current = preview?.onIdentity;
  }, [preview?.onIdentity]);

  useEffect(() => {
    if (!grantIdentity) return;
    let cancelled = false;
    const ports: MessagePort[] = [];

    const fetchGrant = async (): Promise<Grant | null> => {
      try {
        const res = await fetch(
          `/artifacts/${encodeURIComponent(artifactName)}/identity`,
          { cache: "no-store" },
        );
        if (!res.ok) return null;
        const body = await res.json();
        // Fail closed against a route regression: a 200 with a malformed or
        // empty body must not be read by the artifact as a usable grant.
        // `user` must be an object — the Grant type declares it as one, and
        // a malformed route response must not silently pass `undefined`
        // through to the artifact.
        if (
          typeof body?.token !== "string" ||
          typeof body?.backendOrigin !== "string" ||
          typeof body?.user !== "object" ||
          body?.user === null
        ) {
          return null;
        }
        return {
          type: "exulu:identity:grant",
          v: V,
          token: body.token,
          backendOrigin: body.backendOrigin,
          user: body.user,
        };
      } catch {
        return null;
      }
    };

    /**
     * Answers one `exulu:panel:open` request from the artifact.
     *
     * The slot allowlist is the trust boundary and it is checked here, in the
     * frame, rather than left to the host: any code inside the artifact
     * bundle can post on this port — a compromised dependency included — so a
     * slot nobody assigned must never reach `onOpenRequest`.
     *
     * Every request is acked, accepted or not. Unlike the identity request,
     * an open request has no retry, and the artifact's button re-enables on
     * the ack, so a silently dropped request would hang its UI for good.
     */
    const answerOpenRequest = (port: MessagePort, req: OpenPanelRequest) => {
      const host = panelRef.current;
      // Panel and slot are checked before any probe: a request that could
      // never open anything must not make the host look a project up.
      if (!host) {
        announce(port, openPanelAck(req.slot, false, "no-panel"));
        return;
      }
      if (!host.slots.some((slot) => slot.key === req.slot)) {
        announce(port, openPanelAck(req.slot, false, "unknown-slot"));
        return;
      }
      if (host.canOpen && !host.canOpen(req)) {
        announce(port, openPanelAck(req.slot, false, "incompatible-session"));
        return;
      }
      // Counted only once the request could open something (see openSeqRef).
      const seq = ++openSeqRef.current;
      const projectId = req.project;
      if (projectId === undefined) {
        // No project: today's path, synchronous, and the ack has no project
        // field at all.
        // Ack before handing over: the artifact's UI waits on it, and it must
        // not be lost to a throw from the host's own handler.
        announce(port, openPanelAck(req.slot, true));
        host.onOpenRequest(req);
        return;
      }
      void (async () => {
        const allowed = await probeProjectAccess(host.probeProject, projectId);
        // Re-checked after the await exactly as the refresh branch does:
        // `cancelled` covers unmount, and a navigation sets nothing — a
        // document can post a request and navigate in the next statement,
        // leaving its port2 in a popup. A retired port gets silence, not an
        // ack: no project status, and no session attached on its behalf.
        if (cancelled) return;
        if (portRef.current !== port) return;
        // The panel or the slot may have gone while the probe ran; the slot
        // allowlist is the trust boundary, so it is checked again against
        // the latest host rather than the one captured before the await.
        const latest = panelRef.current;
        if (!latest) {
          announce(port, openPanelAck(req.slot, false, "no-panel"));
          return;
        }
        if (!latest.slots.some((slot) => slot.key === req.slot)) {
          announce(port, openPanelAck(req.slot, false, "unknown-slot"));
          return;
        }
        if (latest.canOpen && !latest.canOpen(req)) {
          announce(port, openPanelAck(req.slot, false, "incompatible-session"));
          return;
        }
        // `denied` is still an accepted open: the panel opens, only without
        // the project. One ack shape for every way access was not confirmed.
        announce(port, openPanelAck(req.slot, true, undefined, allowed ? "attached" : "denied"));
        // Overtaken by a later request: acked above, but not handed over.
        if (seq !== openSeqRef.current) return;
        if (allowed) {
          latest.onOpenRequest(req);
          return;
        }
        // Rebuilt from the validated fields rather than spread-and-delete, so
        // the host can only ever see `project` on a confirmed request — a
        // field added to the request later cannot carry it through either.
        const withoutProject: OpenPanelRequest = { type: req.type, v: req.v, slot: req.slot };
        if (req.prompt !== undefined) withoutProject.prompt = req.prompt;
        if (req.items !== undefined) withoutProject.items = req.items;
        if (req.files !== undefined) withoutProject.files = req.files;
        latest.onOpenRequest(withoutProject);
      })();
    };

    const onMessage = (event: MessageEvent) => {
      const frame = ref.current;
      // Verification is by window identity, not origin: a sandboxed frame's
      // origin is the string "null" and proves nothing, whereas a window
      // reference is the frame itself.
      if (!frame || event.source !== frame.contentWindow) return;
      if (event.data?.v !== V) return;
      if (event.data?.type !== "exulu:identity:request") return;
      // Answer at most one request per frame load.
      if (handledRef.current) return;
      handledRef.current = true;
      const target = frame.contentWindow;
      if (!target) return;
      onIdentityRef.current?.("requested");

      // Synchronous from here through the handoff and the host
      // announcements below — same task as the verification above, so no
      // navigation of the frame can intervene between checking the sender
      // and hitting the wire. The handoff is the only message ever aimed at
      // the window, and it carries no credential.
      const channel = new MessageChannel();
      ports.push(channel.port1);
      channel.port1.onmessage = async (portEvent: MessageEvent) => {
        // Nothing is served to a port that is no longer the live document's.
        // A navigation retires the port (see portSawLoadRef) while its port2
        // can live on in, say, a popup the artifact transferred it to before
        // navigating — a document the host never vetted. Such a port must not
        // be able to mint a fresh token through the refresh branch, which is
        // why this sits above the dispatch: `fetchGrant()` is never reached,
        // so no token is minted at all rather than minted and then dropped.
        // It must not be able to drive a panel open either. One gate for the
        // whole handler, so a later branch cannot forget it; the answer to a
        // retired port is silence, not a denial, because the document that
        // could act on one is gone. Unmount is covered separately — cleanup
        // closes the ports — so this covers navigation without unmount.
        if (portRef.current !== channel.port1) return;
        // Two protocols share this port, so dispatch by shape — and try the
        // panel channel first, since the identity branch below rejects
        // anything not stamped v: 1 and a panel message could never survive
        // it. A message that is neither falls through and is ignored.
        const open = parseOpenPanelRequest(portEvent.data);
        if (open) {
          answerOpenRequest(channel.port1, open);
          return;
        }
        if (portEvent.data?.v !== V) return;
        if (portEvent.data?.type !== "exulu:identity:refresh") return;
        const fresh = await fetchGrant();
        // Cleanup both sets `cancelled` and closes this port, so a denial
        // posted here could never be delivered anyway — the page is gone by
        // the time cleanup has run, so there is no consumer to inform.
        if (cancelled) return;
        // Re-checked after the await, not only on receipt at the top of this
        // handler: `cancelled` covers unmount, and a navigation sets nothing.
        // A document can post a refresh (passing that gate), navigate itself
        // in the very next statement, and this post would then put a *fresh*
        // token on the port a popup it handed port2 to still holds — timing
        // the attacker controls exactly, not a narrow race.
        if (portRef.current !== channel.port1) return;
        postCredential(channel.port1, fresh ?? denied("unavailable"));
      };
      target.postMessage({ type: "exulu:identity:channel", v: V }, "*", [
        channel.port2,
      ]);
      portRef.current = channel.port1;
      portSawLoadRef.current = false;

      // The agent-panel channel's opening statement, queued on the port with
      // the handoff rather than sent from an effect: the artifact resolves
      // its connect on the grant and reads the host it is running in off
      // these, so they have to be on the wire before the grant it waits for.
      // The viewport is seeded here for the same reason the host info is —
      // the change-keyed effect below only carries later changes, so a frame
      // that loads while the panel is already open would otherwise never
      // learn its width.
      const host = panelRef.current;
      // Project every slot down to {key,label} here rather than forwarding
      // the caller's array: `hostInfo` copies by reference, and TypeScript's
      // excess-property check does not fire for an array built from a wider
      // type — so without this, a caller passing its own joined slot shape
      // would push a whole Agent object into a third-party iframe. The
      // invariant has to hold regardless of the call site.
      announce(
        channel.port1,
        hostInfo(
          Boolean(host),
          (host?.slots ?? []).map((slot) => ({ key: slot.key, label: slot.label })),
        ),
      );
      if (host?.viewport) {
        announce(
          channel.port1,
          panelViewport(host.viewport.width, host.viewport.open),
        );
      }

      void (async () => {
        const grant = await fetchGrant();
        if (cancelled) return;
        // The third and last site that posts to this port, gated like the
        // handler above — and the one that reaches the original threat this
        // whole design exists for. An artifact can request identity and
        // navigate itself to an attacker-controlled document mid-handshake;
        // the port-first handoff defeats that because a port dies with the
        // document that received it, but an artifact that passed `port2` to a
        // popup first keeps it alive, and this in-flight grant would post the
        // token straight into it. A gate covering only some posting sites is
        // worse than none, because it reads as complete.
        if (portRef.current !== channel.port1) return;
        postCredential(channel.port1, grant ?? denied("unavailable"));
        onIdentityRef.current?.(grant ? "granted" : "denied");
      })();
    };

    window.addEventListener("message", onMessage);
    return () => {
      cancelled = true;
      window.removeEventListener("message", onMessage);
      portRef.current = null;
      for (const port of ports) port.close();
    };
  }, [grantIdentity, artifactName]);

  // Both panel effects are keyed on the values that changed, never on the
  // `panel` object — the viewer builds a fresh one every render, and a bare
  // re-render must put nothing on the port. One message per actual change.
  const viewportWidth = panel?.viewport?.width;
  const viewportOpen = panel?.viewport?.open;
  useEffect(() => {
    if (viewportWidth === undefined || viewportOpen === undefined) return;
    // No port yet means the artifact has not connected; the handoff above
    // announces the viewport it finds at that point, so nothing is missed.
    announce(portRef.current, panelViewport(viewportWidth, viewportOpen));
  }, [viewportWidth, viewportOpen]);

  const progressNonce = panel?.progressNonce;
  useEffect(() => {
    if (progressNonce === undefined) return;
    // Progress is an event, not state: it is announced on a bump and never
    // replayed to a newly connected artifact. The reason rides along with the
    // nonce rather than being keyed on — a reason that changes without a bump
    // describes no new event — so it is read off the ref.
    announce(
      portRef.current,
      turnProgress(panelRef.current?.progressReason ?? "turn"),
    );
  }, [progressNonce]);

  // `allow-popups-to-escape-sandbox`: a popup opened from a sandboxed frame
  // otherwise inherits the sandbox — opaque origin, no cookies — so an
  // artifact linking into the IMP itself (e.g. /chat/<agent>/new?q=…) lands on
  // a page that cannot read its own session. The popup is a separate top-level
  // browsing context; it gains nothing over the embedding page, and
  // `allow-same-origin` stays deliberately absent (see the test).
  //
  // `allow-downloads` and `allow-modals`: an artifact's own "download as
  // JSON/CSV/Markdown" (a blob: link with `download`) and "save as PDF"
  // (`window.print()`) are otherwise dropped by the browser without an error —
  // the button is there and nothing happens. Neither flag gives the frame an
  // origin, cookies or access to the embedding page.
  const ARTIFACT_SANDBOX =
    "allow-scripts allow-popups allow-popups-to-escape-sandbox allow-forms allow-downloads allow-modals";

  return (
    <iframe
      ref={ref}
      srcDoc={html}
      sandbox={preview ? PREVIEW_SANDBOX : ARTIFACT_SANDBOX}
      className={className}
      title={title}
      {...(preview
        ? { tabIndex: -1, "aria-hidden": true, scrolling: "no", style: preview.style }
        : {})}
      onLoad={() => {
        handledRef.current = false;
        // The second load since the handoff is a navigation: retire the port
        // (see portSawLoadRef). The first is this document's own.
        if (portSawLoadRef.current) {
          portRef.current = null;
        } else {
          portSawLoadRef.current = true;
        }
      }}
    />
  );
}
