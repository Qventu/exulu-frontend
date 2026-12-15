"use client";

import { Check, ChevronRight, ExternalLink, PanelRightOpen, RotateCw } from "@/components/icons";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";
import { toast } from "sonner";

import { ArtifactFrame } from "@/app/artifacts/[artifact_name]/artifact-frame";
import { AppPreview } from "@/components/artifacts/app-preview";
import { EdgeChoice, EdgeHandle } from "@/components/artifacts/edge-handle";
import { LG_QUERY, SidePanel, useMediaQuery } from "@/components/primitives/side-panel";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { sharedArtifactsApi, type LinkedArtifact } from "@/lib/api/shared-artifacts";
import type { OpenPanelRequest } from "@/lib/artifacts/agent-panel-protocol";
import { applyOpenRequest } from "@/lib/artifacts/apply-open-request";
import { withFragmentNavFix } from "@/lib/artifacts/fragment-nav";
import { needsFreshSession } from "@/lib/artifacts/session-reuse";
import { useTransientNavCollapse } from "@/lib/artifacts/use-transient-nav-collapse";
import { turnInFlight } from "@/lib/session-activity";
import type { ChatSessionController } from "../hooks";
import type { TurnProgress } from "../use-turn-progress";
import { useChatShell } from "./chat-shell";

const titleOf = (item: LinkedArtifact) => item.title?.trim() || item.name;

