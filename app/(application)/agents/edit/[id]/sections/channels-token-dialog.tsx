"use client";

/**
 * Shows a verify token exactly once. The token lives only in the parent's
 * state while this dialog is open; the parent drops it on `onDone`. Closing
 * takes the explicit button: Escape, a click outside and the corner X are
 * all disabled.
 */

import { Check, Copy } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";

import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";

export function ChannelTokenDialog({
  token,
  onDone,
}: {
  token: string | null;
  onDone: () => void;
}) {
  const t = useTranslations("agents.editor.channels.token");
  const [copied, setCopied] = React.useState(false);

  React.useEffect(() => {
    if (!token) setCopied(false);
  }, [token]);

  const copy = async () => {
    if (!token) return;
    try {
      await navigator.clipboard.writeText(token);
      setCopied(true);
    } catch {
      // The input is selectable; the operator can copy by hand.
    }
  };

  return (
    <Dialog open={token !== null} onOpenChange={() => {}}>
      <DialogContent
        className="[&>button:last-child]:hidden"
        onEscapeKeyDown={(e) => e.preventDefault()}
        onPointerDownOutside={(e) => e.preventDefault()}
        onInteractOutside={(e) => e.preventDefault()}
      >
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("copyNow")}</DialogDescription>
        </DialogHeader>
        <div className="space-y-2">
          <Label htmlFor="channel-verify-token">{t("label")}</Label>
          <div className="flex items-center gap-2">
            <Input
              id="channel-verify-token"
              readOnly
              value={token ?? ""}
              autoComplete="off"
              className="font-mono text-xs"
              onFocus={(e) => e.currentTarget.select()}
            />
            <Button type="button" variant="outline" size="sm" onClick={copy}>
              {copied ? <Check className="size-4" /> : <Copy className="size-4" />}
              {copied ? t("copied") : t("copy")}
            </Button>
          </div>
          <p className="text-xs text-muted-foreground">{t("where")}</p>
        </div>
        <DialogFooter>
          <Button type="button" onClick={onDone}>
            {t("done")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
