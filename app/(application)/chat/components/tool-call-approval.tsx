"use client";

/**
 * Tool-call approval card — route-local rebuild (chat.md item 50, fixes U4).
 *
 * Replaces components/tool-call-approval.tsx for the chat surface:
 * - theme tokens only (border-border / bg-card; resolved states use the
 *   semantic success / destructive tokens — no green-50/red-50/amber hardcodes);
 * - tool name + input summary are visible up front (no dead chevron row);
 * - corrected button hierarchy: Allow once = primary, Allow for this chat =
 *   outline, Deny = outline + text-destructive; stacks below `sm` (T5/T7);
 * - "Allow for this chat" delegates persistence to the controller via
 *   `onApproveForChat(toolId)` (stable `pre-approved-tool-calls-{sessionId}`
 *   localStorage key) — no window.location.pathname parsing.
 */

import type {
  ChatAddToolApproveResponseFunction,
  DynamicToolUIPart,
} from "ai";
import { CheckCircle2, ShieldAlert, XCircle } from "@/components/icons";
import { useTranslations } from "next-intl";
import { useContext } from "react";

import { isDemoMode } from "@/lib/demo/flag";
import { toolLabel } from "@/lib/demo/overlays";
import { Button } from "@/components/ui/button";
import {
  Card,
  CardContent,
  CardHeader,
  CardTitle,
} from "@/components/ui/card";
import { ConnectorsContext, changingConnectorToolForPart } from "@/lib/connectors";
import { cn } from "@/lib/utils";

import { ConnectorCallInputs, ConnectorToolHeading } from "./connector-tool-details";
import { CreateProjectApprovalSummary } from "./create-project-card";
import { ChangeDataApproval } from "./integration-approval";
import { getInputSummary } from "./tool-call-group-data";

export interface ToolCallApprovalProps {
  part: DynamicToolUIPart;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
  /** Persist pre-approval via the controller (stable localStorage key). */
  onApproveForChat: (toolId: string) => void;
}

