"use client";

/**
 * Progress card for the `parse_document` tool. While the backend reads a long
 * document it streams preliminary outputs ({ status: "reading", phase,
 * pagesDone, pagesTotal }, at most one per second); this card turns them into
 * a compact bar instead of the generic JSON tool card. Finished, it collapses
 * to one line.
 */

import { FileText, Loader2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Progress } from "@/components/ui/progress";
import { cn } from "@/lib/utils";

export const DOCUMENT_READING_TOOL_TYPE = "tool-parse_document";

/** Documents with at least this many pages get the "result is kept" hint. */
const LONG_DOCUMENT_PAGES = 50;

const PHASES = ["cached", "text", "ocr", "vision", "storing"] as const;
type Phase = (typeof PHASES)[number];

export interface DocumentReadingPart {
  type?: string;
  state?: string;
  preliminary?: boolean;
  input?: unknown;
  output?: unknown;
  errorText?: string;
}

interface ReadProgress {
  filename?: string;
  phase?: Phase;
  pagesDone: number;
  pagesTotal: number;
}

const parseMaybeJson = (value: unknown): unknown => {
  if (typeof value !== "string") return value;
  try {
    return JSON.parse(value);
  } catch {
    return value;
  }
};

interface FinalOutput {
  payload: Record<string, unknown> | null;
  /** Set when the final output is not a successful read. */
  error: string | null;
}

const describe = (value: unknown): string =>
  typeof value === "string" ? value : JSON.stringify(value) ?? "";

/**
 * Unwraps a string / `{ result }` envelope. A final output counts as a
 * success only when it is an object carrying `content`; anything else
 * (plain string, `{ result: "text" }`, `{ error }`) is an error to show.
 */
const unwrap = (output: unknown): FinalOutput => {
  let value = parseMaybeJson(output);
  if (value && typeof value === "object" && "result" in value) {
    value = parseMaybeJson((value as { result: unknown }).result);
  }
  if (!value || typeof value !== "object") {
    return { payload: null, error: describe(value) };
  }
  const obj = value as Record<string, unknown>;
  if (typeof obj.error === "string") return { payload: obj, error: obj.error };
  // The backend's output guard on small context windows: the read worked, the
  // text was cut. A success without a page count.
  if (obj.truncated === true) return { payload: obj, error: null };
  if (typeof obj.content !== "string") return { payload: obj, error: describe(obj) };
  return { payload: obj, error: null };
};

const num = (v: unknown): number =>
  typeof v === "number" && Number.isFinite(v) && v > 0 ? v : 0;

export const isDocumentReadingPart = (part: unknown): boolean =>
  (part as { type?: unknown } | null)?.type?.toString().toLowerCase() ===
  DOCUMENT_READING_TOOL_TYPE;

export interface DocumentReadingProps {
  part: DocumentReadingPart;
  /** True while the message this part belongs to is still being streamed. */
  streaming: boolean;
  className?: string;
}

