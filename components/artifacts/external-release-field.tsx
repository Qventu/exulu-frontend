"use client";

/**
 * The switch "Release externally via companion server" of the sharing form.
 * Only a super admin sees it, and only then is the companion status asked for.
 */

import Link from "next/link";
import { useTranslations } from "next-intl";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { CopyField } from "@/components/primitives/copy-field";
import { ConfigContext } from "@/components/shell/config-context";
import { Label } from "@/components/ui/label";
import { Switch } from "@/components/ui/switch";
import { externalArtifactUrl, type CompanionStatus } from "@/lib/api/companion";
import { useCompanionStatus } from "@/lib/companion/use-companion";

export interface ExternalReleaseFieldProps {
  shareName: string;
  value: boolean;
  onChange: (next: boolean) => void;
  blocker: "needs_team" | null;
  disabled?: boolean;
  /**
   * An already-loaded status (null while loading): the field then makes no
   * request of its own. Omit it and the field asks for the status itself.
   */
  status?: CompanionStatus | null;
}

export function ExternalReleaseField({ shareName, value, onChange, blocker, disabled = false, status: givenStatus }: ExternalReleaseFieldProps) {
  const t = useTranslations("artifacts.externalRelease");
  const viewerIsSuperAdmin = React.useContext(UserContext)?.user?.super_admin === true;
  const licensed = React.useContext(ConfigContext)?.entitlements?.rbac === true;
  const own = useCompanionStatus(viewerIsSuperAdmin && givenStatus === undefined);
  const status = givenStatus === undefined ? own.status : givenStatus;

  if (!viewerIsSuperAdmin) {
    // The blocker and the reason for it are for everyone: Save is disabled
    // for them too. They cannot change the release, so nothing is auto-sent.
    if (blocker !== "needs_team" && !value) return null;
    return (
      <div className="space-y-1">
        {blocker === "needs_team" && <p className="text-xs text-destructive">{t("needsTeam")}</p>}
        {value && <p className="text-xs text-muted-foreground">{t("onlySuperAdmin")}</p>}
      </div>
    );
  }

  const connected = status?.state === "connected";
  const id = "artifact-external-release";

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between gap-4">
        <Label htmlFor={id}>{t("label")}</Label>
        <Switch id={id} checked={value} onCheckedChange={onChange} disabled={disabled || (!value && (!connected || !licensed))} />
      </div>
      {!licensed ? (
        <p className="text-xs text-muted-foreground">{t("needsLicence")}</p>
      ) : !connected ? (
        <p className="text-xs text-muted-foreground">
          {t("notConnected")}{" "}
          <Link href="/companion" className="underline">
            {t("openSettings")}
          </Link>
        </p>
      ) : null}
      {blocker === "needs_team" && <p className="text-xs text-destructive">{t("needsTeam")}</p>}
      {value && status?.state === "connected" && (
        <div className="space-y-1">
          <p className="text-xs text-muted-foreground">{t("reachableAt")}</p>
          <CopyField value={externalArtifactUrl(status.host, shareName)} />
        </div>
      )}
    </div>
  );
}
