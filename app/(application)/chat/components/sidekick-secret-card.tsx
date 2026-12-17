"use client";

/**
 * The Sidekick's secure card for entering an API key (tool
 * sidekick_request_secret). Its approval card IS the form. The key goes from
 * this component straight to POST {backend}/sidekick/secret, and only after
 * the backend answers "stored" is the tool call approved, with nothing but
 * its id: the key never reaches the model, a chat message, the approval
 * answer (the run route logs its request body), a cache or storage.
 *
 *   input streaming          → "Preparing…"
 *   awaiting approval        → the form (below)
 *   approved / running       → the working line
 *   denied                   → "Not done: you denied it."
 *   sidekick_secret_stored   → one line, "Key stored as {variable}"
 *   not stored / no access   → the backend's text under a localised lead
 *
 * The typed key lives in this component's useState only, and is cleared as
 * soon as it is saved or the call is denied. Nothing bridges a remount: if
 * the card remounts between the 200 and the approval, the person saves again
 * (the server accepts a second save on the same pending call).
 */

import { useQuery } from "@apollo/client";
import type { ChatAddToolApproveResponseFunction, DynamicToolUIPart } from "ai";
import { useTranslations } from "next-intl";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { KeyRound } from "@/components/icons";
import { ConfigContext } from "@/components/shell/config-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { getToken } from "@/lib/api/client";
import { can } from "@/lib/rights";
import { sidekickWorkingLabelKey } from "@/lib/sidekick/tool-labels";
import { SIDEKICK_TOOL_NAMES } from "@/lib/sidekick/tool-names";
import { webSearchProviderLabel } from "@/lib/web-search-providers";
import { GET_VARIABLES_LITE } from "@/queries/queries";

import { isAllowedSubmitUrl } from "./credential-request-data";
import { formatValue } from "./sidekick-card-lines";
import { ResultBox, StatusLine, TextBlock } from "./sidekick-card-parts";
import {
  isValidVariableName,
  mapSecretResponse,
  readSecretInput,
  readSecretOutput,
  type SecretOutcome,
} from "./sidekick-secret-card-data";

export interface SidekickSecretCardProps {
  part: DynamicToolUIPart;
  sessionId: string;
  addToolApprovalResponse: ChatAddToolApproveResponseFunction;
}

const SELECT_CLASS =
  "flex h-9 w-full rounded-md border border-input bg-background px-3 py-1 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring disabled:cursor-not-allowed disabled:opacity-50";

/** The message key for what a refused save says. */
const failureKey = (outcome: SecretOutcome | { kind: "no_session" } | null): string | null => {
  if (!outcome) return null;
  switch (outcome.kind) {
    case "not_pending":
      return "secret.expired";
    case "no_access":
      return "secret.noAccess";
    case "invalid":
      return outcome.unknownVariable ? "secret.unknownVariable" : "secret.invalid";
    case "failed":
      return "secret.failed";
    case "no_session":
      return "secret.noSession";
    default:
      return null;
  }
};

export function SidekickSecretCard({ part, sessionId, addToolApprovalResponse }: SidekickSecretCardProps) {
  const t = useTranslations("sidekick");
  const config = React.useContext(ConfigContext);
  // Set once the backend stored the key, while the approval is on its way.
  const [saved, setSaved] = React.useState(false);

  const toolName = SIDEKICK_TOOL_NAMES.requestSecret;
  const workingKey = sidekickWorkingLabelKey(toolName);
  const working = workingKey ? t("working.tool", { label: t(workingKey) }) : t("working.otherTool");

  const output = React.useMemo(() => readSecretOutput(part), [part]);
  const preliminary = part.state === "output-available" && (part as { preliminary?: boolean }).preliminary === true;

  if (part.state === "input-streaming") return <StatusLine icon="spinner" text={t("secret.preparing")} />;

  const approved = (part as { approval?: { approved?: boolean } }).approval?.approved;
  if (approved === false || part.state === "output-denied") {
    return <StatusLine icon="denied" text={t("secret.denied")} />;
  }
  if (part.state === "output-error") {
    return <ResultBox tone="error" lead={t("secret.errorLead")} text={part.errorText ?? ""} />;
  }
  if (part.state === "output-available") {
    if (preliminary) return <StatusLine icon="spinner" text={working} />;
    if (!output) return <ResultBox tone="neutral" lead={t("secret.unknownResult")} text={formatValue(part.output)} />;
    if (output.type === "sidekick_secret_stored") {
      return (
        <div role="status" className="my-2 flex items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm">
          <KeyRound aria-hidden="true" className="size-4 text-muted-foreground" />
          {t("secret.storedAs", { variable: output.variable })}
        </div>
      );
    }
    return (
      <ResultBox
        tone="neutral"
        lead={output.type === "sidekick_no_access" ? t("secret.noAccessLead") : t("secret.notStoredLead")}
        text={output.result}
      />
    );
  }
  if (part.state !== "approval-requested") return <StatusLine icon="spinner" text={working} />;

  if (saved) {
    return (
      <div role="status" className="my-2 flex items-center gap-2 rounded-lg border border-border px-4 py-3 text-sm">
        <KeyRound aria-hidden="true" className="size-4 text-muted-foreground" />
        {t("secret.saved")}
      </div>
    );
  }

  // Tool-influenced data never decides where the key goes: only the
  // configured backend origin (credential-request-data.ts).
  const url = `${config?.backend ?? ""}/sidekick/secret`;
  if (!isAllowedSubmitUrl(url, config?.backend)) {
    return <StatusLine icon="denied" text={t("secret.badOrigin")} />;
  }

  // The form mounts only now, with the complete input, and unmounts (taking
  // the typed key with it) once the approval lands.
  return (
    <SecretForm
      part={part}
      url={url}
      sessionId={sessionId}
      addToolApprovalResponse={addToolApprovalResponse}
      onSaved={() => setSaved(true)}
    />
  );
}

