"use client";

import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { Button } from "@/components/ui/button";
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { sharedArtifactsApi, type AgentSlot } from "@/lib/api/shared-artifacts";

import { AgentSlotsField } from "./agent-slots-field";

// Mount per edit. /panel can omit inaccessible agents, so never use the
// viewer's resolved slots to initialize an edit or overwrite the full list.
export function AgentLinksDialog({ name, title, onClose, onSaved }: {
  name: string;
  title: string;
  onClose: () => void;
  onSaved: () => void;
}) {
  const t = useTranslations("artifacts");
  const [initial, setInitial] = React.useState<AgentSlot[]>();
  const [links, setLinks] = React.useState<AgentSlot[]>();
  const [failed, setFailed] = React.useState(false);
  const [saving, setSaving] = React.useState(false);

  React.useEffect(() => {
    let cancelled = false;
    sharedArtifactsApi.getSettings(name).then((settings) => {
      if (cancelled) return;
      if (settings.auth_mode !== "regular" || !/\.html?$/i.test(settings.s3key) || !Array.isArray(settings.agent_slots)) {
        setFailed(true);
        return;
      }
      setInitial(settings.agent_slots);
      setLinks(settings.agent_slots);
    }).catch(() => {
      if (!cancelled) setFailed(true);
    });
    return () => { cancelled = true; };
  }, [name]);

  const save = async () => {
    if (!links || saving) return;
    setSaving(true);
    try {
      await sharedArtifactsApi.update(name, { agent_slots: links });
      toast.success(t("agentLinksSaved"));
      onSaved();
      onClose();
    } catch (error) {
      toast.error(t("agentLinksFailed"), { description: error instanceof Error ? error.message : undefined });
      setSaving(false);
    }
  };

  return (
    <Dialog open onOpenChange={(open) => { if (!open && !saving) onClose(); }}>
      <DialogContent className="flex max-h-[90dvh] max-w-lg flex-col">
        <DialogHeader className="pr-5 text-left">
          <DialogTitle className="truncate">{title}</DialogTitle>
          <DialogDescription className="sr-only">{t("manageAgents")}</DialogDescription>
        </DialogHeader>
        <div className="-mx-1 min-h-0 overflow-y-auto px-1">
          {failed ? (
            <p role="alert" className="text-sm text-destructive">{t("sharingLoadFailed")}</p>
          ) : links ? (
            <AgentSlotsField value={links} onChange={setLinks} disabled={saving} isApp />
          ) : <Skeleton className="h-36 w-full" />}
        </div>
        <DialogFooter className="gap-2">
          <Button type="button" variant="outline" onClick={onClose} disabled={saving}>{t("cancel")}</Button>
          <Button type="button" onClick={() => void save()} disabled={saving || !links || JSON.stringify(links) === JSON.stringify(initial)}>
            {t("saveAgentLinks")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
