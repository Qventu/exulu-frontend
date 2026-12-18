"use client";

import type { DynamicToolUIPart } from "ai";
import { useMemo } from "react";

import {
  DocumentReading,
  isDocumentReadingPart,
} from "@/components/ai-elements/document-reading";
import { Tool, ToolContent, ToolHeader } from "@/components/ai-elements/tool";
import {
  ToolDetails,
  getResultItems,
  getResultValue,
} from "@/components/ai-elements/tool-details";
import { ToolProgressBar } from "@/components/ai-elements/tool-progress";
import { readToolProgress } from "@/components/tool-progress";
import { isDemoMode } from "@/lib/demo/flag";
import { toolLabel } from "@/lib/demo/overlays";

import { getInputSummary, toolDisplayState } from "./tool-call-group-data";
import { formatToolName, rawToolName } from "./tool-trace-data";

export const displayToolName = (name: string, raw: string) =>
  isDemoMode() ? toolLabel(raw) : name;

interface ToolCallResultProps {
  part: DynamicToolUIPart;
  nested?: boolean;
}

export function ToolCallResult({ part, nested }: ToolCallResultProps) {
  const value = useMemo(() => getResultValue(part.output), [part.output]);
  if (
    isDocumentReadingPart(part) &&
    (part.state === "output-available" || part.state === "output-error")
  ) {
    return (
      <DocumentReading
        part={part}
        streaming={false}
        className="relative mt-0 rounded-none border-0 bg-background"
      />
    );
  }

  const name = rawToolName(part);
  const title = displayToolName(formatToolName(part), name);
  const progress = readToolProgress(part);
  const state = progress ? "input-available" : toolDisplayState(part);
  const preview = getInputSummary(part.input, { fallback: !!nested });
  return (
    <Tool
      className={
        nested ? "my-0 rounded-none border-0 bg-transparent" : undefined
      }
      data-demo-id={nested ? undefined : "chat-tool-trace"}
    >
      <ToolHeader
        name={name}
        title={title}
        preview={
          preview && preview.length > 180
            ? preview.slice(0, 180) + "…"
            : preview
        }
        state={state}
        nested={nested}
        resultCount={
          state === "output-available"
            ? getResultItems(value)?.length
            : undefined
        }
      />
      {progress && (
        <ToolProgressBar
          className="mx-3 mb-3 mt-0"
          progress={progress}
          title={title}
        />
      )}
      <ToolContent className={nested ? "pb-2 pl-10 pr-3" : "px-3 pb-3"}>
        <ToolDetails part={part} value={value} pending={!!progress} />
      </ToolContent>
    </Tool>
  );
}
