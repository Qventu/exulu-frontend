"use client";

/**
 * WaitingNotice — tells a super admin on the Sidekick's start card that a
 * connector waits for them: its address has to be allowed or its tools
 * reviewed. Those steps happen on a card in the Sidekick's chat and nowhere
 * else, so without this line a super admin who was not in the chat where the
 * connector was set up had no way to notice.
 *
 * The button only fills the composer with a request; the person sends it.
 * Shown to super admins only (`user.super_admin === true`, never a role name),
 * and nothing is requested for anyone else.
 */

import { useTranslations } from "next-intl";
import * as React from "react";

import { UserContext } from "@/app/(application)/authenticated";
import { Button } from "@/components/ui/button";
import { useConnectors } from "@/lib/connectors";

/** The setup steps only a super admin can take. */
const SUPER_ADMIN_STEPS = new Set(["address", "review"]);

export function WaitingNotice({ onAsk }: { onAsk: (text: string) => void }) {
  const t = useTranslations("sidekick.waiting");
  const superAdmin = React.useContext(UserContext)?.user?.super_admin === true;
  const { list } = useConnectors(superAdmin);
  if (!superAdmin) return null;
  const waiting = (list ?? []).filter((c) => c.waitsFor.some((step) => SUPER_ADMIN_STEPS.has(step)));
  if (waiting.length === 0) return null;
  const name = waiting[0]!.name;
  return (
    <div role="note" className="flex flex-wrap items-center gap-x-3 gap-y-2 rounded-md border border-warning/40 bg-warning/5 px-3 py-2 text-sm">
      <span className="min-w-0 flex-1">{waiting.length === 1 ? t("one", { name }) : t("many", { count: waiting.length })}</span>
      <Button
        type="button"
        size="sm"
        variant="outline"
        onClick={() => onAsk(waiting.length === 1 ? t("askOne", { name }) : t("askMany"))}
      >
        {t("action")}
      </Button>
    </div>
  );
}
