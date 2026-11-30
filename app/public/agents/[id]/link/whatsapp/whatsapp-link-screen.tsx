"use client";

import { SessionProvider, signOut } from "next-auth/react";
import { useLocale, useTranslations } from "next-intl";
import QRCode from "qrcode";
import * as React from "react";
import { toast } from "sonner";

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
import { Alert } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import {
  ChannelApiError,
  type CustomerLink,
  whatsappChannelApi,
} from "@/lib/api/whatsapp-channel";
import { linkPageAuthUrl } from "@/lib/public-agents/auth-destination";

import {
  expiryFrom,
  formatCountdown,
  isSessionExpired,
  type LinkView,
  secondsLeft,
  viewForError,
} from "./link-model";
import { useCodePolling } from "./use-code-polling";

export function WhatsAppLinkScreen(props: { agentId: string; agentName: string }) {
  return (
    <SessionProvider>
      <LinkScreen {...props} />
    </SessionProvider>
  );
}

function LinkScreen({ agentId, agentName }: { agentId: string; agentName: string }) {
  const t = useTranslations("publicAgents.whatsappLink");
  const locale = useLocale();
  const [view, setView] = React.useState<LinkView>({ kind: "loading" });
  const [links, setLinks] = React.useState<CustomerLink[]>([]);
  const [available, setAvailable] = React.useState(true);
  const [expired, setExpired] = React.useState(false);
  const [busy, setBusy] = React.useState(false);
  const [qr, setQr] = React.useState<string | null>(null);
  const [now, setNow] = React.useState(() => Date.now());
  const [target, setTarget] = React.useState<CustomerLink | null>(null);
  const [linksFailed, setLinksFailed] = React.useState(false);
  const [reload, setReload] = React.useState(0);
  const [linkedNumber, setLinkedNumber] = React.useState<string | null>(null);
  const issuing = React.useRef(false);
  const signingOut = React.useRef(false);

  /**
   * On a 401 the backend no longer accepts the user. The web session may still
   * be valid, and the sign-in page would send a signed-in user straight back
   * here, so end it first; then sign-in shows its form. Runs once, however many
   * calls fail. True for a 401.
   */
  const signInAgain = React.useCallback(
    (error: unknown) => {
      if (!isSessionExpired(error)) return false;
      if (!signingOut.current) {
        signingOut.current = true;
        void signOut({ callbackUrl: linkPageAuthUrl(agentId) });
      }
      return true;
    },
    [agentId],
  );

  React.useEffect(() => {
    let cancelled = false;
    // A load that finishes while a code is shown never replaces the code view.
    const unlessCode = (next: LinkView) => (v: LinkView) => (v.kind === "code" ? v : next);
    whatsappChannelApi
      .customerLinks(agentId)
      .then((res) => {
        if (cancelled) return;
        setLinksFailed(false);
        setLinks(res.links);
        setAvailable(res.available);
        setView(
          unlessCode(
            !res.available && res.links.length === 0
              ? { kind: "unavailable" }
              : { kind: "ready", links: res.links },
          ),
        );
      })
      .catch((error) => {
        if (cancelled || signInAgain(error)) return;
        setLinksFailed(true);
        if (error instanceof ChannelApiError && error.status === 404) {
          // An older backend without this route: the list is unknown, issueCode decides.
          setAvailable(true);
          setView(unlessCode({ kind: "ready", links: [] }));
          return;
        }
        setView(unlessCode(viewForError(error, [])));
      });
    return () => {
      cancelled = true;
    };
  }, [agentId, reload, signInAgain]);

  const expiresAt = view.kind === "code" ? view.expiresAt : null;
  const waUrl = view.kind === "code" ? view.waUrl : null;
  const known = view.kind === "code" ? view.links : [];

  useCodePolling(
    agentId,
    expiresAt,
    known,
    (current, added) => {
      setLinks(current);
      setLinksFailed(false);
      if (!added) return;
      setLinkedNumber(added.identityMasked);
      setView((v) => (v.kind === "code" ? { kind: "ready", links: current } : v));
    },
    signInAgain,
  );

  // The countdown is derived from the stored expiry, never counted down.
  React.useEffect(() => {
    if (expiresAt === null) return;
    const tick = () => {
      const current = Date.now();
      setNow(current);
      if (secondsLeft(expiresAt, current) === 0) {
        setExpired(true);
        setView((v) => (v.kind === "code" ? { kind: "ready", links: v.links } : v));
      }
    };
    const id = setInterval(tick, 1000);
    document.addEventListener("visibilitychange", tick);
    return () => {
      clearInterval(id);
      document.removeEventListener("visibilitychange", tick);
    };
  }, [expiresAt]);

  React.useEffect(() => {
    setQr(null);
    if (!waUrl) return;
    let cancelled = false;
    QRCode.toDataURL(waUrl, { margin: 1, width: 220 })
      .then((url) => {
        if (!cancelled) setQr(url);
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [waUrl]);

  async function getCode() {
    if (issuing.current) return;
    issuing.current = true;
    setBusy(true);
    setExpired(false);
    setLinkedNumber(null);
    try {
      const res = await whatsappChannelApi.issueCode(agentId);
      setLinks(res.links);
      setLinksFailed(false);
      setNow(Date.now());
      setView({
        kind: "code",
        links: res.links,
        code: res.code,
        waUrl: res.waUrl,
        expiresAt: expiryFrom(Date.now(), res.expiresInSeconds),
      });
    } catch (error) {
      if (!signInAgain(error)) setView(viewForError(error, links));
    } finally {
      issuing.current = false;
      setBusy(false);
    }
  }

  async function confirmUnlink() {
    if (!target) return;
    const removing = target;
    setTarget(null);
    try {
      await whatsappChannelApi.unlink(agentId, removing.id);
      setLinks((current) => current.filter((l) => l.id !== removing.id));
      toast.success(t("unlinked"));
    } catch (error) {
      if (signInAgain(error)) return;
      toast.error(t(error instanceof ChannelApiError && error.status === 429 ? "rateLimited" : "failed"));
    }
  }

  const formatDate = (iso: string) =>
    new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(new Date(iso));

  const notice =
    view.kind === "ready" && view.notice ? t(view.notice) : expired && view.kind === "ready" ? t("expired") : null;

  const linkedCard = (
    <Card>
      <CardHeader>
        <CardTitle className="text-base">{t("linkedTitle")}</CardTitle>
      </CardHeader>
      <CardContent>
        {linksFailed ? (
          <div className="space-y-2">
            <p role="alert" className="text-sm text-destructive">
              {t("loadFailed")}
            </p>
            <Button variant="outline" size="sm" onClick={() => setReload((n) => n + 1)}>
              {t("retry")}
            </Button>
          </div>
        ) : links.length === 0 ? (
          <p className="text-sm text-muted-foreground">{t("linkedEmpty")}</p>
        ) : (
          <ul className="divide-y">
            {links.map((l) => (
              <li key={l.id} className="flex items-center justify-between gap-3 py-2">
                <div className="min-w-0">
                  <p className="truncate font-mono text-sm">{l.identityMasked}</p>
                  <p className="text-xs text-muted-foreground">
                    {Date.parse(l.expires_at) <= now
                      ? t("linkExpired")
                      : t("validUntil", { date: formatDate(l.expires_at) })}
                  </p>
                </div>
                <Button variant="outline" size="sm" onClick={() => setTarget(l)}>
                  {t("unlink")}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );

  return (
    <main className="flex min-h-dvh justify-center p-4 sm:p-8">
      <div className="w-full max-w-md space-y-4">
        <header className="space-y-1">
          <h1 className="text-xl font-semibold">
            {t("title")}
            <span className="block break-words text-base font-normal text-muted-foreground">
              {agentName}
            </span>
          </h1>
          <p className="text-sm text-muted-foreground">{t("intro", { agent: agentName })}</p>
        </header>

        {view.kind === "loading" && (
          <p role="status" className="text-sm text-muted-foreground">
            {t("title")}…
          </p>
        )}

        {(view.kind === "unavailable" || view.kind === "noAccess") && (
          <Alert>
            <p className="font-medium">{t(`${view.kind}.title`)}</p>
            <p className="text-sm text-muted-foreground">{t(`${view.kind}.description`)}</p>
          </Alert>
        )}

        {/* Unlinking stays reachable without access to the assistant. */}
        {view.kind === "noAccess" && links.length > 0 && linkedCard}

        {(view.kind === "ready" || view.kind === "code") && (
          <>
            {!available && (
              <Alert>
                <p className="text-sm">{t("unavailable.description")}</p>
              </Alert>
            )}
            {notice && (
              <Alert variant={view.kind === "ready" && view.notice ? "destructive" : "default"}>
                <p className="text-sm">{notice}</p>
              </Alert>
            )}
            {linkedNumber && view.kind === "ready" && (
              <Alert>
                <p className="text-sm">{t("linkedNow", { number: linkedNumber })}</p>
              </Alert>
            )}

            {view.kind === "code" ? (
              <Card>
                <CardContent className="space-y-4 pt-6">
                  <p className="text-sm">{t("step1", { agent: agentName })}</p>
                  <div className="flex items-center gap-2">
                    <p className="select-all break-all font-mono text-3xl font-semibold tracking-wider">
                      {view.code}
                    </p>
                    <CopyButton code={view.code} />
                  </div>
                  <p className="text-sm text-muted-foreground">
                    {t("expiresIn", { time: formatCountdown(secondsLeft(view.expiresAt, now)) })}
                  </p>
                  {view.waUrl ? (
                    <div className="space-y-3">
                      <Button asChild className="w-full">
                        <a href={view.waUrl} target="_blank" rel="noopener noreferrer">
                          {t("openWhatsapp")}
                        </a>
                      </Button>
                      {qr && (
                        <div className="flex flex-col items-center gap-2">
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={qr}
                            width={220}
                            height={220}
                            alt={t("scanHint")}
                            className="rounded-md bg-white"
                          />
                          <p className="text-xs text-muted-foreground">{t("scanHint")}</p>
                        </div>
                      )}
                    </div>
                  ) : (
                    <p className="text-sm">{t("manualHint", { agent: agentName })}</p>
                  )}
                  <p className="text-xs text-muted-foreground">{t("safety")}</p>
                </CardContent>
              </Card>
            ) : (
              available && (
                <Button onClick={getCode} disabled={busy} className="w-full">
                  {t(expired ? "newCode" : "getCode")}
                </Button>
              )
            )}

            {linkedCard}
          </>
        )}

        <a
          href={`/public/agents/${encodeURIComponent(agentId)}`}
          className="inline-block text-sm text-muted-foreground underline underline-offset-4 hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring"
        >
          {t("backToChat")}
        </a>
      </div>

      <AlertDialog open={target !== null} onOpenChange={(open) => !open && setTarget(null)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("unlinkConfirm", { number: target?.identityMasked ?? "" })}</AlertDialogTitle>
            <AlertDialogDescription className="sr-only">{t("linkedTitle")}</AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction onClick={confirmUnlink}>{t("unlink")}</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </main>
  );
}

function CopyButton({ code }: { code: string }) {
  const t = useTranslations("publicAgents.whatsappLink");
  const [done, setDone] = React.useState(false);
  return (
    <Button
      variant="outline"
      size="sm"
      onClick={() => {
        navigator.clipboard?.writeText(code).then(
          () => setDone(true),
          () => {},
        );
      }}
    >
      {done ? t("copied") : t("copy")}
    </Button>
  );
}
