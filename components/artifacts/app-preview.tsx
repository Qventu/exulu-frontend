"use client";

import { useTranslations } from "next-intl";
import * as React from "react";

import { ArtifactFrame, type IdentityPhase } from "@/app/artifacts/[artifact_name]/artifact-frame";
import { Skeleton } from "@/components/ui/skeleton";
import type { ShareAuthMode } from "@/lib/api/shared-artifacts";
import { withFragmentNavFix } from "@/lib/artifacts/fragment-nav";
import { cn } from "@/lib/utils";

/** The frame renders a desktop-sized page and is scaled to the box. */
const FRAME_WIDTH = 1024;
const FRAME_HEIGHT = 640;
/** The content route, flagged as a preview so it is not counted as an open. */
export const previewContentUrl = (shareUrl: string) => `${shareUrl}/content?preview=1`;
/** A content fetch that has not answered by then is a failed preview. */
export const CONTENT_TIMEOUT_MS = 15_000;
/** From the app asking who is viewing to the answer; past it the card falls back to the icon. */
export const IDENTITY_TIMEOUT_MS = 8_000;

// A passing pointer must not start apps or grant them the viewer's identity.
// Keep inline styling and embedded images, but no scripts, subframes, remote
// requests or automatic navigation. A JS-only shell uses the card fallback.
function staticDocument(html: string): string | null {
  const template = document.createElement("template");
  template.innerHTML = html;
  const fragment = template.content;
  fragment.querySelectorAll("base,meta,title,link,script,noscript,iframe,object,embed").forEach((el) => el.remove());
  // Stop at the first visible content instead of cloning an entire app
  // document just to check for an empty JS shell.
  const content = document.createTreeWalker(fragment, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT, {
    acceptNode(node) {
      if (node instanceof Element) {
        if (node.matches("style,template,[hidden]")) return NodeFilter.FILTER_REJECT;
        return node.matches("svg,img[src^='data:']") ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
      }
      return node.textContent?.trim() ? NodeFilter.FILTER_ACCEPT : NodeFilter.FILTER_SKIP;
    },
  });
  if (!content.nextNode()) return null;
  return `<meta http-equiv="Content-Security-Policy" content="default-src 'none'; style-src 'unsafe-inline'; img-src data:; font-src data:; base-uri 'none'">${template.innerHTML}`;
}

export function AppPreview({
  item,
  active,
  fallback,
  passive = false,
}: {
  item: { name: string; displayTitle: string; shareUrl: string; authMode: ShareAuthMode };
  active: boolean;
  fallback: React.ReactNode;
  passive?: boolean;
}) {
  const t = useTranslations("artifacts");
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const [html, setHtml] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
  const [painted, setPainted] = React.useState(false);
  const [scale, setScale] = React.useState(0.25);

  React.useEffect(() => {
    if (!active) return;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), CONTENT_TIMEOUT_MS);
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(previewContentUrl(item.shareUrl), {
          cache: "no-store",
          credentials: "same-origin",
          redirect: "error",
          signal: controller.signal,
        });
        if (passive && !/^text\/html\b/i.test(res.headers.get("content-type") ?? "")) throw new Error("Not an app");
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (cancelled) return;

        // Fetch while the shelf slides, but keep parsing and iframe creation
        // off its moving frames. Reduced motion and late responses skip the wait.
        if (passive) {
          const shelf = boxRef.current?.closest("[data-edge-preview]");
          // Radix can reuse the same panel if an exit reverses. A cancelled
          // animation rejects its promise, so follow the replacement too.
          while (!cancelled) {
            const motion = shelf?.getAnimations?.().find((animation) => animation.playState === "running");
            if (!motion) break;
            await motion.finished.catch(() => {});
          }
          if (cancelled || shelf?.getAttribute("data-state") === "closed") return;
        }
        const doc = passive ? staticDocument(text) : withFragmentNavFix(text);
        if (doc) setHtml(doc);
        else setFailed(true);
      } catch {
        if (!cancelled) setFailed(true);
      } finally {
        clearTimeout(timer);
      }
    })();
    return () => {
      cancelled = true;
      clearTimeout(timer);
      controller.abort();
    };
  }, [active, item.shareUrl, passive]);

  // The identity handshake of a login-required app: once it asked, it gets
  // IDENTITY_TIMEOUT_MS for the answer; a refusal or the timeout ends in the
  // kind icon. An app that never asks is simply shown.
  const identityTimer = React.useRef<ReturnType<typeof setTimeout> | null>(null);
  const onIdentity = React.useCallback((phase: IdentityPhase) => {
    if (identityTimer.current) clearTimeout(identityTimer.current);
    identityTimer.current = null;
    if (phase === "requested") identityTimer.current = setTimeout(() => setFailed(true), IDENTITY_TIMEOUT_MS);
    else if (phase === "denied") setFailed(true);
  }, []);
  React.useEffect(
    () => () => {
      if (identityTimer.current) clearTimeout(identityTimer.current);
    },
    [],
  );

  // Scale the desktop-sized frame to whatever width the card has.
  React.useLayoutEffect(() => {
    const box = boxRef.current;
    if (!box) return;
    const fit = () => setScale(Math.max(box.clientWidth, 1) / FRAME_WIDTH);
    fit();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(fit);
    observer.observe(box);
    return () => observer.disconnect();
  }, []);

  const frameStyle = React.useMemo<React.CSSProperties>(
    () => ({ width: FRAME_WIDTH, height: FRAME_HEIGHT, transform: `scale(${scale})` }),
    [scale],
  );

  if (failed) return fallback;

  return (
    // `inert`: nothing inside can be focused, clicked or read out — the card is the link.
    <div ref={boxRef} inert className="relative h-full w-full overflow-hidden">
      {passive && (
        <div aria-hidden="true" className={cn(
          "absolute inset-0 z-10 space-y-3 bg-muted p-4 motion-safe:transition-opacity motion-safe:duration-150 motion-safe:ease-out",
          painted && "opacity-0",
        )}>
          <div className="h-2 w-1/3 rounded bg-foreground/10" />
          <div className="h-1 w-2/3 rounded bg-foreground/5" />
          <div className="h-1/2 rounded-md bg-foreground/5" />
        </div>
      )}
      {!passive && html === null && <Skeleton aria-hidden="true" className="absolute inset-0 rounded-none" />}
      {html !== null && (passive ? (
        <iframe
          sandbox=""
          title={t("previewTitle", { name: item.displayTitle })}
          aria-hidden="true"
          tabIndex={-1}
          style={frameStyle}
          srcDoc={html}
          onLoad={() => setPainted(true)}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-white"
        />
      ) : (
        <ArtifactFrame
          html={html}
          title={t("previewTitle", { name: item.displayTitle })}
          artifactName={item.name}
          // The same rule as the viewer and the identity route: login-required
          // access IS the capability. Public and password shares get none.
          grantIdentity={item.authMode === "regular"}
          // No `panel`: the artifact is told `panel: false` with no slots.
          preview={{ style: frameStyle, onIdentity }}
          className="pointer-events-none absolute left-0 top-0 origin-top-left border-0 bg-background"
        />
      ))}
    </div>
  );
}
