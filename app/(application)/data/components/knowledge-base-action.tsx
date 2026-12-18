"use client";

import {
  ApolloError,
  useApolloClient,
  useMutation,
  useQuery,
} from "@apollo/client";
import {
  ArrowLeft,
  ChevronRight,
  CheckCircle,
  Info,
  SlidersHorizontal,
  Columns3,
  Check,
  Plus,
  Settings,
  Trash2,
  Files,
  AlignLeft,
  MessagesSquare,
  Type,
  Minus,
  Heading,
  Code,
  Hash,
  Binary,
  ToggleLeft,
  Calendar,
  Paperclip,
  ListChecks,
  Braces,
  Fingerprint,
  Eye,
} from "@/components/icons";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import * as React from "react";
import { toast } from "sonner";

import { BasePreview } from "./base-preview";
import { CoverPicker, coverFor } from "./books";
import styles from "./books.module.css";
import { cn } from "@/lib/utils";
import { useKnowledgeWrite } from "../use-knowledge-write";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Textarea } from "@/components/ui/textarea";
import { isDemoMode } from "@/lib/demo/flag";
import {
  CREATE_KNOWLEDGE_BASE,
  KNOWLEDGE_BASE_DEFINITION,
  KNOWLEDGE_BASE_OPTIONS,
  UPDATE_KNOWLEDGE_BASE,
} from "../queries";

const types = [
  "text",
  "shortText",
  "longText",
  "markdown",
  "file",
  "enum",
  "date",
  "uuid",
  "code",
  "number",
  "decimal",
  "boolean",
  "json",
] as const;
type FieldType = (typeof types)[number];
const fileKinds = ["documents", "images", "media", "all"] as const;
type Field = {
  name: string;
  type: FieldType;
  index: boolean;
  enumValues?: string[];
  fileKind?: (typeof fileKinds)[number];
};
export type Draft = Field & { choices?: string; template?: string };
type Preset = "sentence" | "recursive";
type Options = {
  filesEnabled: boolean;
  models: string[];
  queues: string[];
  defaultQueue: string | null;
  chunkers: Preset[];
};
type Base = {
  id: string;
  name: string;
  description: string;
  fields: Field[];
  management: {
    cover?: number | null;
    canEdit: boolean;
    revision: number;
    chunker: Preset;
  } | null;
  embedder: { model: string; queue?: string | null } | null;
};

export function KnowledgeBaseAction({
  contextId,
  folderId,
}: {
  contextId?: string;
  folderId?: string;
}) {
  const t = useTranslations("knowledge.base");
  const canWrite = useKnowledgeWrite();
  const studio = useTranslations("knowledge.studio");
  const [open, setOpen] = React.useState(false);
  const skip = isDemoMode() || !canWrite;
  const { data } = useQuery<{
    knowledgeBaseOptions?: Options | null;
    contextById?: Base | null;
  }>(contextId ? KNOWLEDGE_BASE_DEFINITION : KNOWLEDGE_BASE_OPTIONS, {
    skip,
    variables: contextId ? { id: contextId } : undefined,
    fetchPolicy: "network-only",
  });

  const base = data?.contextById;
  const options = data?.knowledgeBaseOptions;
  if (skip || (contextId ? !base?.management?.canEdit : !options)) return null;

  return (
    <>
      {contextId ? (
        <Button
          type="button"
          variant="outline"
          className="rounded-lg max-sm:size-10 max-sm:p-0"
          aria-label={t("edit")}
          onClick={() => setOpen(true)}
        >
          <Settings className="size-4 sm:mr-2" aria-hidden="true" />
          <span className="hidden sm:inline">{t("edit")}</span>
        </Button>
      ) : (
        <Button
          type="button"
          className="rounded-lg"
          aria-label={t("new")}
          onClick={() => setOpen(true)}
        >
          <Plus className="mr-2 size-4" aria-hidden="true" />
          <span className="hidden sm:inline">{t("new")}</span>
          <span className="sm:hidden">{studio("new")}</span>
        </Button>
      )}
      {open && (
        <BaseDialog
          folderId={folderId}
          base={base}
          options={options}
          close={() => setOpen(false)}
        />
      )}
    </>
  );
}

