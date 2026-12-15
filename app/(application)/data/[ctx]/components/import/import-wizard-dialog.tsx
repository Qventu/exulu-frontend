"use client";

import { useApolloClient } from "@apollo/client";
import { CheckCircle2, Lock } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { RBACControl } from "@/components/rbac";
import { ConfigContext } from "@/components/shell/config-context";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import {
  Popover,
  PopoverContent,
  PopoverTrigger,
} from "@/components/ui/popover";
import { Progress } from "@/components/ui/progress";
import { filesApi } from "@/lib/api/files";
import { GET_IMPORT_JOBS, importJobFilters } from "@/lib/api/imports";
import { coerceValue } from "@/lib/import/coerce";
import { fileFields, importableFields } from "@/lib/import/fields";
import type { ImportJobView } from "@/lib/import/job-view";
import { errorReportFileName, toImportJobView } from "@/lib/import/job-view";
import { autoMapColumns } from "@/lib/import/map-columns";
import type { ColumnMapping } from "@/lib/import/map-columns";
import type { ImportMode } from "@/lib/import/mode";
import {
  IMPORT_SAMPLE_ROWS,
  decideImportMode,
  serverImportAvailable,
} from "@/lib/import/mode";
import { classifyRows } from "@/lib/import/resolve-targets";
import type { ExistingRefs } from "@/lib/import/resolve-targets";
import { retryMapping } from "@/lib/import/retry";
import {
  rowIsValid,
  rowsFromCsv,
  rowsFromFiles,
  validateRow,
} from "@/lib/import/rows";
import { buildErrorReportCsv } from "@/lib/import/template";
import {
  applyMissingFileErrors,
  fileKeysOf,
  findMissingFileKeys,
} from "@/lib/import/verify-files";
import type {
  BatchAccess,
  ImportCsvSource,
  ImportRow,
} from "@/lib/import/types";
import type { Context } from "@/types/models/context";

import {
  GET_ITEMS,
  GET_ITEMS_BY_EXTERNAL_IDS,
  GET_ITEMS_BY_IDS,
  PAGINATION_POSTFIX,
} from "../../../queries";

import { MODE_LABEL_KEY } from "../item-access-section";

import { StepAddData } from "./step-add-data";
import { StepMapColumns } from "./step-map-columns";
import { StepReviewGrid, translateCellError } from "./step-review-grid";
import { StepRunServer } from "./step-run-server";
import { useImportRunner } from "./use-import-runner";
import { useServerImport } from "./use-server-import";

type WizardStep = "add" | "map" | "review" | "run";

export interface ImportWizardDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
  context: Context;
  /** Fired after a run that created or updated at least one item. */
  onImported?: () => void;
  /**
   * Set when the dialog was opened from the Pipeline tab's Imports card
   * Retry action: skips the wizard steps entirely and retries that job's
   * failed rows immediately, landing on the run step. The owner
   * (workspace-shell.tsx) clears this in its `onOpenChange`.
   */
  retryJob?: ImportJobView | null;
}

