"use client";

import { useMutation } from "@apollo/client";
import { useLocale, useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";
import { UserContext } from "@/app/(application)/authenticated";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogContent,
  DialogFooter,
  DialogHeader,
  DialogTitle,
  DialogDescription,
} from "@/components/ui/dialog";
import { ConfirmDialog } from "@/components/primitives/confirm-dialog";
import { MEETING_BOT_CONTROL } from "../queries";
import type { Job, ComposerPrimaryAction } from "../types";
import { meetingState } from "../meeting-state";
import { MeetingComposer } from "./meeting-composer";
import { useTicker } from "../hooks";

export function MeetingControls({ job, onChanged }: { job: Job; onChanged: () => void }) {
  const { user } = React.useContext(UserContext);
  const t = useTranslations("transcriptions.meeting");
  const locale = useLocale();
  const [control, { loading }] = useMutation(MEETING_BOT_CONTROL);
  const [confirm, setConfirm] = React.useState<"CANCEL" | "LEAVE" | null>(null);
  // Freeze the original timestamp and form data across the five-second polling updates.
  const [booking, setBooking] = React.useState<Job | null>(null);
  const [failure, setFailure] = React.useState("");
  const now = useTicker(job.status === "queued");
  const state = meetingState(job, now);
  const canControl =
    user?.super_admin || (user?.id != null && String(user.id) === String(job.created_by));
  const scheduled = state === "scheduled";
  const pending = state === "pending";
  const join = job.join_at ? new Date(job.join_at) : null;
  const near = !!join && join.getTime() - now < 600000;
  const enabled = job.status === "queued" && state !== "ended" && !!job.recall_bot_id && canControl;
  const label =
    scheduled && join
      ? t("scheduled", {
          date: join.toLocaleString(locale, {
            day: "numeric",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            timeZoneName: "short",
          }),
        })
      : t(state);
  const run = async (action: "CANCEL" | "LEAVE" | "CHECK") => {
    setFailure("");
    try {
      const { data } = await control({ variables: { id: job.id, action } });
      const result = data?.meetingBotControl as Job | undefined;
      if (!result) throw new Error();
      if (action === "CANCEL" && result.status === "cancelled") toast.success(t("cancelled"));
      if (action === "CHECK" && meetingState(result, Date.now()) !== "ended")
        setFailure(t("unconfirmed"));
    } catch {
      setFailure(t(action === "CANCEL" ? "cancelFailed" : "unconfirmed"));
    } finally {
      setConfirm(null);
      onChanged();
    }
  };
  const done = React.useCallback(() => {
    setBooking(null);
    onChanged();
  }, [onChanged]);
  const cancel = confirm === "CANCEL";
  const actionLabel = t(state === "live" ? "stop" : "leave");
  return (
    <div className="space-y-2 px-3 pb-3">
      <div role="status" className="text-sm font-medium">
        {label}
      </div>
      {scheduled && job.meeting_url && (
        <p className="break-all text-xs text-muted-foreground">{job.meeting_url}</p>
      )}
      {enabled && (
        <div className="flex flex-wrap gap-2">
          {scheduled ? (
            <>
              {!near && (
                <Button
                  size="sm"
                  className="max-md:h-11"
                  variant="outline"
                  onClick={() => setBooking(job)}
                >
                  {t("edit")}
                </Button>
              )}
              <Button
                size="sm"
                className="max-md:h-11"
                variant="ghost"
                disabled={loading}
                onClick={() => setConfirm("CANCEL")}
              >
                {t("cancel")}
              </Button>
              {near && (
                <span className="basis-full text-xs text-muted-foreground">
                  {t("editHint", { zone: Intl.DateTimeFormat().resolvedOptions().timeZone })}
                </span>
              )}
            </>
          ) : (
            <>
              {!pending && (
                <Button
                  size="sm"
                  variant="outline"
                  className="text-destructive max-md:h-11"
                  disabled={loading}
                  onClick={() => setConfirm("LEAVE")}
                >
                  {actionLabel}
                </Button>
              )}
              <Button
                size="sm"
                className="max-md:h-11"
                variant="ghost"
                disabled={loading}
                onClick={() => void run("CHECK")}
              >
                {t("check")}
              </Button>
            </>
          )}
        </div>
      )}
      {failure && state !== "ended" && (
        <p role="alert" className="text-sm text-destructive">
          {failure}
        </p>
      )}
      <ConfirmDialog
        open={!!confirm}
        onOpenChange={(open) => {
          if (!open) setConfirm(null);
        }}
        title={cancel ? t("cancel") : actionLabel}
        description={t(cancel ? "cancelHint" : "stopHint")}
        confirmLabel={cancel ? t("cancel") : t("leave")}
        onConfirm={() => (confirm ? run(confirm) : Promise.resolve())}
      />
      {booking && <EditBooking booking={booking} done={done} />}
    </div>
  );
}

function EditBooking({ booking, done }: { booking: Job; done: () => void }) {
  const t = useTranslations("transcriptions.meeting");
  const run = React.useRef<ComposerPrimaryAction["run"] | null>(null);
  const [action, setAction] = React.useState<ComposerPrimaryAction | null>(null);
  const register = React.useCallback((next: ComposerPrimaryAction) => {
    run.current = next.run;
    setAction((prev) =>
      prev?.busy === next.busy && prev.disabled === next.disabled && prev.label === next.label
        ? prev
        : next,
    );
  }, []);
  return (
    <Dialog
      open
      onOpenChange={(open) => {
        if (!open && !action?.busy) done();
      }}
    >
      <DialogContent className="max-h-[90dvh] overflow-y-auto sm:max-w-[680px]">
        <DialogHeader>
          <DialogTitle>{t("edit")}</DialogTitle>
          <DialogDescription className="break-all">
            {booking.title || booking.meeting_url}
          </DialogDescription>
        </DialogHeader>
        <MeetingComposer booking={booking} onStarted={done} onPrimaryActionChange={register} />
        <DialogFooter>
          <Button variant="ghost" disabled={action?.busy} onClick={done}>
            {t("close")}
          </Button>
          <Button
            disabled={!action || action.disabled || action.busy}
            onClick={() => run.current?.()}
          >
            {t("save")}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
