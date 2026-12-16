"use client";

import { ApolloError, useMutation, useQuery } from "@apollo/client";
import { ChevronDown, Lock, Plus, Loader2, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { CREATE_MEMORY_POOL, MEMORY_POOL_OPTIONS } from "../queries";
import { PoolArt } from "./pool-art";

type Options = {
  models: string[];
  queues: string[];
  defaultQueue: string | null;
  types: string[];
};

export function CreatePool({
  onClose,
  onCreated,
}: {
  onClose: () => void;
  onCreated: (pool: { id: string; name: string }) => void;
}) {
  const t = useTranslations("memory.pools");
  const { data, error, loading, refetch } = useQuery<{
    memoryPoolOptions: Options | null;
  }>(MEMORY_POOL_OPTIONS, { fetchPolicy: "network-only" });
  const [create, { loading: saving }] = useMutation<{
    createMemoryPool: string;
  }>(CREATE_MEMORY_POOL);
  const options = data?.memoryPoolOptions;
  const [name, setName] = React.useState("");
  const [description, setDescription] = React.useState("");
  const [model, setModel] = React.useState<string>();
  const [queue, setQueue] = React.useState<string>();
  const [types, setTypes] = React.useState<string[]>();
  const [custom, setCustom] = React.useState("");
  const [failure, setFailure] = React.useState("");
  const categories = types ?? options?.types ?? [];
  const candidate = custom.trim().toUpperCase().replace(/\s+/g, "_");
  const valid =
    /^[A-Z][A-Z0-9_]{0,62}$/.test(candidate) &&
    !categories.includes(candidate) &&
    categories.length < 100;
  const ready =
    !!name.trim() &&
    options?.models.length &&
    (valid || (!!categories.length && !candidate));
  const add = () => {
    if (!valid) return;
    setTypes([...categories, candidate]);
    setCustom("");
  };
  const submit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!ready || saving) return;
    setFailure("");
    try {
      const result = await create({
        variables: {
          input: {
            name: name.trim(),
            description: description.trim(),
            ...(model && { model }),
            ...(queue !== undefined && { queue: queue || null }),
            ...(valid
              ? { types: [...categories, candidate] }
              : types && { types }),
          },
        },
      });
      if (!result.data?.createMemoryPool) throw new Error();
      onCreated({ id: result.data.createMemoryPool, name: name.trim() });
    } catch (error) {
      const code =
        error instanceof ApolloError
          ? error.graphQLErrors[0]?.extensions?.code
          : undefined;
      setFailure(
        t(
          code === "KNOWLEDGE_BASE_NAME_TAKEN"
            ? "duplicate"
            : code === "KNOWLEDGE_BASE_FIELD_INVALID"
              ? "invalidCategory"
              : "createFailed",
        ),
      );
    }
  };
  return (
    <Dialog
      open
      onOpenChange={(v) => {
        if (!v && !saving) onClose();
      }}
    >
      <DialogContent className="w-[calc(100%-2rem)] max-w-[540px] gap-0 overflow-hidden rounded-xl p-0">
        <form onSubmit={submit} className="flex max-h-[90dvh] flex-col">
          <div className="relative shrink-0 overflow-hidden border-b bg-muted/40 px-6 py-5">
            <div
              className="absolute -right-1 top-1/2 h-28 w-[30%] -translate-y-1/2 opacity-80 [mask-image:linear-gradient(to_right,transparent,black_20%,black_82%,transparent)]"
              aria-hidden
            >
              <PoolArt name={name || "Memory"} />
            </div>
            <div className="relative w-[70%]">
              <DialogTitle className="text-xl">{t("new")}</DialogTitle>
              <DialogDescription className="mt-1.5 text-[13px]">
                {t("createIntro")}
              </DialogDescription>
            </div>
          </div>
          <div className="space-y-5 overflow-y-auto p-6">
            {loading && !data ? (
              <p role="status">{t("loading")}</p>
            ) : error || !options ? (
              <div className="space-y-3 text-sm" role="alert">
                <p>{t("unavailable")}</p>
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => void refetch()}
                >
                  {t("retry")}
                </Button>
              </div>
            ) : !options.models.length ? (
              <p role="alert" className="text-sm">
                {t("noModels")}
              </p>
            ) : (
              <>
                <div className="space-y-2">
                  <Label htmlFor="pool-name">{t("name")}</Label>
                  <Input
                    id="pool-name"
                    required
                    autoFocus
                    maxLength={100}
                    disabled={saving}
                    value={name}
                    onChange={(e) => {
                      setName(e.target.value);
                      setFailure("");
                    }}
                    placeholder={t("nameExample")}
                  />
                </div>
                <div className="space-y-2">
                  <Label htmlFor="pool-description">{t("description")}</Label>
                  <Textarea
                    id="pool-description"
                    rows={2}
                    className="min-h-16 resize-y"
                    maxLength={2000}
                    disabled={saving}
                    value={description}
                    onChange={(e) => setDescription(e.target.value)}
                    placeholder={t("descriptionExample")}
                  />
                </div>
                <div className="flex gap-2.5 rounded-lg bg-muted/60 p-3 text-[13px]">
                  <Lock className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
                  <div>
                    <p className="font-medium">{t("private")}</p>
                    <p className="mt-0.5 text-muted-foreground">
                      {t("privateHelp")}
                    </p>
                  </div>
                </div>
                <details className="group">
                  <summary className="flex cursor-pointer list-none items-center gap-2 text-sm font-medium [&::-webkit-details-marker]:hidden">
                    {t("advanced")}
                    <ChevronDown className="size-4 group-open:rotate-180" />
                  </summary>
                  <div className="mt-4 space-y-4">
                    <div>
                      <Label htmlFor="pool-type">{t("categories")}</Label>
                      <p className="mb-2 mt-1 text-xs text-muted-foreground">
                        {t("categoriesHelp")}
                      </p>
                      <div className="mb-2 flex flex-wrap gap-1.5">
                        {categories.map((type) => (
                          <button
                            type="button"
                            key={type}
                            disabled={saving}
                            onClick={() =>
                              setTypes(categories.filter((x) => x !== type))
                            }
                            aria-label={t("removeType", { type })}
                            className="inline-flex max-w-full items-center gap-1 rounded-md bg-muted px-2 py-1 text-xs"
                          >
                            <span className="truncate">{type}</span>
                            <X className="size-3 shrink-0" />
                          </button>
                        ))}
                      </div>
                      <div className="flex gap-2">
                        <Input
                          id="pool-type"
                          placeholder={t("typeExample")}
                          maxLength={63}
                          value={custom}
                          disabled={saving}
                          onChange={(e) => setCustom(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === "Enter") {
                              e.preventDefault();
                              add();
                            }
                          }}
                        />
                        <Button
                          type="button"
                          variant="outline"
                          disabled={!valid || saving}
                          onClick={add}
                        >
                          <Plus className="mr-1 size-4" />
                          {t("add")}
                        </Button>
                      </div>
                      {candidate && !valid && (
                        <p className="mt-2 text-xs text-destructive">
                          {t("invalidCategory")}
                        </p>
                      )}
                      {!categories.length && !valid && (
                        <p className="mt-2 text-xs text-destructive">
                          {t("oneType")}
                        </p>
                      )}
                    </div>
                    <div className="grid gap-3 sm:grid-cols-2">
                      <label className="block min-w-0 text-sm">
                        {t("model")}
                        <select
                          className="mt-2 h-10 w-full rounded-md border bg-background px-2"
                          disabled={saving}
                          value={model ?? options.models[0]}
                          onChange={(e) => setModel(e.target.value)}
                        >
                          {options.models.map((m) => (
                            <option key={m}>{m}</option>
                          ))}
                        </select>
                      </label>
                      <label className="block min-w-0 text-sm">
                        {t("queue")}
                        <select
                          className="mt-2 h-10 w-full rounded-md border bg-background px-2"
                          disabled={saving}
                          value={queue ?? options.defaultQueue ?? ""}
                          onChange={(e) => setQueue(e.target.value)}
                        >
                          <option value="">{t("inline")}</option>
                          {options.queues.map((q) => (
                            <option key={q}>{q}</option>
                          ))}
                        </select>
                      </label>
                    </div>
                  </div>
                </details>
              </>
            )}
          </div>
          <div className="shrink-0 border-t p-4">
            {failure && (
              <p role="alert" className="mb-3 text-sm text-destructive">
                {failure}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="ghost"
                disabled={saving}
                onClick={onClose}
              >
                {t("cancel")}
              </Button>
              <Button disabled={!ready || saving} type="submit">
                {saving && <Loader2 className="mr-2 size-4 animate-spin" />}
                {t(saving ? "creating" : "create")}
              </Button>
            </div>
          </div>
        </form>
      </DialogContent>
    </Dialog>
  );
}
