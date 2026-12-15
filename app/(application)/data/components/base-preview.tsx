"use client";
import { useTranslations } from "next-intl";
import {
  Eye,
  LockKeyhole,
  Info,
  CloudUpload,
  ChevronDown,
  ChevronRight,
  TextQuote,
} from "lucide-react";
import { jacket } from "./books";
import type { Draft } from "./knowledge-base-action";

export function BasePreview({
  name,
  cover,
  fields,
  split,
}: {
  name: string;
  cover: number;
  fields: Draft[];
  split?: string;
}) {
  const t = useTranslations("knowledge.studio");
  const b = useTranslations("knowledge.base");
  const hasFile = fields.some((f) => f.type === "file");
  return (
    <div className="mx-auto my-auto w-full max-w-[410px] space-y-4 py-6">
      <div className="flex items-center justify-between text-[13px] font-medium text-muted-foreground">
        <span className="flex items-center gap-2">
          <Eye className="size-4" />
          {t(split ? "passages" : "preview")}
        </span>
        {split ? (
          t("example")
        ) : (
          <span className="flex items-center gap-1">
            <LockKeyhole className="size-3" />
            {t("private")}
          </span>
        )}
      </div>
      <div className="overflow-hidden rounded-[14px] bg-background shadow-[0_8px_24px_-8px_#2f1f6426] ring-1 ring-border">
        <div
          className="h-[138px] bg-cover bg-[position:50%_78%] px-6 py-4"
          style={jacket(cover)}
        >
          <h3 className="truncate text-xl font-semibold tracking-tight">
            {name.trim() || b("new")}
          </h3>
          <span className="text-[13px]">{t(split ? "guide" : "newItem")}</span>
        </div>
        <div className="grid gap-4 p-5 text-[13px] sm:p-6">
          {split ? (
            <>
              <strong>{b(`presets.${split}`)}</strong>
              {[1, 2].map((n) => (
                <div
                  key={n}
                  className={
                    n === 1
                      ? "rounded-lg border border-primary/20 bg-primary/5 p-4"
                      : "rounded-lg border border-teal-500/25 bg-teal-500/5 p-4"
                  }
                >
                  <div className="mb-2 flex items-center gap-2 font-medium">
                    <TextQuote className="size-4" />
                    {t("passage", { n })}
                  </div>
                  <p className="whitespace-pre-line text-sm leading-relaxed">
                    {t(`${split}${n}`)}
                  </p>
                </div>
              ))}
            </>
          ) : (
            <>
              <div>
                <p className="mb-1.5 font-medium">{b("name")}</p>
                <div className="rounded-lg border p-2.5 text-muted-foreground">
                  {t("itemName")}
                </div>
              </div>
              {fields.map((f, i) => {
                const values = f.choices?.split(/[,\n]/) ?? f.enumValues;
                const title = f.name
                  .replace(/_s3key$/, "")
                  .replaceAll("_", " ")
                  .replace(/^./, (v) => v.toUpperCase());
                return (
                  <div key={i} className="min-w-0">
                    <p className="mb-1.5 break-words font-medium">
                      {f.name === "content"
                        ? t("content")
                        : title || b(`types.${f.type}`)}
                    </p>
                    {f.type === "file" ? (
                      <div className="flex flex-col items-center gap-2 rounded-lg border border-dashed border-primary/30 bg-primary/[.03] p-4 text-muted-foreground">
                        <CloudUpload className="size-5 text-primary" />
                        {t("drop")} ·{" "}
                        {b(`fileKinds.${f.fileKind ?? "documents"}`)}
                      </div>
                    ) : f.type === "boolean" ? (
                      <span className="block h-5 w-9 rounded-full bg-muted p-0.5">
                        <span className="block size-4 rounded-full bg-background shadow" />
                      </span>
                    ) : (
                      <div
                        className="flex items-start justify-between rounded-lg border p-2.5 text-muted-foreground"
                        style={{
                          minHeight: [
                            "markdown",
                            "longText",
                            "code",
                            "json",
                          ].includes(f.type)
                            ? 68
                            : 38,
                        }}
                      >
                        <span className="truncate">
                          {f.type === "enum"
                            ? values?.filter(Boolean).join(" / ") ||
                              b("choices")
                            : f.type === "markdown"
                              ? t("paste")
                              : b(`types.${f.type}`)}
                        </span>
                        {f.type === "enum" && (
                          <ChevronDown className="size-4 shrink-0" />
                        )}
                      </div>
                    )}
                  </div>
                );
              })}
              <div className="flex items-center gap-1.5 border-t pt-4 text-muted-foreground">
                <ChevronRight className="size-4" />
                {t("extra")}
              </div>
            </>
          )}
        </div>
      </div>
      <p className="flex gap-2 px-1 text-[13px] text-muted-foreground">
        <Info className="mt-0.5 size-4 shrink-0" />
        {t(split ? "previewHint" : hasFile ? "filePrivacy" : "privacy")}
      </p>
    </div>
  );
}