export const ToolCallApproval = ({
  part,
  addToolApprovalResponse,
  onApproveForChat,
}: ToolCallApprovalProps) => {
  const t = useTranslations("chat");
  const { list: connectors, status: connectorsStatus } = useContext(ConnectorsContext);

  const rawToolName =
    (part as { type: string }).type?.replace("tool-", "") || "command";
  // The demo shows German tool names (lib/demo/overlays.ts), as the tool
  // header does in message-column.tsx; the product keeps the spaced raw name.
  const web = rawToolName === "Internet_Search";
  // The page reader asks only for an address the person did not write and no
  // search returned. Each such address is its own decision: the card shows it
  // in full and "allow for this chat" is not offered.
  const page = rawToolName === "Read_Web_Page";
  const toolName = web ? t("approval.web") : page ? t("approval.page") : isDemoMode()
    ? toolLabel(rawToolName)
    : rawToolName.replace(/_/g, " ");
  // The id persisted for pre-approval — byte-identical to today's behavior
  // (the raw part type, e.g. "tool-bash").
  const toolId = (part as { type: string }).type;
  // A tool of a connector that changes data (known from the reviewed list; while the list is
  // missing the generic card below stays): each call is its own decision, so no "allow for this chat".
  // A reading connector tool, or another tool with the same name, keeps the generic card.
  const connectorTool = changingConnectorToolForPart(connectors, toolId);
  // While the list is loading (only ever for an agent that has a connector row), a connector tool cannot be told
  // from another one, and its "allow for this chat" would be written down and never honoured by the backend:
  // so it is withheld from the generic card for that short window. After a failure the old behaviour returns.
  const offerForChat = connectorsStatus !== "loading";

  if (part.state === "approval-responded") {
    const isDenied =
      (part as { approval?: { approved?: boolean } }).approval?.approved ===
      false;

    return (
      <div
        role="status"
        className={cn(
          "mt-3 flex items-center gap-2 rounded-lg border px-3 py-2",
          isDenied
            ? "border-destructive/30 bg-destructive/5"
            : "border-success/30 bg-success/5",
        )}
      >
        {isDenied ? (
          <XCircle className="size-4 shrink-0 text-destructive" aria-hidden="true" />
        ) : (
          <CheckCircle2 className="size-4 shrink-0 text-success" aria-hidden="true" />
        )}
        <span
          className={cn(
            "min-w-0 truncate text-sm font-medium",
            isDenied ? "text-destructive" : "text-success",
          )}
        >
          {isDenied
            ? t("approval.denied", { tool: toolName })
            : t("approval.approved", { tool: toolName })}
        </span>
      </div>
    );
  }

  if (!part.approval?.id) {
    return null;
  }

  if (part.state === "approval-requested") {
    const approvalId = part.approval.id as string;
    const inputSummary = getInputSummary(part.input);
    // create_project always asks: the summary names what is approved and
    // "allow for this chat" is not offered (the backend ignores it anyway).
    const isCreateProject = toolId === "tool-create_project";
    // A request action that changes data in another system always asks (the
    // backend ignores "allow for this chat" for it): the card says where and
    // with which values, and offers Allow once or Deny.
    const isChangeData = toolId === "tool-run_skill_action";

    if (connectorTool) {
      return (
        <Card className="mt-3 border-border bg-card" data-demo-id="chat-tool-approval">
          <CardHeader className="pb-3">
            <div className="flex items-start gap-2">
              <ShieldAlert className="mt-0.5 size-4 shrink-0 text-muted-foreground" aria-hidden="true" />
              <div className="min-w-0 space-y-1">
                <CardTitle className="text-base font-medium">{t("approval.connectorTitle", { connector: connectorTool.connector.name })}</CardTitle>
                <p className="text-sm text-muted-foreground">{t("approval.connectorDescription", { connector: connectorTool.connector.name })}</p>
              </div>
            </div>
          </CardHeader>
          <CardContent className="space-y-3">
            <ConnectorToolHeading tool={connectorTool.tool} />
            <ConnectorCallInputs input={part.input} />
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button className="h-11 sm:h-9 sm:flex-1" onClick={() => addToolApprovalResponse({ id: approvalId, approved: true })}>
                {t("approval.allowOnce")}
              </Button>
              <Button
                variant="outline"
                className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
                onClick={() => addToolApprovalResponse({ id: approvalId, approved: false })}
              >
                {t("approval.deny")}
              </Button>
            </div>
          </CardContent>
        </Card>
      );
    }

    return (
      <Card className="mt-3 border-border bg-card" data-demo-id="chat-tool-approval">
        <CardHeader className="pb-3">
          <div className="flex items-start gap-2">
            <ShieldAlert
              className="mt-0.5 size-4 shrink-0 text-muted-foreground"
              aria-hidden="true"
            />
            <div className="min-w-0 space-y-1">
              <CardTitle className="text-base font-medium">
                {isChangeData ? t("approval.changeDataTitle") : page ? t("approval.pageTitle") : t("approval.title", { tool: toolName })}
              </CardTitle>
              <p className="text-sm text-muted-foreground">
                {isChangeData ? t("approval.changeDataDescription") : t(web ? "approval.scope" : page ? "approval.pageDescription" : "approval.description")}
              </p>
            </div>
          </div>
        </CardHeader>
        <CardContent className="space-y-3">
          {isCreateProject ? (
            <CreateProjectApprovalSummary input={part.input} />
          ) : isChangeData ? (
            <ChangeDataApproval input={part.input} approvalId={approvalId} respond={addToolApprovalResponse} />
          ) : inputSummary && (
            <p className={cn("break-all rounded-md border border-border bg-muted/40 px-3 py-2 font-mono text-xs text-muted-foreground", !web && !page && "line-clamp-3")}>
              {inputSummary}
            </p>
          )}
          {!isChangeData && (
            <div className="flex flex-col gap-2 sm:flex-row">
              <Button
                className="h-11 sm:h-9 sm:flex-1"
                onClick={() =>
                  addToolApprovalResponse({ id: approvalId, approved: true })
                }
              >
                {t("approval.allowOnce")}
              </Button>
              {!isCreateProject && !page && offerForChat && (
                <Button
                  variant="outline"
                  className="h-11 sm:h-9 sm:flex-1"
                  onClick={() => {
                    onApproveForChat(toolId);
                    addToolApprovalResponse({ id: approvalId, approved: true });
                  }}
                >
                  {t("approval.allowForChat")}
                </Button>
              )}
              <Button
                variant="outline"
                className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
                onClick={() =>
                  addToolApprovalResponse({ id: approvalId, approved: false })
                }
              >
                {t("approval.deny")}
              </Button>
            </div>
          )}
        </CardContent>
      </Card>
    );
  }

  return null;
};
