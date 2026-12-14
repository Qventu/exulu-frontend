"use client";

import { Star } from "lucide-react";
import { useTranslations } from "next-intl";
import Link from "next/link";
import * as React from "react";
import { SavedWork } from "@/components/widgets/saved-work";
import { Button } from "@/components/ui/button";
import { UserContext } from "@/app/(application)/authenticated";
import { Dialog, DialogContent, DialogTitle, DialogTrigger } from "@/components/ui/dialog";
import { isElevated } from "@/lib/rights";

export function SavedWorkDialog() {
  const t = useTranslations();
  const user = React.useContext(UserContext)?.user;
  if (!user?.id) return null;
  return (
    <Dialog>
      <DialogTrigger asChild>
        <Button variant="outline" className="h-11">
          <Star aria-hidden className="mr-2 size-4" />
          {t("home.saved.shortcut")}
        </Button>
      </DialogTrigger>
      <DialogContent
        aria-describedby={undefined}
        className="max-h-[85dvh] overflow-y-auto sm:max-w-2xl"
      >
        <DialogTitle>{t("home.saved.shortcut")}</DialogTitle>
        <SavedWork />
        {isElevated(user) && (
          <Link className="text-sm text-primary hover:underline" href="/">
            {t("navigation.home")}
          </Link>
        )}
      </DialogContent>
    </Dialog>
  );
}