export const DocumentReading = ({ part, streaming, className }: DocumentReadingProps) => {
  const t = useTranslations("chat.documentReading");

  // The backend never aborts a read: after a Stop it finishes in the
  // background and the turn is saved. A card that watched the stream end says
  // so; one that mounts after the fact (reload) can only say it was cut off.
  const [sawStreaming, setSawStreaming] = React.useState(streaming);
  React.useEffect(() => {
    if (streaming) setSawStreaming(true);
  }, [streaming]);

  const inputName = (part.input as { filename?: unknown } | undefined)?.filename;
  const final = unwrap(part.output);
  const out = final.payload;
  const preliminary = part.state === "output-available" && part.preliminary === true;

  const filename =
    (typeof out?.filename === "string" && out.filename) ||
    (typeof inputName === "string" && inputName) ||
    "";

  const shell = (children: React.ReactNode, tone?: "error") => (
    <div
      className={cn(
        "mt-3 rounded-md border bg-card px-3 py-2 text-xs text-muted-foreground",
        tone === "error" && "border-destructive/40",
        className,
      )}
      data-testid="document-reading"
    >
      {children}
    </div>
  );
  const nameRow = (suffix?: React.ReactNode, icon?: React.ReactNode) => (
    <div className="flex items-center gap-2 text-foreground">
      {icon ?? <FileText aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />}
      <span className="truncate font-medium" title={filename}>
        {filename || t("title")}
      </span>
      {suffix}
    </div>
  );

  // Errors: SDK-level, or a final output that is not a successful read.
  const message =
    part.state === "output-error"
      ? part.errorText
        ? t("error", { message: part.errorText })
        : t("errorUnknown")
      : part.state === "output-available" && !preliminary && final.error !== null
        ? final.error
          ? t("error", { message: final.error })
          : t("errorUnknown")
        : null;
  if (message !== null) {
    return shell(
      <>
        {nameRow()}
        <p className="mt-1 line-clamp-3 text-destructive [overflow-wrap:anywhere]" title={message}>
          {message}
        </p>
      </>,
      "error",
    );
  }

  // Finished.
  if (part.state === "output-available" && !preliminary) {
    const pages = num(out?.totalPages);
    const input = (part.input ?? {}) as { pages?: unknown; offset?: unknown };
    const range =
      (typeof input.pages === "string" && input.pages.trim()) || (typeof input.pages === "number" ? String(input.pages) : "");
    const fromLine = num(part.input && (part.input as { offset?: unknown }).offset);
    const parts = [
      filename,
      pages ? t("pages", { count: pages }) : "",
      range ? t("pageRange", { pages: range }) : fromLine ? t("fromLine", { offset: fromLine }) : "",
    ].filter(Boolean);
    return shell(
      <div className="flex items-center gap-2 text-foreground">
        <FileText aria-hidden="true" className="size-3.5 shrink-0 text-muted-foreground" />
        <span className="truncate" title={filename}>
          {!filename ? t("title") : parts.join(" · ")}
        </span>
        {out?.fromStore === true ? (
          <span className="shrink-0 rounded-full border px-1.5 py-0.5 text-[10px] text-muted-foreground">
            {t("alreadyRead")}
          </span>
        ) : null}
      </div>,
    );
  }

  // Running (preliminary update, or input only so far).
  const progress: ReadProgress | null = preliminary
    ? {
        phase: PHASES.includes(out?.phase as Phase) ? (out?.phase as Phase) : undefined,
        pagesDone: num(out?.pagesDone),
        pagesTotal: num(out?.pagesTotal),
      }
    : null;
  const total = progress?.pagesTotal ?? 0;
  const determinate = total > 0;
  const done = Math.min(progress?.pagesDone ?? 0, total);
  const percent = determinate ? Math.round((done / total) * 100) : 0;

  // Left running although the turn is over: a Stop. Seen live, the read goes
  // on in the background; found like this on mount, it was cut off.
  if (!streaming) {
    return shell(
      <>
        {nameRow()}
        <p className="mt-1">{sawStreaming ? t("backgroundRead") : t("interrupted")}</p>
        {sawStreaming && (progress?.phase || determinate) ? (
          <div className="mt-1 flex items-center justify-between gap-2">
            <span>{progress?.phase ? t(progress.phase) : ""}</span>
            {determinate ? <span>{t("page", { done, total })}</span> : null}
          </div>
        ) : null}
      </>,
    );
  }

  return shell(
    <>
      {nameRow(
        null,
        <Loader2
          aria-hidden="true"
          className="size-3.5 shrink-0 text-muted-foreground motion-safe:animate-spin"
        />,
      )}
      {determinate ? (
        <Progress
          value={percent}
          className="mt-2 h-1.5"
          aria-label={t("title")}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={percent}
          aria-valuetext={t("page", { done, total })}
        />
      ) : (
        <div
          role="progressbar"
          aria-label={t("title")}
          className="mt-2 h-1.5 w-full overflow-hidden rounded-full bg-secondary"
        >
          <div className="h-full w-1/3 rounded-full bg-primary motion-safe:animate-pulse" />
        </div>
      )}
      <div className="mt-1.5 flex items-center justify-between gap-2">
        <span>{progress?.phase ? t(progress.phase) : t("title")}</span>
        {determinate ? <span>{t("page", { done, total })}</span> : null}
      </div>
      {total >= LONG_DOCUMENT_PAGES && progress?.phase !== "cached" ? <p className="mt-1">{t("longHint")}</p> : null}
    </>,
  );
};
