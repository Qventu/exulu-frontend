"use client";

import type { DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import { useState } from "react";

import { Expand, Loader2 } from "@/components/icons";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";

type Capture = {
  attached?: boolean;
  thumbnail?: string;
  width?: number;
  height?: number;
  browser?: string;
  renderer?: string;
  result?: string;
};

export function ArtifactScreenshot({ part, streaming }: { part: DynamicToolUIPart; streaming: boolean }) {
  const t = useTranslations("sidekick");
  const [broken, setBroken] = useState(false);
  const input = part.input as { filename?: string } | undefined;
  const filename = typeof input?.filename === "string" ? input.filename : "";
  const output = part.output as Capture | undefined;
  const pending = part.state === "input-streaming" || part.state === "input-available";
  if (pending && streaming) {
    return (
      <div role="status" className="my-2 flex items-center gap-2 text-sm text-muted-foreground">
        <Loader2 aria-hidden className="size-4 shrink-0 motion-safe:animate-spin" />
        <span className="shrink-0">{t("working.tool", { label: t("tools.artifactScreenshot") })}</span>
        <span className="truncate">{filename}</span>
      </div>
    );
  }
  if (part.state !== "output-available" || !output?.attached) {
    return (
      <div role="status" className="my-2 text-sm text-muted-foreground">
        {pending ? t("screenshot.interrupted") : t("screenshot.failed")}
        {typeof output?.result === "string" && <p className="text-xs">{output.result}</p>}
      </div>
    );
  }
  // Tool output can come from saved messages. Never fetch an arbitrary URL.
  const src = output.thumbnail;
  if (broken || typeof src !== "string" || src.length > 32768 || !/^data:image\/jpeg;base64,\/9j\/[A-Za-z0-9+/]+=*$/.test(src)) {
    return <p className="my-2 text-sm text-muted-foreground">{t("screenshot.missing")}</p>;
  }
  // Keep the labels of older conversations intact.
  const engine = output.renderer === "canvas" ? "Canvas"
    : output.browser === "firefox" ? "Firefox" : output.browser === "chromium" ? "Chromium" : "";
  const dimensions = Number.isInteger(output.width) && Number.isInteger(output.height)
    ? `${output.width} × ${output.height}`
    : "";
  const label = t("screenshot.title");
  const details = [dimensions, engine].filter(Boolean).join(" · ");
  return (
    <Dialog>
      <DialogTrigger asChild>
        <button
          type="button"
          className="my-2 flex w-full max-w-sm items-center gap-3 rounded-lg border bg-background p-2 text-left text-sm hover:bg-muted/50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
          aria-label={t("screenshot.expand", { name: filename, details })}
        >
          {/* Inline JPEG already resized by the screenshot tool. */}
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={src} alt="" onError={() => setBroken(true)} className="h-20 w-24 shrink-0 rounded border bg-muted/40 object-contain" />
          <span className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="text-xs text-muted-foreground">{label}</span>
            <span dir="auto" className="truncate font-medium">{filename}</span>
            <span className="text-xs tabular-nums text-muted-foreground">{details}</span>
          </span>
          <Expand aria-hidden className="mr-1 size-4 shrink-0 text-muted-foreground" />
        </button>
      </DialogTrigger>
      <DialogContent aria-describedby={undefined} className="max-h-[calc(100dvh-2rem)] w-[calc(100vw-2rem)] max-w-max grid-cols-[minmax(0,1fr)] gap-3 overflow-y-auto rounded-lg p-4">
        <DialogTitle className="min-w-0 truncate pr-8 text-sm">{filename || label}</DialogTitle>
        {/* eslint-disable-next-line @next/next/no-img-element */}
        <img src={src} alt={t("screenshot.alt", { name: filename })} className="mx-auto max-h-[70dvh] max-w-full rounded border" />
        <p className="text-xs tabular-nums text-muted-foreground">{details}</p>
      </DialogContent>
    </Dialog>
  );
}
