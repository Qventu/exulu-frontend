"use client";

/**
 * WhatsApp channel section.
 *
 * The channel is its own REST resource, so this section loads and saves
 * itself and is NOT part of the agent form's save bar. Secrets (access token,
 * app secret) are write-only: never read back, cleared after a save. The
 * verify token exists only in `verifyToken` state while its dialog is open.
 */

import { Check, Copy, Loader2, X } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { ConfigContext } from "@/components/shell/config-context";
import { Alert, AlertDescription } from "@/components/ui/alert";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";
import { Switch } from "@/components/ui/switch";
import {
  ChannelApiError,
  whatsappChannelApi,
  type ChannelLink,
  type ChannelLocale,
  type ChannelState,
} from "@/lib/api/whatsapp-channel";

import { ChannelLinks } from "./channels-links";
import {
  enableRefusalKey,
  formFrom,
  hasUsableSecrets,
  lockReason,
  saveBody,
  validate,
  type ChannelForm,
} from "./channels-model";
import { ChannelTokenDialog } from "./channels-token-dialog";
import type { EditorSectionProps } from "./types";

type Errors = Partial<Record<keyof ChannelForm, string>>;

const FORM_FIELDS: ReadonlyArray<keyof ChannelForm> = [
  "phoneNumberId",
  "displayNumber",
  "linkTtlDays",
  "sessionIdleHours",
  "locale",
  "accessToken",
  "appSecret",
];

/** The backend names a field plainly or by path ("config.phoneNumberId"). */
function formFieldOf(field: string | undefined): keyof ChannelForm | null {
  const last = field?.split(".").pop();
  return FORM_FIELDS.find((f) => f === last) ?? null;
}

export function ChannelsSection({ agent, editor }: EditorSectionProps) {
  const config = React.useContext(ConfigContext);
  const entitled = config?.entitlements?.channels === true;
  // Hooks of the real section live below, so an unentitled editor mounts
  // nothing and calls nothing.
  if (!entitled) return null;
  return (
    <ChannelsBody
      agentId={agent.id}
      agentDirty={editor.dirty}
      workersRunning={config?.workers?.enabled === true}
    />
  );
}

