"use client";

/**
 * What the approval of a connector tool shows: the tool's name, the description the platform reviewed
 * (from GET /connectors, never one from the stream) and the inputs of the call. Shared by the single
 * card (tool-call-approval.tsx) and the group card (tool-call-approval-group.tsx).
 */

import { useTranslations } from "next-intl";

import type { ConnectorTool } from "@/lib/connectors";
import { revealHidden } from "@/lib/skills/review-display";

const asText = (v: unknown): string => (typeof v === "string" ? v : v == null ? "" : typeof v === "object" ? JSON.stringify(v) : String(v));

/** The tool's name and its reviewed description. */
export function ConnectorToolHeading({ tool }: { tool: ConnectorTool }) {
  return (
    <div className="space-y-0.5 text-sm">
      <code className="break-all text-xs font-medium">{revealHidden(tool.name)}</code>
      {tool.description.trim() && <p className="break-words text-muted-foreground">{revealHidden(tool.description.trim())}</p>}
    </div>
  );
}

/** The values of one call, name by name; nothing is cut off, the person decides on what they see. */
export function ConnectorCallInputs({ input }: { input: unknown }) {
  const t = useTranslations("chat.approval");
  const values = typeof input === "object" && input !== null && !Array.isArray(input) ? Object.entries(input as Record<string, unknown>) : [];
  if (values.length === 0) return <p className="text-sm text-muted-foreground">{t("noValues")}</p>;
  return (
    <dl className="divide-y divide-border rounded-md border border-border text-sm">
      {values.map(([name, value]) => (
        <div key={name} className="grid gap-0.5 px-3 py-1.5 sm:grid-cols-[minmax(0,10rem)_1fr] sm:gap-3">
          <dt>
            <code className="break-all text-xs">{revealHidden(name)}</code>
          </dt>
          <dd className="min-w-0 whitespace-pre-wrap break-words">{revealHidden(asText(value))}</dd>
        </div>
      ))}
    </dl>
  );
}
