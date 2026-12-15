"use client";

/**
 * Companion server admin page. Read-only apart from "Check connection" and
 * "Off". It never shows, asks for, or stores the companion key: the setup
 * steps only name the settings.
 */

import { Loader2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { CopyField } from "@/components/primitives/copy-field";
import { PageHeader } from "@/components/primitives/page-header";
import { PageShell } from "@/components/primitives/page-shell";
import { RelativeTime } from "@/components/primitives/relative-time";
import { StatusDot, type StatusDotStatus } from "@/components/primitives/status-dot";
import { ConfigContext } from "@/components/shell/config-context";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { externalArtifactUrl, type CompanionStatus } from "@/lib/api/companion";
import { sharedArtifactsApi } from "@/lib/api/shared-artifacts";
import { useCompanionStatus, useReleasedArtifacts } from "@/lib/companion/use-companion";

const TONE: Record<CompanionStatus["state"], StatusDotStatus> = {
  connected: "success",
  unreachable: "warning",
  no_tunnel: "warning",
  not_configured: "muted",
};

export function CompanionPage() {
  const t = useTranslations("companion");
  const nav = useTranslations("navigation");
  const licensed = React.useContext(ConfigContext)?.entitlements?.rbac === true;
  const { status, loading, error, check } = useCompanionStatus(licensed);
  const released = useReleasedArtifacts(licensed && !!status && status.state !== "not_configured");
  const [offName, setOffName] = React.useState<string | null>(null);

  const header = (
    <PageHeader
      breadcrumb={{ href: "/artifacts", label: nav("artifacts") }}
      title={t("title")}
      description={t("description")}
    />
  );

  if (!licensed) {
    return (
      <PageShell>
        {header}
        <p className="text-sm text-muted-foreground">{t("needsLicence")}</p>
      </PageShell>
    );
  }

  if (error) {
    return (
      <PageShell>
        {header}
        <div className="flex flex-wrap items-center gap-3">
          <p className="text-sm text-destructive">{t("loadFailed")}</p>
          <RetryButton onClick={check} />
        </div>
      </PageShell>
    );
  }

  const checkButton = (
    <Button type="button" variant="outline" size="sm" onClick={check} disabled={loading}>
      {loading ? <Loader2 aria-hidden="true" className="mr-2 size-4 animate-spin" /> : null}
      {t("checkConnection")}
    </Button>
  );

  return (
    <PageShell>
      {header}
      {status ? (
        <Card>
          <CardContent className="space-y-4 p-6">
            <div className="flex items-center gap-2">
              <StatusDot status={TONE[status.state]} />
              <span className="text-sm font-medium">{heading(status, t)}</span>
            </div>
            {status.state === "not_configured" ? (
              <NotConfigured t={t} button={checkButton} />
            ) : (
              <div className="space-y-3">
                {status.state === "unreachable" ? (
                  <p className="text-sm text-muted-foreground">{t("unreachable.body", { host: status.host })}</p>
                ) : null}
                {status.state === "no_tunnel" ? (
                  <p className="text-sm text-muted-foreground">{t("noTunnel.body")}</p>
                ) : null}
                {checkButton}
              </div>
            )}
          </CardContent>
        </Card>
      ) : (
        <Loader2 aria-label={t("loading")} className="size-5 animate-spin text-muted-foreground" />
      )}

      {status && status.state !== "not_configured" ? (
        <Card>
          <CardContent className="space-y-4 p-6">
            <h2 className="text-base font-semibold">
              {t("released.heading", { count: released.items?.length ?? 0 })}
            </h2>
            {released.error ? (
              <div className="flex flex-wrap items-center gap-3">
                <p className="text-sm text-destructive">{t("loadFailed")}</p>
                <RetryButton onClick={released.refetch} />
              </div>
            ) : released.items && released.items.length === 0 ? (
              <p className="text-sm text-muted-foreground">{t("released.empty")}</p>
            ) : (
              <ul className="divide-y">
                {(released.items ?? []).map((item) => (
                  <li key={item.name} className="flex flex-col gap-2 py-3 md:flex-row md:items-center md:gap-4">
                    <div className="min-w-0 md:w-64">
                      <p className="truncate text-sm font-medium">{item.name}</p>
                      {item.teams.map((team) => (
                        <p key={team.id} className="text-xs text-muted-foreground">
                          {t("released.team", { name: team.name, users: team.users })}
                        </p>
                      ))}
                    </div>
                    <CopyField
                      className="md:flex-1"
                      label={t("released.copyUrl")}
                      value={externalArtifactUrl(status.host, item.name)}
                    />
                    <Button type="button" variant="outline" size="sm" onClick={() => setOffName(item.name)}>
                      {t("released.off")}
                    </Button>
                  </li>
                ))}
              </ul>
            )}
            <p className="text-xs text-muted-foreground">{t("released.footer")}</p>
          </CardContent>
        </Card>
      ) : null}

      <ConfirmDialog
        open={offName !== null}
        onOpenChange={(open) => {
          if (!open) setOffName(null);
        }}
        title={t("released.offTitle", { name: offName ?? "" })}
        description={t("released.offDescription")}
        confirmLabel={t("released.offConfirm")}
        onConfirm={async () => {
          if (!offName) return;
          try {
            await sharedArtifactsApi.update(offName, { external_access: false });
          } catch (err) {
            toast.error(t("released.offFailed"), {
              description: err instanceof Error ? err.message : undefined,
            });
            throw err;
          }
          released.refetch();
        }}
      />
    </PageShell>
  );
}

type T = ReturnType<typeof useTranslations<"companion">>;

function heading(status: CompanionStatus, t: T) {
  switch (status.state) {
    case "not_configured":
      return t("notConfigured.heading");
    case "unreachable":
      return t("unreachable.heading", { host: status.host });
    case "no_tunnel":
      return t("noTunnel.heading", { host: status.host });
    case "connected":
      return t.rich("connected", {
        host: status.host,
        version: status.version,
        time: () => <RelativeTime date={status.checkedAt} />,
      });
  }
}

function NotConfigured({ t, button }: { t: T; button: React.ReactNode }) {
  const hostname = "<hostname>";
  const key = "<key printed by deploy.sh>";
  const envLines = `${t("notConfigured.step2Host", { hostname })}\n${t("notConfigured.step2Key", { key })}`;
  return (
    <div className="space-y-4">
      <p className="text-sm text-muted-foreground">{t("notConfigured.body")}</p>
      <ol className="space-y-4 text-sm">
        <li className="space-y-1">
          <p>{t("notConfigured.step1")}</p>
          <CopyField value={t("notConfigured.step1Command", { hostname })} />
        </li>
        <li className="space-y-1">
          <p>{t("notConfigured.step2")}</p>
          <CopyField value={envLines} />
        </li>
        <li className="flex flex-wrap items-center gap-3">
          <span>{t("notConfigured.step3")}</span>
          {button}
        </li>
      </ol>
    </div>
  );
}

function RetryButton({ onClick }: { onClick: () => void }) {
  const t = useTranslations("common");
  return (
    <Button type="button" variant="outline" size="sm" onClick={onClick}>
      {t("retry")}
    </Button>
  );
}
