"use client";

import type { ColumnDef } from "@tanstack/react-table";
import {
  flexRender,
  getCoreRowModel,
  useReactTable,
} from "@tanstack/react-table";
import { Paperclip, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import {
  Tooltip,
  TooltipContent,
  TooltipProvider,
  TooltipTrigger,
} from "@/components/ui/tooltip";
import type {
  BatchAccess,
  CellError,
  ImportField,
  ImportRow,
  RowRunState,
} from "@/lib/import/types";
import { cn } from "@/lib/utils";

import { MODE_LABEL_KEY } from "../item-access-section";

const UNSET = "__unset__";

/** Resolve a lib-level error code to the translated message. */
export function translateCellError(
  t: (key: string, params?: Record<string, string>) => string,
  error: CellError,
): string {
  return t(`workspace.import.errors.${error.code}`, error.params);
}

export interface StepReviewGridProps {
  fields: ImportField[];
  displayFields: ImportField[];
  rows: ImportRow[];
  running: boolean;
  /** Run finished — rows never queued (invalid) show a Skipped badge. */
  finished: boolean;
  rowStates: Record<string, { state: RowRunState; error?: string }>;
  /**
   * Batch rights mode from the footer control — shown read-only per row as
   * a visual cue that the setting applies to every created item.
   */
  batchAccessMode: BatchAccess["rights_mode"];
  /**
   * Server mode: the rows are a SAMPLE of the uploaded file, and the worker
   * reads that file — not this grid. Editing a cell here would be thrown
   * away silently, so cells render as text and the per-row actions (remove,
   * access echo, run state) are gone.
   */
  readOnly?: boolean;
  onCellChange: (rowKey: string, fieldName: string, raw: string) => void;
  onKeyCellBlur: () => void;
  onRemoveRow: (rowKey: string) => void;
}

function StatusBadge({
  label,
  tone,
  title,
}: {
  label: string;
  tone: "create" | "update" | "error" | "muted" | "done" | "failed";
  title?: string;
}) {
  const classes = {
    create: "bg-secondary text-secondary-foreground",
    update: "border border-input text-foreground",
    error: "bg-destructive/10 text-destructive",
    muted: "bg-muted text-muted-foreground",
    done: "bg-secondary text-secondary-foreground",
    failed: "bg-destructive/10 text-destructive",
  }[tone];
  const badge = (
    <span
      className={cn(
        "inline-flex items-center whitespace-nowrap rounded-full px-2 py-0.5 text-xs font-medium",
        classes,
      )}
    >
      {label}
    </span>
  );
  if (!title) return badge;
  return (
    <Tooltip>
      <TooltipTrigger asChild>{badge}</TooltipTrigger>
      <TooltipContent>{title}</TooltipContent>
    </Tooltip>
  );
}

/** Server mode's cell: the sampled text, plus its validation error. */
function ReadOnlyCell({
  field,
  row,
  t,
}: {
  field: ImportField;
  row: ImportRow;
  t: ReturnType<typeof useTranslations>;
}) {
  const cell = row.cells[field.name];
  const errorTitle = cell?.error
    ? translateCellError(t, cell.error)
    : undefined;
  const raw = cell?.raw ?? "";
  return (
    <div className="flex flex-col gap-1">
      <span
        className={cn(
          "block max-w-64 truncate text-sm",
          cell?.error && "text-destructive",
        )}
      >
        {raw.trim() === "" ? t("workspace.import.review.emptyCell") : raw}
      </span>
      {errorTitle && <p className="text-xs text-destructive">{errorTitle}</p>}
    </div>
  );
}

function CellEditor({
  field,
  row,
  disabled,
  onCellChange,
  onKeyCellBlur,
  t,
}: {
  field: ImportField;
  row: ImportRow;
  disabled: boolean;
  onCellChange: StepReviewGridProps["onCellChange"];
  onKeyCellBlur: () => void;
  t: ReturnType<typeof useTranslations>;
}) {
  const cell = row.cells[field.name];
  const errorTitle = cell?.error
    ? translateCellError(t, cell.error)
    : undefined;
  const isKeyField = field.name === "id" || field.name === "external_id";

  if (field.type === "file") {
    if (cell?.file) {
      return (
        <div className="flex flex-col gap-1">
          <span
            className={cn(
              "inline-flex max-w-44 items-center gap-1 truncate rounded-md border border-input px-2 py-0.5 text-xs",
              cell?.error && "border-destructive text-destructive",
            )}
          >
            <Paperclip aria-hidden="true" className="size-3 shrink-0" />
            <span className="truncate">{cell.file.name}</span>
          </span>
          {errorTitle && (
            <p className="text-xs text-destructive">{errorTitle}</p>
          )}
        </div>
      );
    }
    // CSV flow: the cell holds a storage URL/key — editable text.
    return (
      <div className="flex flex-col gap-1">
        <Input
          disabled={disabled}
          value={cell?.raw ?? ""}
          onChange={(e) => onCellChange(row.key, field.name, e.target.value)}
          onBlur={onKeyCellBlur}
          aria-invalid={Boolean(cell?.error)}
          placeholder={t("workspace.import.review.filePlaceholder")}
          className={cn(
            "h-8 min-w-36 text-sm",
            cell?.error && "border-destructive",
          )}
          type="text"
        />
        {errorTitle && <p className="text-xs text-destructive">{errorTitle}</p>}
      </div>
    );
  }

  if (field.type === "boolean") {
    const current =
      cell?.value === true ? "true" : cell?.value === false ? "false" : UNSET;
    return (
      <div className="flex flex-col gap-1">
        <Select
          disabled={disabled}
          value={current}
          onValueChange={(v) =>
            onCellChange(row.key, field.name, v === UNSET ? "" : v)
          }
        >
          <SelectTrigger
            aria-invalid={Boolean(cell?.error)}
            className={cn("h-8 w-24", cell?.error && "border-destructive")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>
              {t("workspace.import.review.emptyCell")}
            </SelectItem>
            <SelectItem value="true">true</SelectItem>
            <SelectItem value="false">false</SelectItem>
          </SelectContent>
        </Select>
        {errorTitle && <p className="text-xs text-destructive">{errorTitle}</p>}
      </div>
    );
  }

  if (field.type === "enum") {
    const current =
      typeof cell?.value === "string" && cell.value !== "" ? cell.value : UNSET;
    return (
      <div className="flex flex-col gap-1">
        <Select
          disabled={disabled}
          value={current}
          onValueChange={(v) =>
            onCellChange(row.key, field.name, v === UNSET ? "" : v)
          }
        >
          <SelectTrigger
            aria-invalid={Boolean(cell?.error)}
            className={cn("h-8 w-36", cell?.error && "border-destructive")}
          >
            <SelectValue />
          </SelectTrigger>
          <SelectContent>
            <SelectItem value={UNSET}>
              {t("workspace.import.review.emptyCell")}
            </SelectItem>
            {(field.enumValues ?? []).map((v) => (
              <SelectItem key={v} value={v}>
                {v}
              </SelectItem>
            ))}
          </SelectContent>
        </Select>
        {errorTitle && <p className="text-xs text-destructive">{errorTitle}</p>}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-1">
      <Input
        disabled={disabled}
        value={cell?.raw ?? ""}
        onChange={(e) => onCellChange(row.key, field.name, e.target.value)}
        onBlur={isKeyField ? onKeyCellBlur : undefined}
        aria-invalid={Boolean(cell?.error)}
        className={cn(
          "h-8 min-w-28 text-sm",
          cell?.error && "border-destructive",
        )}
        type="text"
        inputMode={
          field.type === "number" || field.type === "decimal" ? "decimal" : undefined
        }
      />
      {errorTitle && <p className="text-xs text-destructive">{errorTitle}</p>}
    </div>
  );
}

export function StepReviewGrid({
  fields,
  displayFields,
  rows,
  running,
  finished,
  rowStates,
  batchAccessMode,
  readOnly = false,
  onCellChange,
  onKeyCellBlur,
  onRemoveRow,
}: StepReviewGridProps) {
  const t = useTranslations("knowledge");

  const statusFor = (row: ImportRow): React.ReactNode => {
    if (readOnly) {
      // A sampled row has no run state and no create/update verdict yet —
      // the worker classifies it. Only its validation outcome is known.
      const invalid =
        row.error || Object.values(row.cells).some((c) => c.error);
      if (!invalid) return null;
      return (
        <StatusBadge
          label={t("workspace.import.review.statusError")}
          tone="error"
          title={row.error ? translateCellError(t, row.error) : undefined}
        />
      );
    }
    const runState = rowStates[row.key]?.state ?? row.runState;
    if (running || runState === "done" || runState === "failed") {
      const tone =
        runState === "done"
          ? "done"
          : runState === "failed"
            ? "failed"
            : "muted";
      const labelKey = {
        pending: "statePending",
        uploading: "stateUploading",
        saving: "stateSaving",
        done: "stateDone",
        failed: "stateFailed",
      }[runState];
      return (
        <StatusBadge
          label={t(`workspace.import.run.${labelKey}`)}
          tone={tone}
          title={rowStates[row.key]?.error ?? row.runError}
        />
      );
    }
    if (finished && runState === "pending") {
      const invalid =
        row.error || Object.values(row.cells).some((c) => c.error);
      if (invalid) {
        return (
          <StatusBadge
            label={t("workspace.import.run.stateSkipped")}
            tone="muted"
          />
        );
      }
    }
    if (row.error) {
      return (
        <StatusBadge
          label={t("workspace.import.review.statusError")}
          tone="error"
          title={translateCellError(t, row.error)}
        />
      );
    }
    return row.action === "update" ? (
      <StatusBadge
        label={t("workspace.import.review.statusUpdate")}
        tone="update"
      />
    ) : (
      <StatusBadge
        label={t("workspace.import.review.statusCreate")}
        tone="create"
      />
    );
  };

  const columns = React.useMemo<ColumnDef<ImportRow>[]>(() => {
    const status: ColumnDef<ImportRow> = {
      id: "__status",
      header: "",
      cell: ({ row }) => statusFor(row.original),
    };
    // Read-only per-row echo of the footer's batch access setting; update
    // rows keep their existing access, so they show an em dash instead.
    const access: ColumnDef<ImportRow> = {
      id: "__access",
      header: t("workspace.import.review.accessColumn"),
      cell: ({ row }) =>
        row.original.action === "update" ? (
          <Tooltip>
            <TooltipTrigger asChild>
              <span className="flex h-8 items-center text-sm text-muted-foreground">
                {t("workspace.import.review.emptyCell")}
              </span>
            </TooltipTrigger>
            <TooltipContent>
              {t("workspace.import.review.accessKept")}
            </TooltipContent>
          </Tooltip>
        ) : (
          <span className="flex h-8 items-center whitespace-nowrap text-sm text-muted-foreground">
            {t(MODE_LABEL_KEY[batchAccessMode] ?? "workspace.access.modePrivate")}
          </span>
        ),
    };
    const fieldColumns = displayFields.map<ColumnDef<ImportRow>>((field) => ({
      id: field.name,
      header: field.label + (field.required ? " *" : ""),
      cell: ({ row }) =>
        readOnly ? (
          <ReadOnlyCell field={field} row={row.original} t={t} />
        ) : (
          <CellEditor
            field={field}
            row={row.original}
            disabled={running}
            onCellChange={onCellChange}
            onKeyCellBlur={onKeyCellBlur}
            t={t}
          />
        ),
    }));
    const remove: ColumnDef<ImportRow> = {
      id: "__remove",
      header: "",
      cell: ({ row }) => (
        <Button
          type="button"
          variant="ghost"
          size="icon"
          disabled={running}
          onClick={() => onRemoveRow(row.original.key)}
        >
          <X aria-hidden="true" className="size-4" />
          <span className="sr-only">
            {t("workspace.import.review.removeRow")}
          </span>
        </Button>
      ),
    };
    if (readOnly) return [status, ...fieldColumns];
    return [status, access, ...fieldColumns, remove];
    // statusFor closes over rows/rowStates/running/finished — recompute with them.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [
    displayFields,
    running,
    finished,
    rowStates,
    batchAccessMode,
    readOnly,
    onCellChange,
    onKeyCellBlur,
    onRemoveRow,
    t,
  ]);

  const table = useReactTable({
    data: rows,
    columns,
    getCoreRowModel: getCoreRowModel(),
    getRowId: (row) => row.key,
  });

  return (
    <TooltipProvider delayDuration={300}>
      <div className="min-h-0 flex-1 overflow-auto rounded-md border border-input">
        <Table>
          <TableHeader>
            {table.getHeaderGroups().map((headerGroup) => (
              <TableRow key={headerGroup.id}>
                {headerGroup.headers.map((header) => (
                  <TableHead key={header.id} className="whitespace-nowrap">
                    {flexRender(
                      header.column.columnDef.header,
                      header.getContext(),
                    )}
                  </TableHead>
                ))}
              </TableRow>
            ))}
          </TableHeader>
          <TableBody>
            {table.getRowModel().rows.map((row) => (
              <TableRow key={row.id}>
                {row.getVisibleCells().map((cell) => (
                  <TableCell key={cell.id} className="py-1.5 align-top">
                    {flexRender(cell.column.columnDef.cell, cell.getContext())}
                  </TableCell>
                ))}
              </TableRow>
            ))}
          </TableBody>
        </Table>
      </div>
    </TooltipProvider>
  );
}
