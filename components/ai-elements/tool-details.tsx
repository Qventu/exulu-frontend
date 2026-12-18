"use client";

import type { DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import { useMemo, useState } from "react";

import { ArrowUpRight } from "@/components/icons";
import { CopyButton } from "@/components/primitives/copy-button";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { cn } from "@/lib/utils";
import { Response } from "./response";

const record = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

// MCP bridges such as HubSpot wrap the tool's serialized reply in another
// { tool, result } object. Decode it for the preview only. JSON retains both
// the operation name and the original response.
export function getResultValue(output: unknown): unknown {
  const value = record(output) && "result" in output ? output.result : output;
  if (
    record(value) &&
    typeof value.tool === "string" &&
    typeof value.result === "string" &&
    /^\s*[\[{]/.test(value.result)
  ) {
    try {
      return JSON.parse(value.result);
    } catch {
      // Some tools return plain text that starts with a bracket.
    }
  }
  return value;
}

export function getResultItems(value: unknown): unknown[] | undefined {
  if (Array.isArray(value)) return value;
  if (record(value)) {
    for (const key of [
      "results",
      "items",
      "products",
      "search_results",
      "objects",
      "owners",
    ]) {
      if (Array.isArray(value[key])) return value[key];
    }
  }
}

const format = (value: unknown) =>
  typeof value === "string" ? value : JSON.stringify(value, null, 2);

const codeStyle =
  "whitespace-pre-wrap font-mono text-xs leading-5 tracking-normal [overflow-wrap:anywhere]";
const tabStyle =
  "[@container(max-width:300px)]:px-1.5 h-9 rounded-none border-b-2 border-transparent px-2 text-xs data-[state=active]:border-primary data-[state=active]:bg-transparent data-[state=active]:shadow-none";
const panelStyle =
  "mt-0 max-h-72 min-w-0 overflow-auto [@container(max-width:420px)]:max-h-[min(24rem,55dvh)] p-3 text-xs leading-5 [overflow-wrap:anywhere] focus-visible:ring-inset";

function isLink(
  row: Record<string, unknown>,
): row is { url: string; title: string; snippet?: string } {
  if (
    typeof row.title !== "string" ||
    !row.title ||
    typeof row.url !== "string"
  )
    return false;
  if (row.snippet !== undefined && typeof row.snippet !== "string")
    return false;
  try {
    const { protocol } = new URL(row.url);
    return protocol === "https:" || protocol === "http:";
  } catch {
    return false;
  }
}

// CRM objects repeat the title and system timestamps in every properties
// bag. Pick a consistent set of populated columns across the visible rows.
function crmRows(rows: Record<string, unknown>[]) {
  const fields = new Set<string>();
  const properties = rows.map((row) =>
    record(row.properties) ? row.properties : {},
  );
  // Search results carry displayName, direct object reads only carry properties.
  const names = properties.map((props, index) => {
    const contact = [props.firstname, props.lastname].filter(Boolean).join(" ");
    const candidates = [
      rows[index].displayName,
      props.name,
      props.dealname,
      contact,
      props.subject,
    ];
    return (
      candidates.find((s) => typeof s === "string" && s.trim()) ||
      rows[index].id
    );
  });
  for (const [index, props] of properties.entries()) {
    for (const [key, value] of Object.entries(props)) {
      if (
        value == null ||
        value === "" ||
        typeof value === "object" ||
        key === "name" ||
        value === names[index] ||
        /^(hs_object_id|(?:hs_)?(?:create|lastmodified)date)$/.test(key)
      )
        continue;
      fields.add(key);
    }
  }
  const preferred = [
    "email",
    "domain",
    "dealstage",
    "amount",
    "closedate",
    "phone",
  ];
  const columns = [
    ...new Set([...preferred.filter((key) => fields.has(key)), ...fields]),
  ].slice(0, 3);
  return rows.map((_, index) => ({
    name: names[index],
    ...Object.fromEntries(
      columns.map((key) => [key, properties[index][key] ?? "–"]),
    ),
  }));
}

function Records({ rows }: { rows: Record<string, unknown>[] }) {
  const t = useTranslations("chat.tool");
  if (rows.every(isLink)) {
    return (
      <ul className="divide-y">
        {rows.map(({ title, url, snippet }, index) => (
          <li key={index} className="py-2 first:pt-0 last:pb-0">
            <a
              href={url}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex items-center gap-1 font-medium hover:underline"
            >
              {title}
              <ArrowUpRight aria-hidden="true" className="size-3 shrink-0" />
            </a>
            <div className="text-muted-foreground">{new URL(url).hostname}</div>
            {snippet && <p className="mt-1 line-clamp-2">{snippet}</p>}
          </li>
        ))}
      </ul>
    );
  }
  const crm = rows.every(
    (row) =>
      record(row.properties) &&
      (typeof row.displayName === "string" ||
        (row.id != null && typeof row.archived === "boolean")),
  );
  const records: Record<string, unknown>[] = crm ? crmRows(rows) : rows;
  const fields = Array.from(
    new Set(records.flatMap((row) => Object.keys(row))),
  );
  if (!fields.length || fields.length > 8) {
    return <pre className={codeStyle}>{format(rows)}</pre>;
  }
  return (
    <table className="w-full text-left text-xs">
      {crm && (
        <caption className="caption-bottom pt-2 text-left text-muted-foreground">
          {t("allFields")}
        </caption>
      )}
      <thead className="[@container(max-width:420px)]:sr-only">
        <tr>
          {fields.map((field) => (
            <th
              key={field}
              scope="col"
              className="whitespace-nowrap pb-2 pr-4 font-medium capitalize text-muted-foreground last:pr-0"
            >
              {field.replaceAll("_", " ")}
            </th>
          ))}
        </tr>
      </thead>
      <tbody className="tabular-nums">
        {records.map((row, index) => (
          <tr
            key={index}
            className="border-t [@container(max-width:420px)]:grid [@container(max-width:420px)]:grid-cols-2 [@container(max-width:420px)]:first:border-0"
          >
            {fields.map((field) => (
              <td
                key={field}
                className="min-w-20 whitespace-pre-wrap py-2 pr-4 align-top last:pr-0 [@container(max-width:420px)]:min-w-0"
              >
                <span
                  aria-hidden="true"
                  className="hidden pb-1 capitalize text-muted-foreground [@container(max-width:420px)]:block"
                >
                  {field.replaceAll("_", " ")}
                </span>
                {Object.hasOwn(row, field) ? format(row[field]) : "–"}
              </td>
            ))}
          </tr>
        ))}
      </tbody>
    </table>
  );
}

function ResultPreview({ value, input }: { value: unknown; input: unknown }) {
  const t = useTranslations("chat.tool");
  const rows = getResultItems(value);

  if (record(value) && typeof value.stdout === "string") {
    return (
      <div className="space-y-2">
        {record(input) && typeof input.command === "string" && (
          <pre className={cn(codeStyle, "border-b pb-2")}>
            <span aria-hidden="true" className="select-none text-info">
              ${" "}
            </span>
            {input.command}
          </pre>
        )}
        {value.stdout && <pre className={codeStyle}>{value.stdout}</pre>}
        {typeof value.stderr === "string" && value.stderr && (
          <pre className={cn(codeStyle, "text-destructive")}>
            {value.stderr}
          </pre>
        )}
        {typeof value.exitCode === "number" && (
          <p
            className={
              value.exitCode === 0
                ? "text-muted-foreground"
                : "text-destructive"
            }
          >
            {t("exitCode", { code: value.exitCode })}
          </p>
        )}
      </div>
    );
  }
  if (
    rows?.length === 0 &&
    (Array.isArray(value) || (record(value) && value.total === 0))
  ) {
    return (
      <p className="text-muted-foreground">{t("results", { count: 0 })}</p>
    );
  }
  const sample = rows?.slice(0, 50);
  if (rows && sample?.length && sample.every(record)) {
    return (
      <>
        <Records rows={sample} />
        {rows.length > sample.length && (
          <p className="mt-2 text-muted-foreground">
            {t("sample", { shown: sample.length, count: rows.length })}
          </p>
        )}
      </>
    );
  }
  if (
    record(value) &&
    typeof value.content === "string" &&
    Object.keys(value).length === 1
  ) {
    return <pre className={codeStyle}>{value.content || t("empty")}</pre>;
  }
  if (
    record(value) &&
    Object.keys(value).length > 0 &&
    Object.keys(value).length <= 20
  ) {
    return (
      <dl className="grid grid-cols-[minmax(0,auto)_minmax(0,1fr)] gap-x-4 gap-y-1.5">
        {Object.entries(value).map(([field, item]) => (
          <div className="contents" key={field}>
            <dt className="max-w-32 text-muted-foreground">
              {field.replaceAll("_", " ")}
            </dt>
            <dd className="whitespace-pre-wrap">{format(item)}</dd>
          </div>
        ))}
      </dl>
    );
  }
  if (value === undefined || value === "") {
    return <p className="text-muted-foreground">{t("empty")}</p>;
  }
  if (typeof value === "string") return <Response chunked>{value}</Response>;
  return <pre className={codeStyle}>{format(value)}</pre>;
}

/** Mounted only while a call is open. JSON keeps the full envelope, including
 * metadata and any records outside the bounded preview. */
export function ToolDetails({
  part,
  value,
  pending,
}: {
  part: DynamicToolUIPart;
  value: unknown;
  pending: boolean;
}) {
  const t = useTranslations("chat.tool");
  const [view, setView] = useState("result");
  const { input } = part;
  const state = pending ? "input-available" : part.state;
  const output = pending ? undefined : part.output;
  const error = state === "output-error" || state === "output-denied";
  const message = error
    ? part.errorText || part.approval?.reason || t(`status.${state}`)
    : state !== "output-available"
      ? t(`status.${state}`)
      : undefined;
  const json = output !== null && typeof output === "object";
  const current =
    (view === "input" && input === undefined) || (view === "json" && !json)
      ? "result"
      : view;
  const text = useMemo(() => {
    if (current === "input") return format(input);
    if (current === "json") return format(output);
    if (message) return error ? message : undefined;
    if (
      record(value) &&
      typeof value.content === "string" &&
      Object.keys(value).length === 1
    )
      return value.content;
    return format(value);
  }, [current, error, input, message, output, value]);
  const copyLabel =
    current === "input"
      ? t("copyInput")
      : current === "json"
        ? t("copyJson")
        : t("copyResult");

  return (
    <Tabs
      value={current}
      onValueChange={setView}
      className="overflow-hidden rounded-md border bg-background"
    >
      <div className="flex items-center justify-between border-b bg-muted/40 px-1">
        <TabsList className="h-9 bg-transparent p-0" aria-label={t("details")}>
          <TabsTrigger className={tabStyle} value="result">
            {error ? t(`status.${state}`) : t("result")}
          </TabsTrigger>
          {input !== undefined && (
            <TabsTrigger className={tabStyle} value="input">
              {t("input")}
            </TabsTrigger>
          )}
          {json && (
            <TabsTrigger className={tabStyle} value="json">
              {t("json")}
            </TabsTrigger>
          )}
        </TabsList>
        {text && (
          <CopyButton
            key={current}
            className="size-8 text-muted-foreground"
            value={text}
            label={copyLabel}
            title={copyLabel}
          />
        )}
      </div>
      <TabsContent value="result" className={panelStyle}>
        {message ? (
          <p
            className={cn(
              "whitespace-pre-wrap text-muted-foreground",
              error && "text-destructive",
            )}
          >
            {message}
          </p>
        ) : (
          <ResultPreview input={input} value={value} />
        )}
      </TabsContent>
      {input !== undefined && (
        <TabsContent value="input" className={panelStyle}>
          <pre className={codeStyle}>{text}</pre>
        </TabsContent>
      )}
      {json && (
        <TabsContent value="json" className={panelStyle}>
          <pre className={codeStyle}>{text}</pre>
        </TabsContent>
      )}
    </Tabs>
  );
}