export function LinkedArtifactsButton({ agent, selected, onSelect, edge }: {
  edge?: HTMLElement | null;
  agent: ChatSessionController["agent"];
  selected: LinkedArtifact | null;
  onSelect: (item: LinkedArtifact) => void;
}) {
  const t = useTranslations("artifacts");
  const desktop = useMediaQuery(LG_QUERY);
  const [items, setItems] = React.useState<LinkedArtifact[] | null>();
  const [failed, setFailed] = React.useState(false);
  const [retry, setRetry] = React.useState(0);
  const [filter, setFilter] = React.useState("");
  const trigger = React.useRef<HTMLButtonElement>(null);
  const hadSelection = React.useRef(false);
  React.useEffect(() => {
    if (hadSelection.current && !selected) trigger.current?.focus({ preventScroll: true });
    hadSelection.current = !!selected;
  }, [selected]);

  // Mounted with the agent as key. Refresh on opening so a link made in
  // another tab is immediately discoverable in a long-lived chat.
  React.useEffect(() => {
    let cancelled = false;
    sharedArtifactsApi.linked(agent.id).then((list) => {
      if (cancelled) return;
      setFailed(false);
      setItems(list);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [agent.id, retry]);

  if (items === null || (!items && !failed)) return null;
  const visible = items?.filter((item) =>
    [titleOf(item), item.name, item.description].join(" ").toLowerCase().includes(filter.trim().toLowerCase())
  );
  return (
    <EdgeHandle
      ref={trigger}
      edge={edge}
      panel="artifact"
      label={t("chatArtifacts")}
      hint={selected ? titleOf(selected) : t("besideChat")}
      count={items?.length ?? 0}
      onReveal={() => {
        setFilter("");
        setRetry((n) => n + 1);
      }}
    >
      <div className="shrink-0 px-4 pb-3 pt-4">
        <h2 className="break-words pr-6 text-sm font-semibold [overflow-wrap:anywhere]">
          {t("linkedToAgent", { agent: agent.name })}
        </h2>
        <p className="mt-1 text-xs leading-4 text-muted-foreground">
          {failed ? t("chatLinksFailed") : !items?.length ? t("chatLinksEmpty") : desktop ? t("besideChat") : t("chatLinksHelp")}
        </p>
      </div>
      {failed ? (
        <Button type="button" className="mb-2 ml-2 self-start" size="sm" variant="ghost" onClick={() => setRetry((n) => n + 1)}>{t("retry")}</Button>
      ) : !!items?.length && (
        <>
          {items.length > 6 && (
            <input type="search" value={filter} onChange={(e) => setFilter(e.target.value)}
              className="mb-2 h-10 shrink-0 border-y bg-background px-4 text-sm outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring"
              aria-label={t("chatLinksSearch")} placeholder={t("chatLinksSearch")} />
          )}
          <div className="min-h-0 space-y-3 overflow-y-auto overscroll-contain px-3 pb-3 pt-0.5">
            {visible?.map((item) => (
              <EdgeChoice key={item.id} type="button"
                className="group/card block w-full overflow-hidden rounded-xl border bg-background text-left shadow-sm outline-none hover:border-primary/60 focus-visible:ring-2 focus-visible:ring-ring aria-pressed:border-primary motion-safe:transition motion-safe:hover:-translate-y-0.5"
                aria-pressed={selected?.id === item.id}
                onClick={() => onSelect(item)}>
                <Thumbnail item={item} />
                <span className="flex items-center gap-2 border-t px-3 py-2.5">
                  <span className="min-w-0 flex-1">
                    <span className="block truncate text-[13px] font-semibold">{titleOf(item)}</span>
                    {item.description && <span className="mt-0.5 line-clamp-2 text-xs text-muted-foreground [overflow-wrap:anywhere]">{item.description}</span>}
                  </span>
                  {selected?.id === item.id
                    ? <Check aria-hidden="true" className="size-4 !stroke-2 text-primary" />
                    : <span className="grid size-7 shrink-0 place-items-center rounded-lg bg-primary/10 text-primary group-hover/card:bg-primary group-hover/card:text-primary-foreground group-focus-visible/card:bg-primary group-focus-visible/card:text-primary-foreground">
                        {desktop ? <PanelRightOpen aria-hidden="true" className="size-4 !stroke-[1.75]" /> : <ChevronRight aria-hidden="true" className="size-4 !stroke-[1.75]" />}
                      </span>}
                </span>
              </EdgeChoice>
            ))}
            {!visible?.length && <p className="p-2 text-sm text-muted-foreground">{t("chatLinksNoResults")}</p>}
          </div>
        </>
      )}
      <Link href="/artifacts" target="_blank" rel="noopener noreferrer"
        className="flex shrink-0 items-center justify-between border-t px-4 py-3 text-xs font-medium text-muted-foreground hover:bg-accent hover:text-foreground focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-ring">
        {t("browseLibrary")}<ExternalLink className="size-3.5" aria-hidden="true" />
      </Link>
    </EdgeHandle>
  );
}

function Thumbnail({ item }: { item: LinkedArtifact }) {
  const box = React.useRef<HTMLDivElement>(null);
  const [visible, setVisible] = React.useState(() => typeof IntersectionObserver === "undefined");
  React.useEffect(() => {
    if (!box.current || typeof IntersectionObserver === "undefined") return;
    // Popper initially positions content offscreen. The first notification
    // can include both that measurement and the final one.
    const observer = new IntersectionObserver((entries) => {
      setVisible(entries[entries.length - 1].isIntersecting);
    });
    observer.observe(box.current);
    return () => observer.disconnect();
  }, []);

  return (
    <div ref={box} aria-hidden="true" className="pointer-events-none aspect-[2/1] overflow-hidden bg-muted">
      {visible && (
        <AppPreview
          passive
          active
          item={{
            name: item.name, displayTitle: titleOf(item), authMode: "regular",
            shareUrl: `/artifacts/${encodeURIComponent(item.name)}`,
          }}
          fallback={
            <div className="relative grid h-full place-items-center overflow-hidden bg-gradient-to-br from-primary/5 to-primary/25 motion-safe:animate-in motion-safe:fade-in-0">
              <span className="absolute -left-10 top-4 size-36 rounded-full border-[18px] border-primary/10" />
              <span className="absolute -right-4 bottom-12 size-32 rotate-45 rounded-3xl bg-primary/10" />
              <span className="grid size-14 -rotate-6 place-items-center rounded-2xl bg-primary text-xl font-semibold text-primary-foreground shadow-md">
                {titleOf(item).split(/\s+/).slice(0, 2).map((part) => Array.from(part)[0]).join("").toUpperCase()}
              </span>
            </div>
          }
        />
      )}
    </div>
  );
}

interface PanelProps {
  item: LinkedArtifact;
  controller: ChatSessionController;
  progress: TurnProgress;
  onClose: () => void;
}

export function LinkedArtifactPanel(props: PanelProps) {
  const { item, onClose } = props;
  const t = useTranslations("artifacts");
  const { setArtifactOpen } = useChatShell();
  const desktop = useMediaQuery(LG_QUERY);
  const [revision, setRevision] = React.useState(0);
  useTransientNavCollapse(!!desktop);
  React.useEffect(() => {
    setArtifactOpen?.(true);
    return () => setArtifactOpen?.(false);
  }, [setArtifactOpen]);

  return (
    <SidePanel open onOpenChange={(next) => { if (!next) onClose(); }}
      title={titleOf(item)} storageKey="chat-artifact" width={720} minWidth={360} maxWidth={1200}
      className="sm:max-w-none lg:max-w-[56%] [&>header]:h-12 [&>header]:px-3 [&>header]:py-0 [&_h2]:text-sm"
      mobileSize="full"
      actions={
        <>
          <Button type="button" variant="ghost" size="icon" className="size-8"
            aria-label={t("refreshApp")} title={t("refreshApp")} onClick={() => setRevision((n) => n + 1)}>
            <RotateCw aria-hidden="true" className="size-4" />
          </Button>
          <Button variant="ghost" size="icon" className="size-8" asChild>
            <Link href={`/artifacts/open/${encodeURIComponent(item.name)}`} target="_blank" rel="noopener noreferrer"
              aria-label={t("openInNewTab")} title={t("openInNewTab")}>
              <ExternalLink aria-hidden="true" className="size-4" />
            </Link>
          </Button>
        </>
      }>
      <LinkedApp key={item.id + ":" + revision} {...props} />
    </SidePanel>
  );
}

function LinkedApp({ item, controller, progress, onClose }: PanelProps) {
  const t = useTranslations("artifacts");
  const { agent, session, writeAccess } = controller;
  const [app, setApp] = React.useState<{ html: string; keys: string[] }>();
  const [failed, setFailed] = React.useState(false);
  const [request, setRequest] = React.useState<OpenPanelRequest>();
  const region = React.useRef<HTMLDivElement>(null);
  const [width, setWidth] = React.useState(0);

  React.useEffect(() => {
    const element = region.current;
    if (!element) return;
    const measure = () => setWidth(Math.round(element.getBoundingClientRect().width));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(element);
    return () => observer.disconnect();
  }, []);

  React.useEffect(() => {
    const abort = new AbortController();
    const load = async () => {
      // A stale picker entry is not authority to start an app. Recheck both
      // resources and use the fresh keys, then fetch through the viewer gate.
      const current = (await sharedArtifactsApi.linked(agent.id))?.find((row) => row.id === item.id && row.name === item.name);
      if (abort.signal.aborted) return;
      if (!current?.keys.length) throw new Error("Unlinked app");
      const res = await fetch(`/artifacts/${encodeURIComponent(item.name)}/content`, {
        cache: "no-store", credentials: "same-origin", signal: abort.signal, redirect: "error",
      });
      if (!res.ok || !/^text\/html\b/i.test(res.headers.get("content-type") ?? "")) throw new Error("App unavailable");
      const html = withFragmentNavFix(await res.text());
      if (!abort.signal.aborted) setApp({ html, keys: current.keys });
    };
    void load().catch(() => {
      if (!abort.signal.aborted) setFailed(true);
    });
    return () => abort.abort();
  }, [agent.id, item.id, item.name]);

  // The host is this conversation. An app cannot switch it to a different
  // agent or project, or silently change its knowledge scope or draft.
  const project = session?.project || null;
  const compatible = (req: OpenPanelRequest) => !needsFreshSession(project, req.project);
  const apply = () => {
    if (!request || !writeAccess || !compatible(request) || turnInFlight(controller)) return;
    setRequest(undefined);
    void applyOpenRequest(request, {
      seedInput: (text) => controller.seedInput(text, true),
      addSessionItems: controller.addSessionItems,
      addSessionFiles: controller.addSessionFiles,
      setFilesPanelOpen: (open) => controller.setFilesPanelOpen(open, false),
    }).catch(() => toast.error(t("openRequestFailed")));
    if (!window.matchMedia(LG_QUERY).matches) onClose();
  };

  return (
    <div className="flex h-full min-h-0 flex-col">
      <div className="min-h-0 flex-1" ref={region}>
        {failed ? (
          <div className="flex h-full items-center justify-center p-8 text-center text-sm text-muted-foreground" role="alert">
            {t("chatAppFailed")}
          </div>
        ) : !app ? <Skeleton className="h-full w-full rounded-none" /> : (
          <ArtifactFrame
            html={app.html} artifactName={item.name} title={t("viewerFrameTitle", { name: titleOf(item) })}
            grantIdentity className="block h-full w-full border-0"
            panel={writeAccess ? {
              slots: app.keys.map((key) => ({ key, label: agent.name })),
              viewport: { width, open: true },
              progressNonce: progress.nonce || undefined,
              progressReason: progress.reason,
              canOpen: (req) => {
                if (compatible(req)) return true;
                toast.error(t("chatProjectMismatch"));
                return false;
              },
              // Never attach a new project here. Only acknowledge the one
              // this session already belongs to.
              probeProject: async (id) => id === project,
              onOpenRequest: (req) => {
                if (req.prompt || req.items?.length || req.files?.length) setRequest(req);
                else if (!window.matchMedia(LG_QUERY).matches) onClose();
              },
            } : undefined}
          />
        )}
      </div>
      {request && writeAccess && (
        <div className="max-h-[45%] shrink-0 space-y-2 overflow-auto border-t bg-background p-3 text-sm" role="region" aria-label={t("reviewAppRequest")}>
          <p className="font-medium">{t("reviewAppRequest")}</p>
          {request.prompt && <p className="max-h-24 overflow-auto whitespace-pre-wrap break-words text-muted-foreground">{request.prompt}</p>}
          {!!request.items?.length && <p>{t("requestItems", { count: request.items.length })}</p>}
          {!!request.files?.length && <p>{t("requestFiles", { count: request.files.length })}</p>}
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" size="sm" onClick={() => setRequest(undefined)}>{t("cancel")}</Button>
            <Button type="button" size="sm" disabled={turnInFlight(controller) || !compatible(request)} onClick={apply}>{t("addToChat")}</Button>
          </div>
        </div>
      )}
    </div>
  );
}
