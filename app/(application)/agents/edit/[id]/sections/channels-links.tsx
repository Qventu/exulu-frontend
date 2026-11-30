"use client";

/** The customers' linked numbers, with a confirmed revoke per row. */

import { useLocale, useTranslations } from "next-intl";
import * as React from "react";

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
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Table,
  TableBody,
  TableCell,
  TableHead,
  TableHeader,
  TableRow,
} from "@/components/ui/table";
import type { ChannelLink } from "@/lib/api/whatsapp-channel";

const STATE_VARIANT = {
  valid: "success",
  expired: "secondary",
  revoked: "destructive",
} as const;

export function ChannelLinks({
  links,
  disabled,
  onRevoke,
}: {
  links: ChannelLink[];
  disabled: boolean;
  onRevoke: (link: ChannelLink) => Promise<void>;
}) {
  const t = useTranslations("agents.editor.channels.links");
  const locale = useLocale();
  const [pending, setPending] = React.useState<ChannelLink | null>(null);

  const date = (iso: string | null) =>
    iso ? new Date(iso).toLocaleString(locale) : t("none");

  if (links.length === 0) {
    return <p className="text-sm text-muted-foreground">{t("empty")}</p>;
  }

  return (
    <>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>{t("number")}</TableHead>
            <TableHead>{t("user")}</TableHead>
            <TableHead>{t("linkedAt")}</TableHead>
            <TableHead>{t("validUntil")}</TableHead>
            <TableHead>{t("lastSeen")}</TableHead>
            <TableHead>{t("state")}</TableHead>
            <TableHead />
          </TableRow>
        </TableHeader>
        <TableBody>
          {links.map((link) => (
            <TableRow key={link.id}>
              <TableCell className="font-mono text-xs">{link.identityMasked}</TableCell>
              <TableCell>{link.userEmail ?? t("none")}</TableCell>
              <TableCell>{date(link.linked_at)}</TableCell>
              <TableCell>{date(link.expires_at)}</TableCell>
              <TableCell>{date(link.last_seen_at)}</TableCell>
              <TableCell>
                <Badge variant={STATE_VARIANT[link.state]}>{t(link.state)}</Badge>
              </TableCell>
              <TableCell className="text-right">
                {link.state !== "revoked" && (
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    disabled={disabled}
                    onClick={() => setPending(link)}
                  >
                    {t("revoke")}
                  </Button>
                )}
              </TableCell>
            </TableRow>
          ))}
        </TableBody>
      </Table>

      <AlertDialog
        open={pending !== null}
        onOpenChange={(open) => {
          if (!open) setPending(null);
        }}
      >
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>{t("revokeTitle")}</AlertDialogTitle>
            <AlertDialogDescription>
              {t("revokeBody", { number: pending?.identityMasked ?? "" })}
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel>{t("cancel")}</AlertDialogCancel>
            <AlertDialogAction
              onClick={() => {
                const target = pending;
                setPending(null);
                if (target) void onRevoke(target);
              }}
            >
              {t("revokeConfirm")}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </>
  );
}
