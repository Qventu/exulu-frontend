"use client";

import {
  AlertCircle,
  Download,
  FileSpreadsheet,
  Loader2,
  X,
} from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { Dropzone } from "@/components/primitives/dropzone";
import { Alert, AlertDescription } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { fileFields } from "@/lib/import/fields";
import {
  IMPORT_SAMPLE_ROWS,
  formatImportBytes,
  type ImportMode,
} from "@/lib/import/mode";
import { countCsvRows, peekCsvFile } from "@/lib/import/parse-csv";
import { buildCsvTemplate } from "@/lib/import/template";
import type { ImportCsvSource, ImportField } from "@/lib/import/types";
import { cn } from "@/lib/utils";

export interface StepAddDataProps {
  contextId: string;
  fields: ImportField[];
  files: File[];
  csv: ImportCsvSource | null;
  /** Where the dropped CSV would run — decided by the dialog, shown here. */
  mode: ImportMode;
  fileFieldTarget: string | null;
  onFilesAdded: (files: File[]) => void;
  onRemoveFile: (index: number) => void;
  onClearFiles: () => void;
  onCsvChange: (csv: ImportCsvSource | null) => void;
  onFileFieldTargetChange: (name: string) => void;
}

export function StepAddData({
  contextId,
  fields,
  files,
  csv,
  mode,
  fileFieldTarget,
  onFilesAdded,
  onRemoveFile,
  onClearFiles,
  onCsvChange,
  onFileFieldTargetChange,
}: StepAddDataProps) {
  const t = useTranslations("knowledge");
  const fileTargets = fileFields(fields);
  const [reading, setReading] = React.useState(false);

  // The two flows are exclusive: once one zone has content, the other is
  // hidden entirely; clearing the content brings it back.
  const showFilesZone = fileTargets.length > 0 && !csv;
  const showCsvZone = files.length === 0;

  const handleFilesDrop = (dropped: File[]) => {
    const dataFiles = dropped.filter(
      (f) => !f.name.toLowerCase().endsWith(".csv"),
    );
    if (dataFiles.length > 0) onFilesAdded(dataFiles);
  };

  /**
   * Two streaming passes over the dropped file instead of one full parse:
   * `countCsvRows` is what the mode decision runs on and `peekCsvFile` is
   * what the mapping and review grid show. A 200 MB CSV never lands in
   * memory as a string, and because the sample is larger than the
   * client-side row limit, a browser-mode file is still sampled whole.
   */
  const handleCsvDrop = async (dropped: File[]) => {
    const csvFile = dropped.find((f) => f.name.toLowerCase().endsWith(".csv"));
    if (!csvFile) return;
    setReading(true);
    try {
      const [totalRows, parsed] = await Promise.all([
        countCsvRows(csvFile),
        peekCsvFile(csvFile, IMPORT_SAMPLE_ROWS),
      ]);
      onCsvChange({
        name: csvFile.name,
        parsed,
        file: csvFile,
        totalRows,
        bytes: csvFile.size,
        delimiter: parsed.delimiter,
      });
    } catch (e) {
      // A read failure is not a parse warning — `add.csvErrors` ("parsed
      // with warnings") would describe a file that was never read.
      onCsvChange(null);
      toast.error(t("workspace.import.server.readError"), {
        description: e instanceof Error ? e.message : String(e),
      });
    } finally {
      setReading(false);
    }
  };

  const downloadTemplate = () => {
    const blob = new Blob([buildCsvTemplate(fields)], {
      type: "text/csv;charset=utf-8",
    });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `${contextId}-import-template.csv`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div
      className={cn(
        "grid grid-cols-1 gap-4",
        showFilesZone && showCsvZone && "md:grid-cols-2",
      )}
    >
      {showFilesZone && (
        <section className="flex flex-col gap-3 rounded-lg border border-input p-4">
          <div>
            <h3 className="text-sm font-semibold">
              {t("workspace.import.add.filesZoneTitle")}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t("workspace.import.add.filesZoneHint")}
            </p>
          </div>
          <Dropzone
            multiple
            onFiles={handleFilesDrop}
            label={t("workspace.import.add.filesZoneDrop")}
          />
          {!showCsvZone && (
            <p className="text-sm text-muted-foreground">
              {t("workspace.import.add.clearFilesToSwitch")}
            </p>
          )}

          {files.length > 0 && (
            <div className="flex flex-col gap-2">
              <div className="flex items-center justify-between gap-2">
                <p className="text-sm font-medium">
                  {t("workspace.import.add.fileCount", {
                    count: files.length,
                  })}
                </p>
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  onClick={onClearFiles}
                >
                  {t("workspace.import.add.removeAllFiles")}
                </Button>
              </div>
              <ul className="max-h-48 overflow-y-auto rounded-md border border-input">
                {files.map((file, i) => (
                  <li
                    key={`${file.name}-${i}`}
                    className="flex items-center gap-2 border-b border-input px-3 py-1.5 text-sm last:border-b-0"
                  >
                    <span className="min-w-0 flex-1 truncate">{file.name}</span>
                    <Button
                      type="button"
                      variant="ghost"
                      size="icon"
                      onClick={() => onRemoveFile(i)}
                    >
                      <X aria-hidden="true" className="size-4" />
                      <span className="sr-only">
                        {t("workspace.import.add.removeFile", {
                          name: file.name,
                        })}
                      </span>
                    </Button>
                  </li>
                ))}
              </ul>

              {fileTargets.length > 1 && (
                <div className="flex items-center gap-2">
                  <Label htmlFor="import-file-target" className="text-sm">
                    {t("workspace.import.add.fileFieldTarget")}
                  </Label>
                  <Select
                    value={fileFieldTarget ?? undefined}
                    onValueChange={onFileFieldTargetChange}
                  >
                    <SelectTrigger id="import-file-target" className="w-56">
                      <SelectValue />
                    </SelectTrigger>
                    <SelectContent>
                      {fileTargets.map((f) => (
                        <SelectItem key={f.name} value={f.name}>
                          {f.label}
                        </SelectItem>
                      ))}
                    </SelectContent>
                  </Select>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {showCsvZone && (
        <section className="flex flex-col gap-3 rounded-lg border border-input p-4">
          <div>
            <h3 className="text-sm font-semibold">
              {t("workspace.import.add.csvZoneTitle")}
            </h3>
            <p className="text-sm text-muted-foreground">
              {t("workspace.import.add.csvZoneHint")}
            </p>
          </div>
          <Dropzone
            accept={[".csv"]}
            onFiles={(dropped) => void handleCsvDrop(dropped)}
            label={t("workspace.import.add.csvZoneDrop")}
          />
          {!showFilesZone && fileTargets.length > 0 && (
            <p className="text-sm text-muted-foreground">
              {t("workspace.import.add.clearCsvToSwitch")}
            </p>
          )}
          <div>
            <Button
              type="button"
              variant="ghost"
              size="sm"
              onClick={downloadTemplate}
            >
              <Download aria-hidden="true" className="mr-2 size-4" />
              {t("workspace.import.add.template")}
            </Button>
          </div>

          {csv && (
            <div className="flex items-center gap-2 rounded-md border border-input px-3 py-2 text-sm">
              <FileSpreadsheet
                aria-hidden="true"
                className="size-4 text-muted-foreground"
              />
              <span className="min-w-0 flex-1 truncate">
                {t("workspace.import.add.csvChip", {
                  name: csv.name,
                  count: csv.totalRows,
                })}
              </span>
              <Button
                type="button"
                variant="ghost"
                size="icon"
                onClick={() => onCsvChange(null)}
              >
                <X aria-hidden="true" className="size-4" />
                <span className="sr-only">
                  {t("workspace.import.add.removeCsv")}
                </span>
              </Button>
            </div>
          )}
          {csv && csv.parsed.errors.length > 0 && (
            <p className="text-sm text-destructive">
              {t("workspace.import.add.csvErrors", {
                errors: csv.parsed.errors.join("; "),
              })}
            </p>
          )}

          {reading && (
            <p className="flex items-center gap-2 text-sm text-muted-foreground">
              <Loader2 aria-hidden="true" className="size-4 animate-spin" />
              {t("workspace.import.server.banner.counting")}
            </p>
          )}

          {/* Where this file will run. "unavailable" is a refusal, not a
              hint: the dialog disables Continue with it.

              Both copies that mean "too big for the browser" name the rows
              AND the size, because either limit can be the one that was
              tripped (decideImportMode: rows > 200 OR bytes > 2 MB) and a
              row-only sentence states a reason that can be false — 120 rows
              of long document bodies is exactly the shape a knowledge
              context is for. */}
          {csv && !reading && mode !== "unavailable" && (
            <p className="text-sm text-muted-foreground">
              {mode === "server"
                ? t("workspace.import.server.banner.server", {
                    rows: csv.totalRows,
                    size: formatImportBytes(csv.bytes),
                  })
                : t("workspace.import.server.banner.client", {
                    rows: csv.totalRows,
                  })}
            </p>
          )}
          {csv && !reading && mode === "unavailable" && (
            <Alert variant="destructive">
              <AlertCircle aria-hidden="true" className="size-4" />
              <AlertDescription>
                {t("workspace.import.server.banner.unavailable", {
                  rows: csv.totalRows,
                  size: formatImportBytes(csv.bytes),
                })}
              </AlertDescription>
            </Alert>
          )}
        </section>
      )}
    </div>
  );
}