function Choice({
  label,
  value,
  items,
  onChange,
}: {
  label: string;
  value: string;
  items: { value: string; label: string }[];
  onChange: (value: string) => void;
}) {
  return (
    <Select value={value} onValueChange={onChange}>
      <SelectTrigger aria-label={label} className="min-w-0 [&>span]:truncate">
        <SelectValue />
      </SelectTrigger>
      <SelectContent>
        {items.map((item) => (
          <SelectItem key={item.value} value={item.value}>
            {item.label}
          </SelectItem>
        ))}
      </SelectContent>
    </Select>
  );
}

function BaseDialog({
  folderId,
  base,
  options,
  close,
}: {
  folderId?: string;
  base?: Base | null;
  options?: Options | null;
  close: () => void;
}) {
  const t = useTranslations("knowledge.base");
  const router = useRouter();
  const client = useApolloClient();
  const [save, { loading }] = useMutation(
    base ? UPDATE_KNOWLEDGE_BASE : CREATE_KNOWLEDGE_BASE,
  );
  const u = useTranslations("knowledge.studio");
  const [cover, setCover] = React.useState(
    base ? coverFor(base.id, base.management?.cover) : 0,
  );
  const [panel, setPanel] = React.useState<
    "setup" | "fields" | "search" | "preview"
  >("setup");
  const [picker, setPicker] = React.useState(false);
  const [starting, setStarting] = React.useState("notes");
  const [name, setName] = React.useState(base?.name ?? "");
  const [description, setDescription] = React.useState(base?.description ?? "");
  const [model, setModel] = React.useState(options?.models?.[0] ?? "");
  const [queue, setQueue] = React.useState(options?.defaultQueue ?? "");
  const [chunker, setChunker] = React.useState<string>(
    options?.chunkers?.[0] ?? "sentence",
  );
  const [revision] = React.useState(base?.management?.revision);
  const [fields, setFields] = React.useState<Draft[]>([]);
  const [error, setError] = React.useState("");
  const focusNewField = React.useRef(false);
  const noModel = !base && !model;
  const noStorage =
    !options?.filesEnabled && fields.some((f) => f.type === "file");
  const existing: Field[] = base?.fields ?? [
    { name: "content", type: "markdown", index: false } as const,
  ];
  const applyTemplate = (key: string) => {
    if (key === starting) return;
    const keep = fields.filter(
      (f) =>
        !f.template ||
        f.name !== f.template ||
        f.index ||
        f.fileKind ||
        f.type !== (f.template === "document" ? "file" : "longText"),
    );
    const defaults: Draft[] =
      key === "documents"
        ? [
            {
              name: "document",
              template: "document",
              type: "file",
              index: false,
            },
          ]
        : key === "qa"
          ? [
              {
                name: "question",
                template: "question",
                type: "longText",
                index: false,
              },
            ]
          : [];
    setFields([
      ...keep,
      ...defaults.filter((f) => !keep.some((k) => k.name === f.name)),
    ]);
    setStarting(key);
  };
  const changeField = (i: number, patch: Partial<Draft>) =>
    setFields((rows) =>
      rows.map((row, j) => (j === i ? { ...row, ...patch } : row)),
    );

  const submit = async (event: React.FormEvent) => {
    event.preventDefault();
    if (panel !== "setup") {
      setPanel("setup");
      return;
    }
    if (loading || !name.trim() || noModel || noStorage) return;
    const invalid = (msg: string) => {
      setPanel("fields");
      setError(msg);
    };
    const seen = new Set([
      "id",
      "name",
      "description",
      "tags",
      "external_id",
      ...existing.map((f) =>
        f.type === "file" ? f.name.replace(/_s3key$/, "") : f.name,
      ),
    ]);
    const definitions: Field[] = [];
    for (const field of fields) {
      if (!/^[a-z][a-z0-9_]{0,29}$/.test(field.name))
        return invalid(t("fieldFormat"));
      if (seen.has(field.name))
        return invalid(t("duplicateField", { name: field.name }));
      seen.add(field.name);
      const definition: Field = {
        name: field.name,
        type: field.type,
        index: field.index,
      };
      if (field.type === "enum") {
        const choices = (field.choices ?? "")
          .split(/[,\n]/)
          .map((v) => v.trim().toUpperCase().replace(/\s+/g, "_"))
          .filter(Boolean);
        if (
          !choices.length ||
          choices.length > 100 ||
          new Set(choices).size !== choices.length ||
          choices.some((v) => !/^[A-Z][A-Z0-9_]{0,62}$/.test(v))
        ) {
          return invalid(t("invalidChoices"));
        }
        definition.enumValues = choices;
      }
      if (field.type === "file")
        definition.fileKind = field.fileKind ?? "documents";
      definitions.push(definition);
    }
    const meta = { cover, name: name.trim(), description: description.trim() };
    const input = base
      ? { ...meta, id: base.id, revision, addFields: definitions }
      : {
          ...meta,
          ...(folderId && { folderId }),
          fields: definitions,
          model,
          queue: queue || null,
          chunker,
        };
    setError("");
    try {
      const result = await save({ variables: { input } });
      const id =
        result.data?.createKnowledgeBase ?? result.data?.updateKnowledgeBase;
      if (!id) throw new Error(t("failed"));
      if (folderId)
        client.cache.evict({ fieldName: "context_foldersPagination" });
      client.cache.evict({ fieldName: "contexts" });
      client.cache.evict({ fieldName: "contextById", args: { id } });
      client.cache.evict({ fieldName: "tools" });
      toast.success(base ? t("saved") : t("created"));
      close();
      if (base) {
        // Refresh both mounted views of the registry immediately. The next edit
        // needs the new revision even if the workspace poll has not fired.
        void client
          .refetchQueries({
            include: "active",
            onQueryUpdated(query) {
              return query.queryName === "KnowledgeWorkspace" ||
                query.queryName === "KnowledgeBaseDefinition"
                ? query.refetch()
                : false;
            },
          })
          .catch(() => undefined);
        router.refresh();
      } else router.push(`/data/${id}`);
    } catch (e) {
      const code =
        e instanceof ApolloError ? e.graphQLErrors[0]?.extensions?.code : null;
      setError(
        code === "KNOWLEDGE_BASE_NAME_TAKEN"
          ? t("taken")
          : code === "KNOWLEDGE_BASE_STALE"
            ? t("stale")
            : code === "KNOWLEDGE_BASE_FIELD_INVALID"
              ? t("invalidField")
              : t("failed"),
      );
    }
  };

  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !loading) close();
      }}
    >
      <DialogContent className="flex h-[100dvh] w-full max-w-[1210px] flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[min(880px,94dvh)] sm:w-[96vw] sm:rounded-2xl">
        <form onSubmit={submit} className="flex min-h-0 flex-1 flex-col">
          <div className="grid min-h-0 flex-1 lg:grid-cols-[54%_46%]">
            <div
              key={panel}
              className={cn(
                "min-w-0 overflow-y-auto p-5 pt-9 sm:px-10 lg:px-12",
                panel === "preview" && "hidden lg:block",
              )}
            >
              {panel !== "setup" && (
                <button
                  type="button"
                  className="mb-4 flex items-center gap-2 text-sm text-muted-foreground hover:text-primary"
                  onClick={() => {
                    setPicker(false);
                    setPanel("setup");
                  }}
                >
                  <ArrowLeft className="size-4" />
                  {t(base ? "editTitle" : "new")}
                </button>
              )}
              <DialogHeader className="mb-6 gap-1 text-left">
                <DialogTitle className="text-[clamp(22px,2.1vw,29px)] font-semibold tracking-tight">
                  {panel === "fields"
                    ? u("customize")
                    : panel === "search"
                      ? t("advanced")
                      : t(base ? "editTitle" : "new")}
                </DialogTitle>
                <DialogDescription>
                  {panel === "fields"
                    ? t("included")
                    : panel === "search"
                      ? u("searchHelp")
                      : base
                        ? t("editHint")
                        : u("intro")}
                </DialogDescription>
              </DialogHeader>
              {panel === "setup" && (
                <div className="grid min-w-0 gap-5 [&_input]:rounded-lg [&_textarea]:min-h-[72px] [&_textarea]:rounded-lg">
                  <div className="space-y-2">
                    <Label htmlFor="base-name">{t("name")}</Label>
                    <Input
                      id="base-name"
                      required
                      maxLength={100}
                      value={name}
                      placeholder={t("nameExample")}
                      onChange={(e) => setName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="base-description">{t("description")}</Label>
                    <Textarea
                      id="base-description"
                      rows={2}
                      maxLength={2000}
                      value={description}
                      placeholder={t("descriptionExample")}
                      onChange={(e) => setDescription(e.target.value)}
                    />
                  </div>

                  <CoverPicker value={cover} onChange={setCover} />
                  {!base && (
                    <fieldset>
                      <legend className="mb-2 text-sm font-medium">
                        {u("start")}
                      </legend>
                      <div className="grid grid-cols-3 gap-2 sm:gap-3">
                        {(
                          [
                            ["notes", AlignLeft],
                            ["documents", Files],
                            ["qa", MessagesSquare],
                          ] as const
                        ).map(([k, Icon]) => (
                          <button
                            key={k}
                            type="button"
                            disabled={
                              k === "documents" && !options?.filesEnabled
                            }
                            title={
                              k === "documents" && !options?.filesEnabled
                                ? t("noStorage")
                                : undefined
                            }
                            className="rounded-lg border p-2 text-left text-xs shadow-sm disabled:opacity-50 aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary sm:p-3 sm:text-sm"
                            aria-pressed={starting === k}
                            onClick={() => applyTemplate(k)}
                          >
                            <span className="flex flex-wrap items-center gap-1.5 font-medium">
                              <Icon className="size-4" />
                              {u(k)}
                              {k === starting && (
                                <Check className="ml-auto hidden size-4 rounded-full bg-primary p-0.5 text-primary-foreground sm:block" />
                              )}
                            </span>
                            <span className="mt-1 hidden text-xs text-muted-foreground sm:block">
                              {u(k + "Hint")}
                            </span>
                          </button>
                        ))}
                      </div>
                    </fieldset>
                  )}
                  <div className="mt-1 divide-y border-y">
                    <button
                      className="flex min-h-[60px] w-full items-center gap-2 text-left text-sm font-medium hover:text-primary"
                      type="button"
                      onClick={() => setPanel("fields")}
                    >
                      <Columns3 className="size-4" />
                      <span>{u("customize")}</span>
                      <span className="ml-auto text-[13px] font-normal text-muted-foreground">
                        {u("fieldCount", {
                          count: existing.length + fields.length + 3,
                        })}
                      </span>
                      <ChevronRight className="size-4" />
                    </button>
                    {!noModel && (
                      <button
                        className="flex min-h-[60px] w-full items-center gap-2 text-sm font-medium hover:text-primary"
                        type="button"
                        onClick={() => setPanel("search")}
                      >
                        <SlidersHorizontal className="size-4" />
                        <span>{t("advanced")}</span>
                        <span className="ml-auto flex items-center gap-1 text-xs text-emerald-700 dark:text-emerald-400">
                          {base ? (
                            t(`presets.${base.management!.chunker}`)
                          ) : model === options?.models[0] &&
                            queue === (options.defaultQueue ?? "") &&
                            chunker === options.chunkers[0] ? (
                            <>
                              <CheckCircle className="size-4" />
                              {u("auto")}
                            </>
                          ) : (
                            u("custom")
                          )}
                        </span>
                        <ChevronRight className="size-4" />
                      </button>
                    )}
                  </div>
                  <p className="flex gap-2 text-xs text-muted-foreground lg:hidden">
                    <Info className="size-4 shrink-0" />
                    {u(
                      [...existing, ...fields].some((f) => f.type === "file")
                        ? "filePrivacy"
                        : "privacy",
                    )}
                  </p>
                </div>
              )}
              {panel === "fields" && (
                <>
                  {base &&
                    existing
                      .filter((f) => f.name !== "content")
                      .map((f) => (
                        <div
                          key={f.name}
                          className="mt-2 flex justify-between gap-3 text-sm"
                        >
                          <span className="min-w-0 break-words">
                            {f.type === "file"
                              ? f.name.replace(/_s3key$/, "")
                              : f.name}
                            {f.enumValues && (
                              <span className="block text-xs text-muted-foreground">
                                {f.enumValues.join(", ")}
                              </span>
                            )}
                            {f.type === "file" && (
                              <span className="block text-xs text-muted-foreground">
                                {t(`fileKinds.${f.fileKind ?? "documents"}`)}
                              </span>
                            )}
                          </span>
                          <span className="shrink-0 text-muted-foreground">
                            {t(`types.${f.type}`)}
                            {f.index ? ` · ${t("indexed")}` : ""}
                          </span>
                        </div>
                      ))}
                  {fields.length > 0 && (
                    <p className="mt-3 text-xs text-muted-foreground">
                      {t("fieldFormat")}
                    </p>
                  )}
                  {fields.map((f, i) => (
                    <div
                      key={i}
                      className="mt-3 grid rounded-xl border p-3 shadow-sm grid-cols-[minmax(0,1fr)_auto] items-center gap-2 sm:grid-cols-[minmax(0,1fr)_10rem_auto]"
                    >
                      <Input
                        ref={(node) => {
                          if (
                            node &&
                            focusNewField.current &&
                            i === fields.length - 1
                          ) {
                            focusNewField.current = false;
                            node.focus();
                          }
                        }}
                        required
                        maxLength={30}
                        aria-label={t("fieldName", { n: i + 1 })}
                        placeholder={t("fieldExample")}
                        value={f.name}
                        onChange={(e) =>
                          changeField(i, {
                            name: e.target.value
                              .toLowerCase()
                              .replace(/\s+/g, "_"),
                          })
                        }
                      />
                      <div className="col-start-1 row-start-2 min-w-0 sm:col-start-2 sm:row-start-1">
                        <Choice
                          label={t("fieldType", { n: i + 1 })}
                          value={f.type}
                          items={types.map((type) => ({
                            value: type,
                            label: t(`types.${type}`),
                          }))}
                          onChange={(type) =>
                            changeField(i, {
                              type: type as FieldType,
                              index: false,
                            })
                          }
                        />
                      </div>
                      <Button
                        variant="ghost"
                        size="icon"
                        type="button"
                        aria-label={t("remove", { n: i + 1 })}
                        onClick={() =>
                          setFields(fields.filter((_, j) => i !== j))
                        }
                      >
                        <Trash2
                          className="size-4 text-muted-foreground"
                          aria-hidden="true"
                        />
                      </Button>
                      {f.type === "enum" && (
                        <div className="col-span-full space-y-1">
                          <Label htmlFor={`choices-${i}`}>{t("choices")}</Label>
                          <Input
                            id={`choices-${i}`}
                            required
                            value={f.choices ?? ""}
                            placeholder={t("choicesExample")}
                            onChange={(e) =>
                              changeField(i, { choices: e.target.value })
                            }
                          />
                          <p className="text-xs text-muted-foreground">
                            {t("choicesHint")}
                          </p>
                        </div>
                      )}
                      {f.type === "file" && (
                        <div className="col-span-full min-w-0 space-y-1">
                          {options?.filesEnabled ? (
                            <>
                              <span className="text-sm">{t("files")}</span>
                              <Choice
                                value={f.fileKind ?? "documents"}
                                label={t("files")}
                                items={fileKinds.map((value) => ({
                                  value,
                                  label: t(`fileKinds.${value}`),
                                }))}
                                onChange={(value) =>
                                  changeField(i, {
                                    fileKind: value as Field["fileKind"],
                                  })
                                }
                              />
                              <p className="text-xs text-muted-foreground">
                                {t("fileHint")}
                              </p>
                            </>
                          ) : (
                            <p
                              role="alert"
                              className="text-xs text-destructive"
                            >
                              {t("noStorage")}
                            </p>
                          )}
                        </div>
                      )}
                      {[
                        "shortText",
                        "number",
                        "decimal",
                        "boolean",
                        "enum",
                        "date",
                        "uuid",
                      ].includes(f.type) && (
                        <Label className="col-span-full flex items-center gap-2 text-muted-foreground">
                          <Checkbox
                            checked={f.index}
                            onCheckedChange={(checked) =>
                              changeField(i, { index: checked === true })
                            }
                          />
                          {t("index")}
                        </Label>
                      )}
                    </div>
                  ))}

                  <Button
                    type="button"
                    className="mt-4 gap-1 rounded-lg"
                    variant="outline"
                    aria-expanded={picker}
                    disabled={existing.length + fields.length >= 32}
                    onClick={() => setPicker(!picker)}
                  >
                    <Plus className="size-4" />
                    {t("addField")}
                  </Button>
                  {picker && (
                    <div
                      ref={(el) => el?.scrollIntoView?.({ block: "nearest" })}
                      className="mt-2 grid gap-2 rounded-xl border bg-background p-3 shadow-lg sm:grid-cols-3"
                    >
                      {(
                        [
                          [
                            "writing",
                            [
                              ["text", Type],
                              ["shortText", Minus],
                              ["longText", AlignLeft],
                              ["markdown", Heading],
                              ["code", Code],
                            ],
                          ],
                          [
                            "values",
                            [
                              ["number", Hash],
                              ["decimal", Binary],
                              ["boolean", ToggleLeft],
                              ["date", Calendar],
                            ],
                          ],
                          [
                            "data",
                            [
                              ["file", Paperclip],
                              ["enum", ListChecks],
                              ["json", Braces],
                              ["uuid", Fingerprint],
                            ],
                          ],
                        ] as const
                      ).map(([group, items]) => (
                        <div key={group}>
                          <p className="mb-1 px-2 text-xs text-muted-foreground">
                            {u(group)}
                          </p>
                          <div className="grid grid-cols-2 sm:block">
                            {items.map(
                              ([type, Icon]: readonly [
                                FieldType,
                                typeof Type,
                              ]) => (
                                <button
                                  key={type}
                                  className="flex min-h-10 w-full items-center gap-2 rounded-md px-2 text-sm hover:bg-primary/10 hover:text-primary"
                                  type="button"
                                  onClick={() => {
                                    focusNewField.current = true;
                                    setFields([
                                      ...fields,
                                      { type, name: "", index: false },
                                    ]);
                                    setError("");
                                    setPicker(false);
                                  }}
                                >
                                  <Icon
                                    className={cn(
                                      "size-4",
                                      group === "writing"
                                        ? "text-primary"
                                        : group === "values"
                                          ? "text-teal-600"
                                          : "text-orange-600",
                                    )}
                                  />
                                  {t(`types.${type}`)}
                                </button>
                              ),
                            )}
                          </div>
                        </div>
                      ))}
                    </div>
                  )}
                </>
              )}
              {panel === "search" && (
                <>
                  {!base && options && (
                    <button
                      type="button"
                      className="text-sm text-primary"
                      onClick={() => {
                        setModel(options.models[0]);
                        setQueue(options.defaultQueue ?? "");
                        setChunker(options.chunkers[0]);
                      }}
                    >
                      {u("reset")}
                    </button>
                  )}
                  {base ? (
                    <div className="mt-3 space-y-2 break-words text-sm text-muted-foreground">
                      <p>
                        {base.embedder?.model ?? t("noModel")} ·{" "}
                        {base.embedder?.queue ?? t("inline")} ·{" "}
                        {t(`presets.${base.management!.chunker}`)}
                      </p>
                      <p>{t("pipeline")}</p>
                    </div>
                  ) : (
                    options && (
                      <div className="mt-4 grid min-w-0 gap-4">
                        <div className="min-w-0 space-y-2">
                          <span className="text-sm">{t("model")}</span>
                          <Choice
                            label={t("model")}
                            value={model}
                            onChange={setModel}
                            items={options.models.map((value) => ({
                              value,
                              label: value,
                            }))}
                          />
                        </div>
                        <div className="min-w-0 space-y-2">
                          <span className="text-sm">{t("queue")}</span>
                          <Choice
                            label={t("queue")}
                            value={queue || "-"}
                            onChange={(q) => setQueue(q === "-" ? "" : q)}
                            items={[
                              { value: "-", label: t("inline") },
                              ...options.queues.map((value) => ({
                                value,
                                label: value,
                              })),
                            ]}
                          />
                        </div>
                        <div className="min-w-0 space-y-2">
                          <span className="text-sm">{t("chunker")}</span>
                          <div className="grid gap-3 sm:grid-cols-2">
                            {options.chunkers.map((c) => (
                              <button
                                type="button"
                                className="rounded-lg border p-4 text-left text-sm aria-pressed:border-primary aria-pressed:bg-primary/5 aria-pressed:text-primary"
                                key={c}
                                aria-pressed={chunker === c}
                                onClick={() => setChunker(c)}
                              >
                                <span className="flex items-center gap-2 font-medium">
                                  <span
                                    className={cn(
                                      "size-4 rounded-full border",
                                      chunker === c &&
                                        "border-[5px] border-primary",
                                    )}
                                  />
                                  {t(`presets.${c}`)}
                                </span>
                                <p className="mt-1 text-[13px] text-muted-foreground">
                                  {u(c)}
                                </p>
                              </button>
                            ))}
                          </div>
                          <p className="text-xs text-muted-foreground">
                            {t("chunkerHint")}
                          </p>
                        </div>
                      </div>
                    )
                  )}
                </>
              )}
            </div>
            <div
              className={cn(
                styles.preview,
                "min-w-0 overflow-y-auto border-l px-5 lg:flex lg:flex-col lg:px-9",
                panel !== "preview" && "hidden",
              )}
            >
              <BasePreview
                fields={[...existing, ...fields]}
                cover={cover}
                name={name}
                split={
                  panel === "search"
                    ? (base?.management?.chunker ?? chunker)
                    : undefined
                }
              />
            </div>
          </div>
          {(error || noModel) && (
            <p
              role="alert"
              className="px-5 py-2 text-sm text-destructive sm:px-10"
            >
              {noModel ? t("noModel") : error}
            </p>
          )}
          <DialogFooter className="flex-row items-center justify-end gap-2 border-t px-4 py-4 sm:px-10">
            <div className="mr-auto hidden items-center gap-2 text-[13px] text-muted-foreground lg:flex">
              <Info className="size-4" />
              {panel === "fields"
                ? u("fixed")
                : panel === "search"
                  ? u("scope")
                  : base
                    ? t("editHint")
                    : u("required")}
            </div>
            {panel === "setup" ? (
              <>
                <Button
                  type="button"
                  variant="outline"
                  className="mr-auto gap-1 lg:hidden"
                  onClick={() => setPanel("preview")}
                >
                  <Eye className="size-4" />
                  {u("view")}
                </Button>
                <Button
                  type="button"
                  className="hidden lg:inline-flex"
                  variant="ghost"
                  disabled={loading}
                  onClick={close}
                >
                  {t("cancel")}
                </Button>
                <Button
                  type="submit"
                  className="rounded-lg"
                  disabled={
                    !name.trim() ||
                    loading ||
                    noModel ||
                    noStorage ||
                    existing.length + fields.length > 32
                  }
                >
                  {loading ? t("saving") : base ? t("save") : t("create")}
                </Button>
              </>
            ) : (
              <Button
                type="button"
                className="rounded-lg"
                onClick={(e) => {
                  e.preventDefault();
                  setPanel("setup");
                  setPicker(false);
                }}
              >
                {u("done")}
              </Button>
            )}
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  );
}
