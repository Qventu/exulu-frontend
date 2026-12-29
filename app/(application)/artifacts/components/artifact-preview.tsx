"use client";

/**
 * ArtifactPreview — the thumbnail on a favourite card: a low 16:7 strip that
 * shows the top of the page, so a row of favourites does not push the list
 * below the fold.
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

import { AppPreview, previewContentUrl } from "@/components/artifacts/app-preview";
import { cn } from "@/lib/utils";

import type { ArtifactListItem } from "../items";
import { KIND_ICON } from "../kind-icon";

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
    body = <AppPreview item={item} active={near} fallback={<KindGlyph item={item} caption={t(item.type.labelKey)} />} />;
  } else if (item.type.fileKind === "image" && !imageFailed) {
    body = (
      // eslint-disable-next-line @next/next/no-img-element -- same-origin content route, never optimisable
      <img
        src={previewContentUrl(item.shareUrl)}
        alt=""
        loading="lazy"
        onError={() => setImageFailed(true)}
        className="h-full w-full object-cover object-top"
      />
    );
  } else {
    body = <KindGlyph item={item} caption={t(item.type.labelKey)} />;
  }

  return (
    <div
      ref={ref}
      className={cn(
        "aspect-[16/7] w-full overflow-hidden bg-muted/40",
        className,
      )}
    >
      {body}
    </div>
  );
}
