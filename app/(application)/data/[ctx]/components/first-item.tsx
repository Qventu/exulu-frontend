"use client";
import * as React from "react";
import { useTranslations } from "next-intl";
import { CloudUpload, Loader2, Sparkles, FileEdit } from "@/components/icons";
import { Button } from "@/components/ui/button";
import useUppy from "@/hooks/use-uppy";
import type { Context } from "@/types/models/context";
import { Book, coverFor } from "../../components/books";
import { HealthContext } from "./search-workspace";

type Create = (initial?: Record<string, string>) => void;
function DocumentDrop({
  field,
  create,
}: {
  field: Context["fields"][number];
  create: Create;
}) {
  const t = useTranslations("knowledge.studio");
  const [busy, setBusy] = React.useState(false);
  const [error, setError] = React.useState(false);
  const [drag, setDrag] = React.useState(false);
  const id = React.useId();
  const allowed = field.allowedFileTypes ?? [];
  const uppy = useUppy(
    {
      backend: "",
      global: true,
      maxNumberOfFiles: 1,
      uppyOptions: { id, allowedFileTypes: allowed },
      callbacks: {
        uploadSuccess: ({ file, s3Key, key }) => {
          setBusy(false);
          create({
            name: file?.name?.replace(/\.[^.]+$/, "") || file?.name || "",
            [field.name]: s3Key || key,
          });
        },
      },
    },
    [field.name],
  );
  React.useEffect(() => {
    if (!uppy) return;
    const fail = () => {
      setBusy(false);
      setError(true);
    };
    uppy.on("upload-error", fail);
    return () => {
      uppy.off("upload-error", fail);
      uppy.destroy();
    };
  }, [uppy]);
  function upload(files: FileList | null) {
    if (!uppy || busy || !files?.length) return;
    if (files.length > 1) {
      setError(true);
      return;
    }
    const file = files[0];
    setBusy(true);
    setError(false);
    try {
      uppy.cancelAll();
      uppy.addFile({ name: file.name, type: file.type, data: file });
    } catch {
      setBusy(false);
      setError(true);
    }
  }
  return (
    <div className="w-full max-w-[500px]">
      <label
        htmlFor={id}
        onDragOver={(e) => {
          e.preventDefault();
          setDrag(true);
        }}
        onDragLeave={() => setDrag(false)}
        onDrop={(e) => {
          e.preventDefault();
          setDrag(false);
          upload(e.dataTransfer.files);
        }}
        className={`flex cursor-pointer flex-col items-center gap-2 rounded-xl border border-dashed border-primary/40 p-5 text-sm focus-within:ring-2 focus-within:ring-primary ${drag ? "bg-primary/15" : "bg-primary/[.03]"}`}
      >
        <input
          id={id}
          disabled={busy || !uppy}
          className="sr-only"
          type="file"
          accept={allowed.join(",")}
          onChange={(e) => {
            upload(e.target.files);
            e.target.value = "";
          }}
        />
        {busy ? (
          <Loader2 className="animate-spin text-primary" />
        ) : (
          <CloudUpload className="text-primary" />
        )}
        <span className="font-medium">{t(busy ? "uploading" : "drop")}</span>
        <span className="text-xs text-muted-foreground">
          {allowed.join(", ")}
        </span>
      </label>
      <p className="mt-2 text-xs text-muted-foreground">{t("filePrivacy")}</p>
      {error && (
        <p role="alert" className="mt-2 text-sm text-destructive">
          {t("uploadError")}
        </p>
      )}
    </div>
  );
}
export function FirstItem({
  context,
  create,
}: {
  context: Context;
  create: Create;
}) {
  const t = useTranslations("knowledge.studio");
  const health = React.useContext(HealthContext);
  const cover = coverFor(context.id, health.management?.cover);
  const file = context.fields.find(
    (f) =>
      f.type === "file" && f.editable !== false && f.allowedFileTypes?.length,
  );
  return (
    <section className="flex flex-col items-center gap-4 py-8 text-center lg:py-16">
      <div className="relative my-5 flex -space-x-10">
        <Book
          cover={(cover + 1) % 6}
          className="!h-28 !w-20 -rotate-[17deg] translate-y-1"
        />
        <Book cover={cover} className="z-10 !h-28 !w-20 shadow-xl" />
        <Book
          cover={(cover + 2) % 6}
          className="!h-28 !w-20 rotate-[17deg] translate-y-1"
        />
        <Sparkles weight="duotone" className="absolute -right-6 -top-2 size-5 text-primary" />
      </div>
      <h2 className="text-2xl font-semibold tracking-tight">{t("first")}</h2>
      <p className="max-w-md text-sm leading-relaxed text-muted-foreground">
        {t(context.embedder?.model ? "firstHint" : "recordHint")}
      </p>
      {file && <DocumentDrop field={file} create={create} />}
      <Button
        variant={file ? "ghost" : "default"}
        className="gap-2"
        onClick={() => create()}
      >
        <FileEdit className="size-4" />
        {t(file ? "note" : "newItem")}
      </Button>
    </section>
  );
}