export function ImportWizardDialog({
  open,
  onOpenChange,
  context,
  onImported,
  retryJob,
}: ImportWizardDialogProps) {
  const t = useTranslations("knowledge");
  const client = useApolloClient();
  const config = React.useContext(ConfigContext);
  const serverAvailable = serverImportAvailable(config);
  const fields = React.useMemo(() => importableFields(context), [context]);
  const fileTargets = React.useMemo(() => fileFields(fields), [fields]);

  const [step, setStep] = React.useState<WizardStep>("add");
  const [classifying, setClassifying] = React.useState(false);
  const [verifying, setVerifying] = React.useState(false);
  const [files, setFiles] = React.useState<File[]>([]);
  const [csv, setCsv] = React.useState<ImportCsvSource | null>(null);
  // Read by the running-import probe below when its query resolves, which can
  // be long after it was issued — state captured in that closure would be
  // whatever the wizard looked like on open.
  const stepRef = React.useRef(step);
  stepRef.current = step;
  const csvRef = React.useRef(csv);
  csvRef.current = csv;
  const openRef = React.useRef(open);
  openRef.current = open;
  const [mapping, setMapping] = React.useState<ColumnMapping[]>([]);
  const [rows, setRows] = React.useState<ImportRow[]>([]);
  const rowsRef = React.useRef(rows);
  rowsRef.current = rows;

  // Batch access (spec 2026-07-21-bulk-import-rights-mode): one setting for
  // the whole run, applied to CREATED rows only. Defaults to the context's
  // defaultRightsMode — sending it explicitly is what makes that config
  // effective (CreateOne otherwise forces private).
  const defaultBatchAccess = React.useCallback(
    (): BatchAccess => ({
      rights_mode: context.configuration?.defaultRightsMode ?? "private",
      users: [],
      roles: [],
      teams: [],
    }),
    [context],
  );
  const [batchAccess, setBatchAccess] =
    React.useState<BatchAccess>(defaultBatchAccess);

  const runner = useImportRunner(context.id, fields, batchAccess);
  const running = runner.phase === "running";
  const phaseRef = React.useRef(runner.phase);
  phaseRef.current = runner.phase;

  // Where this import runs. `csv.totalRows`/`csv.bytes` describe the whole
  // file (not the sample the grid shows), which is what the thresholds are
  // about. The file flow is always client-side: it has local files to upload.
  const mode: ImportMode = React.useMemo(
    () =>
      csv
        ? decideImportMode({
            rows: csv.totalRows,
            bytes: csv.bytes,
            serverAvailable,
          })
        : "client",
    [csv, serverAvailable],
  );
  const serverMode = mode === "server";
  const serverImport = useServerImport(context.id);

  // Single file field auto-selects; multiple need the add-step dropdown.
  const [fileFieldTarget, setFileFieldTarget] = React.useState<string | null>(
    null,
  );
  const resolvedFileTarget =
    fileTargets.length === 1 ? fileTargets[0].name : fileFieldTarget;

  // Guards the retryJob effect below against firing twice for the same
  // open session (e.g. a re-render that passes a structurally-same but
  // referentially-new `retryJob`) — reset alongside everything else below.
  const retryTriggeredRef = React.useRef(false);

  // Reset everything on (re)open, mirroring new-item-dialog.tsx.
  React.useEffect(() => {
    if (open) {
      setStep("add");
      setFiles([]);
      setCsv(null);
      setMapping([]);
      setRows([]);
      setFileFieldTarget(null);
      setBatchAccess(defaultBatchAccess());
      runner.reset();
      serverImport.reset();
      retryTriggeredRef.current = false;
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open]);

  // An import already running for this context owns the wizard: open on its
  // run step rather than inviting a second file that the backend would
  // refuse with IMPORT_ALREADY_RUNNING (Review Focus 4 — the job survived
  // the dialog being closed).
  //
  // Only while the wizard is still untouched, though: this is a network
  // round-trip, and adopting the job after the user has dropped a CSV (or
  // moved on to mapping) would discard that work with no way back — the run
  // step offers Back only after a failed start.
  React.useEffect(() => {
    if (!open || !serverAvailable) return;
    let cancelled = false;
    client
      .query({
        query: GET_IMPORT_JOBS,
        variables: { filters: importJobFilters(context.id), limit: 1 },
        fetchPolicy: "network-only",
      })
      .then(({ data }) => {
        if (cancelled) return;
        // Nothing to adopt into: the dialog closed (the effect's cleanup
        // also covers this; the ref is the belt to its braces), or the user
        // is already past the empty add step.
        if (!openRef.current) return;
        if (stepRef.current !== "add" || csvRef.current !== null) return;
        const row = data?.job_resultsPagination?.items?.[0];
        if (!row) return;
        const view = toImportJobView(row);
        if (!view.isRunning) return;
        serverImport.adopt(view.id);
        setStep("run");
      })
      .catch((e) => {
        // Best effort: without it the wizard just starts on the add step.
        console.warn("[import] could not check for a running import", e);
      });
    return () => {
      cancelled = true;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, serverAvailable, client, context.id]);

  // Warn against closing the tab while the import runs.
  React.useEffect(() => {
    if (!running) return;
    const handler = (e: BeforeUnloadEvent) => e.preventDefault();
    window.addEventListener("beforeunload", handler);
    return () => window.removeEventListener("beforeunload", handler);
  }, [running]);

  const classifyAgainstServer = React.useCallback(
    async (input: ImportRow[]): Promise<ImportRow[]> => {
      const ids = [
        ...new Set(
          input
            .map((r) =>
              typeof r.cells.id?.value === "string" ? r.cells.id.value : "",
            )
            .filter(Boolean),
        ),
      ];
      const exts = [
        ...new Set(
          input
            .map((r) =>
              typeof r.cells.external_id?.value === "string"
                ? r.cells.external_id.value
                : "",
            )
            .filter(Boolean),
        ),
      ];
      const existing: ExistingRefs = {
        byExternalId: new Map(),
        knownIds: new Set(),
      };
      if (exts.length > 0) {
        const { data } = await client.query({
          query: GET_ITEMS_BY_EXTERNAL_IDS(context.id),
          variables: { ids: exts, limit: exts.length },
          fetchPolicy: "network-only",
        });
        for (const item of data?.[context.id + PAGINATION_POSTFIX]?.items ??
          []) {
          if (item.external_id)
            existing.byExternalId.set(item.external_id, item.id);
        }
      }
      if (ids.length > 0) {
        const { data } = await client.query({
          query: GET_ITEMS_BY_IDS(context.id),
          variables: { ids, limit: ids.length },
          fetchPolicy: "network-only",
        });
        for (const item of data?.[context.id + PAGINATION_POSTFIX]?.items ??
          []) {
          existing.knownIds.add(item.id);
        }
      }
      return classifyRows(input, existing).map((r) => validateRow(r, fields));
    },
    [client, context.id, fields],
  );

  const verifyRows = React.useCallback(
    async (input: ImportRow[]): Promise<ImportRow[]> => {
      const classified = await classifyAgainstServer(input);
      const keys = fileKeysOf(classified, fields);
      if (keys.length === 0) return classified;
      const missing = await findMissingFileKeys(keys, async (key) => {
        const res = await filesApi.object(key);
        return res?.$metadata?.httpStatusCode === 200;
      });
      return applyMissingFileErrors(classified, fields, missing);
    },
    [classifyAgainstServer, fields],
  );

  const enterReview = React.useCallback(async () => {
    setClassifying(true);
    try {
      let built: ImportRow[] = [];
      if (csv) built = rowsFromCsv(csv.parsed, mapping, fields);
      else if (resolvedFileTarget)
        built = rowsFromFiles(files, resolvedFileTarget);
      // A server import classifies and verifies on the worker, over the
      // whole file. Doing it here would cost up to IMPORT_SAMPLE_ROWS id
      // lookups and one storage HEAD per file cell for rows that are only a
      // preview — and would still say nothing about the rest of the file.
      setRows(
        serverMode
          ? built.map((row) => validateRow(row, fields))
          : await verifyRows(built),
      );
      setStep("review");
    } catch (e) {
      toast.error(t("workspace.import.classifyError"), {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setClassifying(false);
    }
  }, [
    csv,
    files,
    mapping,
    fields,
    resolvedFileTarget,
    serverMode,
    verifyRows,
    t,
  ]);

  const handleContinueFromAdd = () => {
    if (csv) {
      setMapping(autoMapColumns(csv.parsed.headers, fields));
      setStep("map");
    } else {
      void enterReview();
    }
  };

  // The three grid callbacks below must keep a stable identity across row
  // edits: they feed StepReviewGrid's column memo, and a new identity there
  // remounts every cell editor mid-keystroke (dropping input focus).
  const handleCellChange = React.useCallback(
    (rowKey: string, fieldName: string, raw: string) => {
      setRows((prev) =>
        prev.map((row) => {
          if (row.key !== rowKey) return row;
          const field = fields.find((f) => f.name === fieldName);
          if (!field) return row;
          const next = {
            ...row,
            cells: { ...row.cells, [fieldName]: coerceValue(field, raw) },
          };
          return validateRow(next, fields);
        }),
      );
    },
    [fields],
  );

  const handleKeyCellBlur = React.useCallback(() => {
    setVerifying(true);
    void verifyRows(rowsRef.current)
      .then((verified) => {
        if (phaseRef.current !== "edit") return;
        const byKey = new Map(verified.map((r) => [r.key, r]));
        setRows((prev) =>
          prev.map((row) => {
            const v = byKey.get(row.key);
            if (!v) return row;
            const cells = { ...row.cells };
            for (const f of fields) {
              if (f.type !== "file") continue;
              const verifiedCell = v.cells[f.name];
              const currentCell = cells[f.name];
              // Adopt verification outcome only when the cell wasn't edited
              // during the roundtrip (same raw).
              if (
                verifiedCell &&
                currentCell &&
                verifiedCell.raw === currentCell.raw
              ) {
                cells[f.name] = verifiedCell;
              }
            }
            return validateRow(
              {
                ...row,
                cells,
                action: v.action,
                targetItemId: v.targetItemId,
                error: v.error,
              },
              fields,
            );
          }),
        );
      })
      .catch((e) => {
        toast.error(t("workspace.import.classifyError"), {
          description: e instanceof Error ? e.message : String(e),
        });
      })
      .finally(() => setVerifying(false));
  }, [verifyRows, fields, t]);

  const handleRemoveRow = React.useCallback((rowKey: string) => {
    setRows((prev) => prev.filter((r) => r.key !== rowKey));
  }, []);

  // Key the display-field memo on the resolved column names, not on `rows`:
  // rows change on every keystroke, and a fresh `displayFields` identity would
  // rebuild the grid's columns and remount the focused cell editor.
  const displayFieldNames = React.useMemo(() => {
    const present = new Set<string>();
    for (const row of rows)
      for (const key of Object.keys(row.cells)) present.add(key);
    return JSON.stringify(
      fields
        .filter(
          (f) =>
            f.name === "name" || present.has(f.name) || (f.required && !f.core),
        )
        .map((f) => f.name),
    );
  }, [rows, fields]);
  const displayFields = React.useMemo(() => {
    const names = new Set<string>(JSON.parse(displayFieldNames));
    return fields.filter((f) => names.has(f.name));
  }, [displayFieldNames, fields]);

  const hasBlankUpdateCells = React.useMemo(
    () =>
      rows.some(
        (row) =>
          row.action === "update" &&
          Object.values(row.cells).some((c) => !c.file && c.raw.trim() === ""),
      ),
    [rows],
  );

  const validRows = rows.filter(rowIsValid);
  const failedCount = rows.filter((r) => r.runState === "failed").length;
  // Rows that could still import: failed ones plus rows fixed after the run.
  const remainingCount = rows.filter(
    (r) => rowIsValid(r) && r.runState !== "done",
  ).length;

  const downloadErrorReport = () => {
    const present = new Set<string>();
    for (const row of rows)
      for (const key of Object.keys(row.cells)) present.add(key);
    const reportFields = fields.filter((f) => present.has(f.name));
    const report = buildErrorReportCsv(
      rows,
      reportFields,
      (row) =>
        row.runError ??
        (row.error
          ? translateCellError(t, row.error)
          : Object.values(row.cells)
              .filter((c) => c.error)
              .map((c) => translateCellError(t, c.error!))
              .join("; ")),
    );
    const blob = new Blob([report], { type: "text/csv;charset=utf-8" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${context.id}-import-errors.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  const handleOpenChange = (next: boolean) => {
    if (!next && running) return; // must cancel first
    onOpenChange(next);
  };

  const startRun = () => {
    void runner.run(rowsRef.current).then((summary) => {
      if (summary.created + summary.updated > 0) onImported?.();
    });
  };

  /** Header-based mapping, the shape StartImportInput.mapping takes. */
  const serverMapping = () =>
    mapping.map(({ header, fieldName }) => ({ header, fieldName }));

  const startServerImport = () => {
    if (!csv) return;
    // Straight to the run step: the upload of a large file is itself the
    // first thing worth showing progress for.
    setStep("run");
    void serverImport.start({
      file: csv.file,
      mapping: serverMapping(),
      access: batchAccess,
      totalRows: csv.totalRows,
      options: csv.delimiter ? { delimiter: csv.delimiter } : undefined,
    });
  };

  /**
   * Re-import the worker's error report: its columns are the original
   * headers plus `import_error`, which maps to nothing. With no mapping on
   * hand (the wizard was reopened onto someone else's job) it is omitted
   * entirely so the worker auto-maps those same headers.
   *
   * `access` comes from the job row (`trigger_metadata.access`): reopening
   * the wizard resets `batchAccess` to the context default, and using that
   * would silently re-import the failed rows under a different rights mode.
   * The dialog's own setting is only the fallback for a row that carries no
   * access at all.
   */
  const retryFailedRows = ({
    s3Key,
    fileName,
    access,
  }: {
    s3Key: string;
    fileName: string;
    access: BatchAccess | null;
  }) => {
    void serverImport.startFromKey({
      s3Key,
      fileName,
      mapping: mapping.length > 0 ? retryMapping(serverMapping()) : undefined,
      access: access ?? batchAccess,
      // The error report is written comma-separated whatever the original
      // file used (run-import.ts's csvLine).
      options: { delimiter: "," },
    });
  };

  // Opened from the Pipeline tab's Imports card Retry action: skip the
  // wizard's own steps and retry that job's failed rows immediately, the
  // same way clicking Retry from the run step does — just triggered from
  // outside instead of from this dialog's own state. `mapping` is always
  // empty this early (the reset-on-open effect above just cleared it), so
  // `retryFailedRows` omits it and lets the worker auto-map the report's
  // headers, exactly as it does when the wizard is reopened onto someone
  // else's job.
  React.useEffect(() => {
    if (!open || !retryJob || !retryJob.errorReportKey) return;
    if (retryTriggeredRef.current) return;
    retryTriggeredRef.current = true;
    setStep("run");
    retryFailedRows({
      s3Key: retryJob.errorReportKey,
      fileName: errorReportFileName(retryJob.fileName),
      access: retryJob.access,
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [open, retryJob]);

  const handleJobFinished = React.useCallback(
    (view: ImportJobView) => {
      if (view.counters.created + view.counters.updated === 0) return;
      onImported?.();
      // Same targeted refresh the client runner does — the items table
      // behind the dialog holds this exact document.
      Promise.resolve(
        client.refetchQueries({ include: [GET_ITEMS(context.id, [])] }),
      ).catch((e) => {
        console.warn("[import] items list refresh failed", e);
      });
    },
    [client, context.id, onImported],
  );

  const canContinueFromAdd =
    (Boolean(csv) && mode !== "unavailable") ||
    (files.length > 0 && Boolean(resolvedFileTarget));

  return (
    <Dialog open={open} onOpenChange={handleOpenChange}>
      <DialogContent className="flex max-h-[90dvh] w-[95vw] max-w-6xl flex-col gap-4">
        <DialogHeader>
          <DialogTitle>
            {t("workspace.import.title")} —{" "}
            {t(`workspace.import.steps.${step}`)}
          </DialogTitle>
          <DialogDescription>
            {t("workspace.import.description")}
          </DialogDescription>
        </DialogHeader>

        <div className="flex min-h-0 flex-1 flex-col overflow-y-auto">
          {step === "add" && (
            <StepAddData
              contextId={context.id}
              fields={fields}
              files={files}
              csv={csv}
              mode={mode}
              fileFieldTarget={resolvedFileTarget}
              onFilesAdded={(added) => setFiles((prev) => [...prev, ...added])}
              onRemoveFile={(i) =>
                setFiles((prev) => prev.filter((_, idx) => idx !== i))
              }
              onClearFiles={() => setFiles([])}
              onCsvChange={setCsv}
              onFileFieldTargetChange={setFileFieldTarget}
            />
          )}
          {step === "map" && csv && (
            <StepMapColumns
              csv={csv}
              mapping={mapping}
              fields={fields}
              onMappingChange={setMapping}
            />
          )}
          {step === "review" && (
            <div className="flex min-h-0 flex-1 flex-col gap-3">
              {serverMode && csv && (
                <p className="text-sm text-muted-foreground">
                  {t("workspace.import.server.previewNote", {
                    count: Math.min(IMPORT_SAMPLE_ROWS, csv.totalRows),
                    total: csv.totalRows,
                  })}
                </p>
              )}
              {!serverMode && runner.phase !== "edit" && (
                <div className="flex items-center gap-3">
                  <Progress
                    className="h-2 flex-1"
                    value={
                      runner.runTotal
                        ? (runner.doneCount / runner.runTotal) * 100
                        : 0
                    }
                  />
                  {runner.phase === "done" &&
                    (runner.summary?.failed ?? 0) === 0 && (
                      <CheckCircle2
                        aria-hidden="true"
                        className="size-4 shrink-0 text-emerald-600 dark:text-emerald-500"
                      />
                    )}
                  <span className="whitespace-nowrap text-sm text-muted-foreground">
                    {runner.phase === "running"
                      ? t("workspace.import.run.progress", {
                          done: runner.doneCount,
                          total: runner.runTotal,
                        })
                      : t("workspace.import.run.summary", {
                          created: runner.summary?.created ?? 0,
                          updated: runner.summary?.updated ?? 0,
                          failed: runner.summary?.failed ?? 0,
                        })}
                    {runner.phase === "done" &&
                      (runner.summary?.skipped ?? 0) > 0 &&
                      ` · ${t("workspace.import.run.summarySkipped", {
                        count: runner.summary?.skipped ?? 0,
                      })}`}
                  </span>
                </div>
              )}
              {!serverMode &&
                runner.phase === "edit" &&
                hasBlankUpdateCells && (
                  <p className="text-sm text-muted-foreground">
                    {t("workspace.import.review.blankClearsWarning")}
                  </p>
                )}
              <StepReviewGrid
                fields={fields}
                displayFields={displayFields}
                rows={rows}
                running={running}
                finished={runner.phase === "done"}
                rowStates={runner.rowStates}
                batchAccessMode={batchAccess.rights_mode}
                readOnly={serverMode}
                onCellChange={handleCellChange}
                onKeyCellBlur={handleKeyCellBlur}
                onRemoveRow={handleRemoveRow}
              />
            </div>
          )}
          {step === "run" && (
            <StepRunServer
              jobResultId={serverImport.jobResultId}
              fileName={csv?.name ?? ""}
              phase={serverImport.phase}
              error={serverImport.error}
              errorCode={serverImport.errorCode}
              cancelling={serverImport.cancelling}
              onCancel={() => void serverImport.cancel()}
              onRetry={retryFailedRows}
              // Only the wizard's own flow has a review step behind this
              // one; an adopted job or the card's Retry would go back to an
              // empty grid.
              onBack={csv ? () => setStep("review") : undefined}
              onClose={() => onOpenChange(false)}
              onFinished={handleJobFinished}
            />
          )}
        </div>

        {/* The run step carries its own actions, next to the job
            state they depend on. */}
        {step !== "run" && (
          <DialogFooter className="flex-wrap items-center gap-2">
            {step === "map" && runner.phase === "edit" && (
              <Button
                type="button"
                variant="outline"
                onClick={() => setStep("add")}
              >
                {t("workspace.import.back")}
              </Button>
            )}

            {step === "add" && (
              <Button
                type="button"
                disabled={!canContinueFromAdd || classifying}
                onClick={handleContinueFromAdd}
              >
                {t("workspace.import.continue")}
              </Button>
            )}
            {step === "map" && (
              <Button
                type="button"
                disabled={classifying}
                onClick={() => void enterReview()}
              >
                {t("workspace.import.continue")}
              </Button>
            )}

            {step === "review" && (serverMode || runner.phase === "edit") && (
              <div className="flex w-full flex-wrap items-center justify-between gap-2">
                <Popover>
                  <PopoverTrigger asChild>
                    <Button type="button" variant="outline">
                      <Lock aria-hidden="true" className="mr-2 size-4" />
                      {t("workspace.import.review.accessLabel", {
                        mode: t(
                          MODE_LABEL_KEY[batchAccess.rights_mode] ??
                            "workspace.access.modePrivate",
                        ),
                      })}
                    </Button>
                  </PopoverTrigger>
                  <PopoverContent
                    align="start"
                    className="max-h-[60vh] w-[420px] overflow-y-auto"
                  >
                    <div className="space-y-3">
                      <RBACControl
                        modalMode
                        subjectLabel={t(
                          "workspace.import.review.accessSubject",
                        )}
                        initialRightsMode={batchAccess.rights_mode}
                        initialUsers={batchAccess.users}
                        initialRoles={batchAccess.roles}
                        initialTeams={batchAccess.teams}
                        onChange={(rights_mode, users, roles, teams) =>
                          setBatchAccess({
                            rights_mode,
                            users,
                            roles,
                            teams: teams ?? [],
                          })
                        }
                      />
                      {rows.some((r) => r.action === "update") &&
                        batchAccess.rights_mode !== "private" && (
                          <p className="text-sm text-muted-foreground">
                            {t("workspace.import.review.accessHint")}
                          </p>
                        )}
                    </div>
                  </PopoverContent>
                </Popover>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm text-muted-foreground">
                    {/* Server mode counts only the sampled rows — the file's
                        remaining rows are validated by the worker. */}
                    {serverMode
                      ? t("workspace.import.server.sampleValidCount", {
                          valid: validRows.length,
                          total: rows.length,
                        })
                      : t("workspace.import.review.validCount", {
                          valid: validRows.length,
                          total: rows.length,
                        })}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    onClick={() => setStep(csv ? "map" : "add")}
                  >
                    {t("workspace.import.back")}
                  </Button>
                  <Button
                    type="button"
                    disabled={validRows.length === 0 || verifying}
                    onClick={serverMode ? startServerImport : startRun}
                  >
                    {serverMode
                      ? t("workspace.import.server.start")
                      : validRows.length === rows.length
                        ? t("workspace.import.review.importAll", {
                            count: rows.length,
                          })
                        : t("workspace.import.review.importValid", {
                            count: validRows.length,
                          })}
                  </Button>
                </div>
              </div>
            )}

            {running && (
              <Button type="button" variant="outline" onClick={runner.cancel}>
                {t("workspace.import.cancelRun")}
              </Button>
            )}

            {runner.phase === "done" && (
              <>
                {failedCount > 0 && (
                  <Button
                    type="button"
                    variant="outline"
                    onClick={downloadErrorReport}
                  >
                    {t("workspace.import.run.downloadReport")}
                  </Button>
                )}
                {remainingCount > 0 && (
                  <Button type="button" onClick={startRun}>
                    {failedCount > 0
                      ? t("workspace.import.run.retryFailed")
                      : t("workspace.import.review.importValid", {
                          count: remainingCount,
                        })}
                  </Button>
                )}
                <Button
                  type="button"
                  variant="outline"
                  onClick={() => onOpenChange(false)}
                >
                  {t("workspace.import.close")}
                </Button>
              </>
            )}
          </DialogFooter>
        )}
      </DialogContent>
    </Dialog>
  );
}