function SecretForm({
  part,
  url,
  sessionId,
  addToolApprovalResponse,
  onSaved,
}: SidekickSecretCardProps & { url: string; onSaved: () => void }) {
  const t = useTranslations("sidekick");
  const tChat = useTranslations("chat");
  const user = React.useContext(UserContext)?.user;

  const input = React.useMemo(() => readSecretInput(part), [part]);
  const canWrite = !!user && can(user, { area: "variables", level: "write" });
  const canReadVariables = !!user && can(user, { area: "variables", level: "read" });
  const offerExisting = input.existingVariableOk && canReadVariables;

  // The typed key: local state only (see the header).
  const [value, setValue] = React.useState("");
  const [name, setName] = React.useState(input.suggestedName);
  const [provider, setProvider] = React.useState<string>(input.providerChoices[0] ?? "");
  const [useExisting, setUseExisting] = React.useState(!canWrite && offerExisting);
  const [existingName, setExistingName] = React.useState("");
  const [busy, setBusy] = React.useState(false);
  const [confirmReplace, setConfirmReplace] = React.useState(false);
  const [failure, setFailure] = React.useState<SecretOutcome | { kind: "no_session" } | null>(null);
  const [expired, setExpired] = React.useState(false);
  const submitting = React.useRef(false);
  const denied = React.useRef(false);

  const { data: variableData } = useQuery<{ variablesPagination?: { items?: Array<{ id: string; name: string }> } }>(
    GET_VARIABLES_LITE,
    { variables: { page: 1, limit: 100 }, skip: !(offerExisting && useExisting) },
  );
  const variables = variableData?.variablesPagination?.items ?? [];
  const approvalId = (part as { approval?: { id?: string } }).approval?.id;

  const effectiveName = useExisting ? existingName : name;
  const nameValid = useExisting ? existingName !== "" : isValidVariableName(name);
  const hasValue = useExisting ? existingName !== "" : value !== "";
  const mayStore = canWrite || useExisting;
  const canSave = !!approvalId && mayStore && nameValid && hasValue && !busy && !expired;
  const failureText = failureKey(failure);

  const post = async (replace: boolean) => {
    if (!canSave || submitting.current || denied.current) return;
    if (!sessionId) {
      setFailure({ kind: "failed" });
      return;
    }
    submitting.current = true;
    setBusy(true);
    setFailure(null);
    try {
      const token = await getToken();
      if (!token) {
        setFailure({ kind: "no_session" });
        return;
      }
      const response = await fetch(url, {
        method: "POST",
        cache: "no-store",
        headers: { "Content-Type": "application/json", Authorization: `Bearer ${token}` },
        body: JSON.stringify({
          session: sessionId,
          toolCallId: part.toolCallId,
          name: effectiveName,
          ...(useExisting ? { existing: true } : { value }),
          ...(provider ? { provider } : {}),
          replace,
        }),
      });
      const answer = mapSecretResponse(response.status, await response.json().catch(() => null));
      if (answer.kind === "stored") {
        setValue("");
        onSaved();
        // Only the id: the run route logs its request body.
        if (!denied.current) addToolApprovalResponse({ id: approvalId, approved: true });
      } else if (answer.kind === "exists") {
        setConfirmReplace(true);
      } else if (answer.kind === "not_pending") {
        setValue("");
        setExpired(true);
      } else {
        setFailure(answer);
      }
    } catch {
      // No message from the error: it could carry the request.
      setFailure({ kind: "failed" });
    } finally {
      submitting.current = false;
      setBusy(false);
    }
  };

  const deny = () => {
    if (submitting.current) return;
    denied.current = true;
    setValue("");
    if (approvalId) addToolApprovalResponse({ id: approvalId, approved: false });
  };

  const showInputs = !expired && mayStore;

  return (
    <Card className="mt-3 border-border bg-card">
      <CardHeader className="pb-3">
        <div className="flex items-start gap-2">
          <KeyRound aria-hidden="true" className="mt-0.5 size-4 shrink-0 text-muted-foreground" />
          <CardTitle className="text-base font-medium">{t("secret.title")}</CardTitle>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        {input.purpose && <TextBlock caption={t("secret.purposeLabel")} text={input.purpose} />}

        {expired && (
          <p role="alert" className="text-sm text-destructive">
            {t("secret.expired")}
          </p>
        )}
        {!expired && !canWrite && offerExisting && <p className="text-sm text-muted-foreground">{t("secret.readOnly")}</p>}
        {!expired && !canWrite && !offerExisting && (
          <p role="alert" className="text-sm text-destructive">
            {t("secret.noAccess")}
          </p>
        )}

        {showInputs && input.providerChoices.length > 0 && (
          <div className="space-y-1.5">
            <Label htmlFor={`secret-provider-${part.toolCallId}`}>{t("secret.providerLabel")}</Label>
            <select
              id={`secret-provider-${part.toolCallId}`}
              className={SELECT_CLASS}
              value={provider}
              onChange={(event) => setProvider(event.target.value)}
            >
              {input.providerChoices.map((choice) => (
                <option key={choice} value={choice}>
                  {webSearchProviderLabel(choice) ?? choice}
                </option>
              ))}
            </select>
          </div>
        )}

        {!expired && offerExisting && (
          <div className="flex items-center gap-2">
            <Switch
              id={`secret-existing-${part.toolCallId}`}
              checked={useExisting}
              disabled={!canWrite}
              onCheckedChange={(checked) => {
                setUseExisting(checked);
                setConfirmReplace(false);
                setFailure(null);
              }}
            />
            <Label htmlFor={`secret-existing-${part.toolCallId}`}>{t("secret.useExisting")}</Label>
          </div>
        )}

        {showInputs && useExisting && (
          <div className="space-y-1.5">
            <Label htmlFor={`secret-stored-${part.toolCallId}`}>{t("secret.existingLabel")}</Label>
            <select
              id={`secret-stored-${part.toolCallId}`}
              className={SELECT_CLASS}
              value={existingName}
              onChange={(event) => {
                setExistingName(event.target.value);
                setFailure(null);
              }}
            >
              <option value="">{t("secret.existingPlaceholder")}</option>
              {variables.map((variable) => (
                <option key={variable.id} value={variable.name}>
                  {variable.name}
                </option>
              ))}
            </select>
          </div>
        )}

        {showInputs && !useExisting && (
          <>
            <div className="space-y-1.5">
              <Label htmlFor={`secret-name-${part.toolCallId}`}>{t("secret.nameLabel")}</Label>
              <Input
                id={`secret-name-${part.toolCallId}`}
                value={name}
                autoComplete="off"
                spellCheck={false}
                aria-invalid={!nameValid || undefined}
                onChange={(event) => {
                  setName(event.target.value);
                  setConfirmReplace(false);
                  setFailure(null);
                }}
              />
              <p className={nameValid ? "text-xs text-muted-foreground" : "text-xs text-destructive"}>{t("secret.nameHint")}</p>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor={`secret-value-${part.toolCallId}`}>{t("secret.valueLabel")}</Label>
              <Input
                id={`secret-value-${part.toolCallId}`}
                type="password"
                // Chrome ignores "off" on password fields; these keep the
                // key out of every password manager.
                autoComplete="new-password"
                data-1p-ignore
                data-lpignore="true"
                data-form-type="other"
                spellCheck={false}
                value={value}
                onChange={(event) => setValue(event.target.value)}
              />
              <p className="text-xs text-muted-foreground">{t("secret.valueHint")}</p>
            </div>
          </>
        )}

        {confirmReplace && !expired && (
          <div role="alert" className="flex flex-wrap items-center justify-between gap-2 rounded-md border border-warning/40 px-3 py-2">
            <p className="text-sm">{t("secret.replaceQuestion")}</p>
            <div className="flex gap-2">
              <Button type="button" size="sm" disabled={busy} onClick={() => void post(true)}>
                {t("secret.replace")}
              </Button>
              <Button type="button" size="sm" variant="outline" onClick={() => setConfirmReplace(false)}>
                {t("secret.keepEditing")}
              </Button>
            </div>
          </div>
        )}

        {failureText && !expired && (
          <p role="alert" className="text-sm text-destructive">
            {t(failureText)}
          </p>
        )}

        <div className="flex flex-col gap-2 sm:flex-row">
          {showInputs && (
            <Button className="h-11 sm:h-9 sm:flex-1" disabled={!canSave} aria-busy={busy || undefined} onClick={() => void post(false)}>
              {busy ? t("secret.saving") : t("secret.save")}
            </Button>
          )}
          <Button
            variant="outline"
            className="h-11 text-destructive hover:text-destructive sm:h-9 sm:flex-1"
            disabled={busy}
            onClick={deny}
          >
            {tChat("approval.deny")}
          </Button>
        </div>
      </CardContent>
    </Card>
  );
}
