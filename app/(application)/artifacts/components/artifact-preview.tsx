"use client";

/**
 * ArtifactPreview — the thumbnail on a favourite card.
 *
 *  - app (HTML): the document is fetched through the same-origin content
 *    route (session + share-password cookies ride along, exactly like the
 *    viewer does) and rendered scaled down in the viewer's own
 *    <ArtifactFrame>, in its preview mode: sandboxed to `allow-scripts`
 *    ONLY — no popups, no forms, no downloads, no modals, and no
 *    allow-same-origin, so it is an opaque origin with no cookies and no
 *    parent access. Non-interactive (inert, pointer-events-none, out of the
 *    tab order and the accessibility tree): the card is the link. Loaded
 *    only once the card is near the viewport, so a long favourites row does
 *    not boot a dozen apps.
 *
 *    A login-required app (`auth_mode: "regular"`) asks its host who is
 *    viewing before it renders anything — without an answer the thumbnail
 *    was a blank page saying "signing in…". The frame therefore answers the
 *    identity handshake exactly as the viewer does (same component, same
 *    port-first protocol, same /identity route with its own access check),
 *    while announcing `panel: false` and no slots: a preview has no agent
 *    panel and every open request is refused. If the handshake is refused,
 *    or takes longer than IDENTITY_TIMEOUT_MS, the card shows the kind icon
 *    instead of a half-loaded app.
 *  - image: an <img> straight from the content route (images are not
 *    subject to the route's X-Frame-Options, so no blob detour is needed).
 *  - everything else (PDF included): the kind's icon and label — a real
 *    PDF thumbnail would mean a PDF renderer per card.
 * Expired artifacts never load; they show the kind icon with "Expired".
 *
 * Every content request made here carries `?preview=1`: the backend counts
 * content requests as opens, and a thumbnail is not one.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { ArtifactFrame, type IdentityPhase } from "@/app/artifacts/[artifact_name]/artifact-frame";
import { Skeleton } from "@/components/ui/skeleton";
import { withFragmentNavFix } from "@/lib/artifacts/fragment-nav";
import { cn } from "@/lib/utils";

import type { ArtifactListItem } from "../items";
import { KIND_ICON } from "../kind-icon";

/** The frame renders a desktop-sized page and is scaled to the box. */
const FRAME_WIDTH = 1024;
const FRAME_HEIGHT = 640;
/** The content route, flagged as a preview so it is not counted as an open. */
export const previewContentUrl = (shareUrl: string) => `${shareUrl}/content?preview=1`;
/** A content fetch that has not answered by then is a failed preview. */
export const CONTENT_TIMEOUT_MS = 15_000;
/** From the app asking who is viewing to the answer; past it the card falls back to the icon. */
export const IDENTITY_TIMEOUT_MS = 8_000;

/** True once the element is near the viewport; true immediately where IntersectionObserver is absent (jsdom). */
function useNearViewport(ref: React.RefObject<HTMLElement | null>): boolean {
  const [near, setNear] = React.useState(
    () => typeof IntersectionObserver === "undefined",
  );
  React.useEffect(() => {
    if (near || !ref.current || typeof IntersectionObserver === "undefined")
      return;
    const observer = new IntersectionObserver(
      (entries) => {
        if (entries.some((entry) => entry.isIntersecting)) setNear(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(ref.current);
    return () => observer.disconnect();
  }, [near, ref]);
  return near;
}

function KindGlyph({
  item,
  caption,
}: {
  item: ArtifactListItem;
  caption: string;
}) {
  const Icon = KIND_ICON[item.type.kind];
  return (
    <div className="flex h-full w-full flex-col items-center justify-center gap-2 text-muted-foreground">
      <Icon aria-hidden="true" className="size-10" strokeWidth={1} />
      <span className="text-xs font-medium">{caption}</span>
    </div>
  );
}

function AppPreview({
  item,
  active,
}: {
  item: ArtifactListItem;
  active: boolean;
}) {
  const t = useTranslations("artifacts");
  const boxRef = React.useRef<HTMLDivElement | null>(null);
  const [html, setHtml] = React.useState<string | null>(null);
  const [failed, setFailed] = React.useState(false);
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
          signal: controller.signal,
        });
        if (!res.ok) throw new Error(`HTTP ${res.status}`);
        const text = await res.text();
        if (!cancelled) setHtml(withFragmentNavFix(text));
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
  }, [active, item.shareUrl]);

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

  if (failed) return <KindGlyph item={item} caption={t(item.type.labelKey)} />;

  return (
    // `inert`: nothing inside can be focused, clicked or read out — the card is the link.
    <div ref={boxRef} inert className="relative h-full w-full overflow-hidden">
      {html === null ? (
        <Skeleton
          aria-hidden="true"
          className="absolute inset-0 rounded-none"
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
      )}
    </div>
  );
}

export interface ArtifactPreviewProps {
  item: ArtifactListItem;
  className?: string;
}

export function ArtifactPreview({ item, className }: ArtifactPreviewProps) {
  const t = useTranslations("artifacts");
  const ref = React.useRef<HTMLDivElement | null>(null);
  const near = useNearViewport(ref);
  const [imageFailed, setImageFailed] = React.useState(false);

  let body: React.ReactNode;
  if (item.expired) {
    body = <KindGlyph item={item} caption={t("expired")} />;
  } else if (item.type.fileKind === "app" && item.type.kind !== "template") {
    body = <AppPreview item={item} active={near} />;
  } else if (item.type.fileKind === "image" && !imageFailed) {
    body = (
      // eslint-disable-next-line @next/next/no-img-element -- same-origin content route, never optimisable
      <img
        src={previewContentUrl(item.shareUrl)}
        alt=""
        loading="lazy"
        onError={() => setImageFailed(true)}
        className="h-full w-full object-cover"
      />
    );
  } else {
    body = <KindGlyph item={item} caption={t(item.type.labelKey)} />;
  }

  return (
    <div
      ref={ref}
      className={cn(
        "aspect-[16/10] w-full overflow-hidden bg-muted/40",
        className,
      )}
    >
      {body}
    </div>
  );
}