function ChannelsBody({
  agentId,
  agentDirty,
  workersRunning,
}: {
  agentId: string;
  agentDirty: boolean;
  workersRunning: boolean;
}) {
  const t = useTranslations("agents.editor.channels");
  const tSection = useTranslations("agents.editor.sections");
  const tGuest = useTranslations("agents.editor.guestAccess");
  // Labels of the guest access section, so the instructions cannot drift.
  const guestLabels = {
    sectionLabel: tSection("guestAccess"),
    enableLabel: tGuest("enableLabel"),
    modeLabel: tGuest("modeLabel"),
    modeOption: tGuest("modeLogin"),
  };

  const [state, setState] = React.useState<ChannelState | null>(null);
  const [loadFailed, setLoadFailed] = React.useState(false);
  const [links, setLinks] = React.useState<ChannelLink[]>([]);
  const [linksFailed, setLinksFailed] = React.useState(false);
  const [form, setForm] = React.useState<ChannelForm>(() => formFrom(null));
  const [errors, setErrors] = React.useState<Errors>({});
  const [saving, setSaving] = React.useState(false);
  const [busy, setBusy] = React.useState(false); // enable / rotate / revoke
  const [verifyToken, setVerifyToken] = React.useState<string | null>(null);
  const [rotateOpen, setRotateOpen] = React.useState(false);
  const [testing, setTesting] = React.useState(false);
  const [testResult, setTestResult] = React.useState<{ ok: boolean; detail: string } | null>(null);
  const [enableError, setEnableError] = React.useState<string | null>(null);
  const [urlCopied, setUrlCopied] = React.useState(false);

  const channel = state?.channel ?? null;

  const loadLinks = React.useCallback(async () => {
    try {
      setLinks(await whatsappChannelApi.links(agentId));
      setLinksFailed(false);
    } catch {
      setLinksFailed(true);
    }
  }, [agentId]);

  const loadSeq = React.useRef(0);
  const loaded = React.useRef(false);
  // Foreground loads in flight; the background refresh waits for them.
  const [foregroundLoads, setForegroundLoads] = React.useState(0);

  /**
   * Reads the saved state; `resetForm` replaces the field values with it.
   * Only the latest load applies. A background load never starts while a
   * foreground one runs, so it never makes a foreground result stale. A failed
   * background load keeps a loaded section as it is; with nothing loaded yet
   * it ends in the load error with retry.
   */
  const load = React.useCallback(
    async (resetForm: boolean, background = false) => {
      const seq = ++loadSeq.current;
      if (!background) setForegroundLoads((n) => n + 1);
      try {
        const next = await whatsappChannelApi.get(agentId);
        if (seq !== loadSeq.current) return;
        loaded.current = true;
        setState(next);
        setLoadFailed(false);
        if (resetForm) setForm(formFrom(next.channel));
        if (next.channel) await loadLinks();
        else setLinks([]);
      } catch {
        if (seq === loadSeq.current && (!background || !loaded.current)) setLoadFailed(true);
      } finally {
        if (!background) setForegroundLoads((n) => n - 1);
      }
    },
    [agentId, loadLinks],
  );

  React.useEffect(() => {
    void load(true);
  }, [load]);

  // `canEnable` describes the SAVED agent: when the agent goes from unsaved to
  // saved, read it again, in the background and only once no channel load,
  // save, toggle, rotate or revoke runs. The typed field values stay as they are.
  const wasAgentDirty = React.useRef(agentDirty);
  const refreshPending = React.useRef(false);
  React.useEffect(() => {
    if (wasAgentDirty.current && !agentDirty) refreshPending.current = true;
    wasAgentDirty.current = agentDirty;
    if (refreshPending.current && foregroundLoads === 0 && !saving && !busy) {
      refreshPending.current = false;
      void load(false, true);
    }
  }, [agentDirty, foregroundLoads, saving, busy, load]);

  const lock = lockReason({ entitled: true, canEnable: state?.canEnable ?? null });
  const locked = lock !== null;
  const fieldsDisabled = locked || saving;

  const saved = formFrom(channel);
  const fieldsDirty = FORM_FIELDS.some((f) => form[f] !== saved[f]);

  const setField = <K extends keyof ChannelForm>(key: K, value: ChannelForm[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    setErrors((e) => (e[key] ? { ...e, [key]: undefined } : e));
  };

  const onSave = async () => {
    const found = validate(form, channel);
    setErrors(found);
    if (Object.keys(found).length > 0) return;
    setSaving(true);
    try {
      const res = await whatsappChannelApi.save(
        agentId,
        saveBody(form, channel?.config.texts ?? {}),
      );
      // Secrets are write-only: drop both inputs as soon as the server has them.
      setForm((f) => ({ ...f, accessToken: "", appSecret: "" }));
      if (res.verifyToken) setVerifyToken(res.verifyToken);
      setTestResult(null);
      setEnableError(null);
      await load(true);
      toast.success(t("saved"));
    } catch (err) {
      const apiErr = err instanceof ChannelApiError ? err : null;
      const field = apiErr?.status === 400 ? formFieldOf(apiErr.field) : null;
      if (field) setErrors({ [field]: "rejected" });
      else toast.error(t("errors.saveFailed"));
    } finally {
      setSaving(false);
    }
  };

  const onToggle = async (enabled: boolean) => {
    setBusy(true);
    setEnableError(null);
    try {
      const res = await whatsappChannelApi.save(agentId, { enabled });
      // Only `enabled` belongs to the toggle; the rest of a late answer could
      // be older than the config now loaded.
      setState((s) =>
        s?.channel ? { ...s, channel: { ...s.channel, enabled: res.channel.enabled } } : s,
      );
    } catch (err) {
      if (err instanceof ChannelApiError && err.status === 409) {
        setEnableError(`cannotEnable.${enableRefusalKey(err.reason)}`);
      } else {
        setEnableError("enable.failed");
      }
    } finally {
      setBusy(false);
    }
  };

  const onRotate = async () => {
    setRotateOpen(false);
    setBusy(true);
    try {
      const res = await whatsappChannelApi.rotateVerifyToken(agentId);
      setVerifyToken(res.verifyToken);
    } catch {
      toast.error(t("errors.generic"));
    } finally {
      setBusy(false);
    }
  };

  const onTest = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      setTestResult(await whatsappChannelApi.test(agentId));
    } catch {
      setTestResult({ ok: false, detail: t("test.failed") });
    } finally {
      setTesting(false);
    }
  };

  const onRevoke = async (link: ChannelLink) => {
    setBusy(true);
    try {
      await whatsappChannelApi.revokeLink(agentId, link.id);
      toast.success(t("links.revoked_toast"));
      await loadLinks();
    } catch {
      toast.error(t("links.revokeFailed"));
    } finally {
      setBusy(false);
    }
  };

  const copyUrl = async (url: string) => {
    try {
      await navigator.clipboard.writeText(url);
      setUrlCopied(true);
      setTimeout(() => setUrlCopied(false), 2000);
    } catch {
      // The input is selectable; copy by hand.
    }
  };

  const textField = (
    key: "phoneNumberId" | "displayNumber" | "linkTtlDays" | "sessionIdleHours",
    hint: boolean,
    inputMode?: "numeric",
  ) => (
    <div className="space-y-2">
      <Label htmlFor={`channel-${key}`}>{t(`fields.${key}`)}</Label>
      <Input
        id={`channel-${key}`}
        value={form[key]}
        inputMode={inputMode}
        disabled={fieldsDisabled}
        aria-invalid={errors[key] ? true : undefined}
        onChange={(e) => setField(key, e.target.value)}
      />
      {errors[key] ? (
        <p className="text-xs text-destructive">{t(`errors.${errors[key]}`)}</p>
      ) : hint ? (
        <p className="text-xs text-muted-foreground">{t(`fields.${key}Hint`)}</p>
      ) : null}
    </div>
  );

  const secretsUsable = hasUsableSecrets(channel);
  const secretsUnreadable = !!channel?.hasSecrets && channel.needsCredentials;

  // "new-password" and the password-manager opt-outs keep a saved login
  // password out of these fields ("off" is ignored on password inputs).
  const secretField = (key: "accessToken" | "appSecret") => (
    <div className="space-y-2">
      <Label htmlFor={`channel-${key}`}>{t(`fields.${key}`)}</Label>
      <Input
        id={`channel-${key}`}
        type="password"
        autoComplete="new-password"
        data-1p-ignore
        data-lpignore="true"
        value={form[key]}
        placeholder={secretsUsable ? t("fields.secretStored") : undefined}
        disabled={fieldsDisabled}
        aria-invalid={errors[key] ? true : undefined}
        onChange={(e) => setField(key, e.target.value)}
      />
      {errors[key] ? (
        <p className="text-xs text-destructive">{t(`errors.${errors[key]}`)}</p>
      ) : (
        <p className="text-xs text-muted-foreground">{t("fields.secretHint")}</p>
      )}
      {key === "accessToken" && (
        <p className="text-xs text-muted-foreground">{t("fields.accessTokenHint")}</p>
      )}
    </div>
  );

  return (
    <section id="channels" className="scroll-mt-20 space-y-4">
      <div className="space-y-1">
        <h2 className="text-lg font-medium">{tSection("channels")}</h2>
        <p className="text-sm text-muted-foreground">{t("description")}</p>
        <p className="text-sm text-muted-foreground">{t("privacy")}</p>
      </div>

      <div className="space-y-6 rounded-lg border p-4">
        {loadFailed ? (
          <Alert variant="destructive">
            <AlertDescription className="flex items-center justify-between gap-4">
              <span>{t("loadError")}</span>
              <Button type="button" variant="outline" size="sm" onClick={() => void load(true)}>
                {t("retry")}
              </Button>
            </AlertDescription>
          </Alert>
        ) : !state ? (
          <p className="text-sm text-muted-foreground">{t("loading")}</p>
        ) : (
          <>
            {locked && (
              <Alert variant="warning">
                <AlertDescription className="space-y-1">
                  <p>{t(`lock.${lock}`, guestLabels)}</p>
                  {agentDirty && <p>{t("lock.saveAgentFirst")}</p>}
                </AlertDescription>
              </Alert>
            )}

            {!workersRunning && (
              <Alert variant="warning">
                <AlertDescription>{t("workersOff")}</AlertDescription>
              </Alert>
            )}

            {secretsUnreadable && (
              <Alert variant="warning">
                <AlertDescription>{t("fields.secretsUnreadable")}</AlertDescription>
              </Alert>
            )}

            <div className="grid gap-4 sm:grid-cols-2">
              {textField("phoneNumberId", true, "numeric")}
              {textField("displayNumber", true)}
              {secretField("accessToken")}
              {secretField("appSecret")}
              {textField("linkTtlDays", true, "numeric")}
              {textField("sessionIdleHours", true, "numeric")}
              <div className="space-y-2">
                <Label htmlFor="channel-locale">{t("fields.locale")}</Label>
                <Select
                  value={form.locale}
                  disabled={fieldsDisabled}
                  onValueChange={(v) => setField("locale", v as ChannelLocale)}
                >
                  <SelectTrigger id="channel-locale">
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent>
                    <SelectItem value="de">{t("fields.localeDe")}</SelectItem>
                    <SelectItem value="en">{t("fields.localeEn")}</SelectItem>
                  </SelectContent>
                </Select>
                {errors.locale && (
                  <p className="text-xs text-destructive">{t(`errors.${errors.locale}`)}</p>
                )}
              </div>
            </div>

            <Button type="button" disabled={fieldsDisabled || busy} onClick={() => void onSave()}>
              {saving && <Loader2 className="size-4 animate-spin" />}
              {saving ? t("saving") : t("save")}
            </Button>

            <div className="space-y-3 border-t pt-4">
              <h3 className="text-sm font-medium">{t("webhook.title")}</h3>
              {!channel ? (
                <p className="text-sm text-muted-foreground">{t("webhook.afterSave")}</p>
              ) : state.webhookUrl ? (
                <div className="space-y-2">
                  <Label htmlFor="channel-webhook-url">{t("webhook.urlLabel")}</Label>
                  <div className="flex items-center gap-2">
                    <Input
                      id="channel-webhook-url"
                      readOnly
                      value={state.webhookUrl}
                      className="font-mono text-xs"
                    />
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void copyUrl(state.webhookUrl!)}
                    >
                      {urlCopied ? <Check className="size-4" /> : <Copy className="size-4" />}
                      {urlCopied ? t("webhook.copied") : t("webhook.copy")}
                    </Button>
                  </div>
                </div>
              ) : (
                <Alert variant="warning">
                  <AlertDescription>{t("webhook.noPublicAddress")}</AlertDescription>
                </Alert>
              )}
              <ol className="list-decimal space-y-1 pl-5 text-sm text-muted-foreground">
                <li>{t("webhook.step1")}</li>
                <li>{t("webhook.step2")}</li>
                <li>{t("webhook.step3")}</li>
              </ol>
              <Button
                type="button"
                variant="outline"
                size="sm"
                disabled={!channel || saving || busy}
                onClick={() => setRotateOpen(true)}
              >
                {t("webhook.rotate")}
              </Button>
            </div>

            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center gap-3">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!channel || fieldsDirty || testing || saving}
                  onClick={() => void onTest()}
                >
                  {testing && <Loader2 className="size-4 animate-spin" />}
                  {testing ? t("test.testing") : t("test.button")}
                </Button>
                {!channel ? (
                  <span className="text-xs text-muted-foreground">{t("test.hint")}</span>
                ) : fieldsDirty ? (
                  // The test uses the stored credentials, not the typed ones.
                  <span className="text-xs text-muted-foreground">{t("enable.saveFirst")}</span>
                ) : null}
              </div>
              {testResult && (
                <p
                  role="status"
                  data-result={testResult.ok ? "ok" : "error"}
                  className={`flex items-center gap-2 text-sm ${
                    testResult.ok ? "text-success" : "text-destructive"
                  }`}
                >
                  {testResult.ok ? <Check className="size-4" /> : <X className="size-4" />}
                  <span>{testResult.detail}</span>
                </p>
              )}
            </div>

            <div className="space-y-2 border-t pt-4">
              <div className="flex items-center justify-between gap-4">
                <div className="space-y-1">
                  <Label htmlFor="channel-enabled">{t("enable.label")}</Label>
                  <p className="text-xs text-muted-foreground">
                    {!channel || fieldsDirty ? t("enable.saveFirst") : t("enable.hint")}
                  </p>
                </div>
                <Switch
                  id="channel-enabled"
                  checked={channel?.enabled ?? false}
                  disabled={
                    !channel ||
                    fieldsDirty ||
                    saving ||
                    busy ||
                    (locked && !channel.enabled)
                  }
                  onCheckedChange={(v) => void onToggle(v)}
                />
              </div>
              {enableError && (
                <Alert variant="destructive">
                  <AlertDescription>{(t as (key: string, values?: Record<string, string>) => string)(enableError, guestLabels)}</AlertDescription>
                </Alert>
              )}
            </div>

            {channel && (
              <div className="space-y-3 border-t pt-4">
                <h3 className="text-sm font-medium">{t("links.title")}</h3>
                {linksFailed ? (
                  <div className="flex items-center gap-3">
                    <p className="text-sm text-destructive">{t("links.loadError")}</p>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      onClick={() => void loadLinks()}
                    >
                      {t("retry")}
                    </Button>
                  </div>
                ) : (
                  <ChannelLinks links={links} disabled={busy} onRevoke={onRevoke} />
                )}
              </div>
            )}
          </>
        )}
      </div>

      <ChannelTokenDialog token={verifyToken} onDone={() => setVerifyToken(null)} />

      <AlertDialog open={rotateOpen} onOpenChange={setRotateOpen}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("webhook.rotateTitle")}</AlertDialogTitle>
            <AlertDialogDescription>{t("webhook.rotateBody")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("webhook.cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={() => void onRotate()}>
              {t("webhook.rotateConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </section>
  );
}
