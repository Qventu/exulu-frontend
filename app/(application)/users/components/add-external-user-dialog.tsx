"use client";

/**
 * Add external user — a verified account (type "external", role "external")
 * for the companion server, with one team and an initial password that the
 * admin hands over personally. The password is never logged, toasted or sent
 * anywhere but the create mutation.
 */

import { useApolloClient } from "@apollo/client";
import { Eye, EyeOff, Loader2 } from "@/components/icons";
import { useTranslations } from "next-intl";
import * as React from "react";
import { toast } from "sonner";

import { CopyButton } from "@/components/primitives/copy-button";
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
import { TeamSelector } from "@/components/widgets/team-selector";

import {
  externalUserInput,
  normaliseExternalEmail,
  validateExternalUser,
  type ExternalUserError,
} from "../external-user";
import { generateSecurePassword, useCreateUser } from "../hooks";
import { GET_USER_ROLES, GET_USERS } from "../queries";

export interface AddExternalUserDialogProps {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}

const ROLE_NAME = "external";
/** The team that holds self-registered guests; never grantable here. */
const EXCLUDED_TEAMS = ["external"];
const ROLES_LIMIT = 100;
const MAX_ROLE_PAGES = 20;

type FieldError = ExternalUserError | "exists";

export function AddExternalUserDialog({
  open,
  onOpenChange,
}: AddExternalUserDialogProps) {
  const t = useTranslations("access.external.add");
  const client = useApolloClient();
  const createUser = useCreateUser();

  const [email, setEmail] = React.useState("");
  const [teamId, setTeamId] = React.useState<string | null>(null);
  const [password, setPassword] = React.useState("");
  const [reveal, setReveal] = React.useState(false);
  const [error, setError] = React.useState<FieldError | null>(null);
  const [submitting, setSubmitting] = React.useState(false);

  const clear = React.useCallback(() => {
    setEmail("");
    setTeamId(null);
    setPassword("");
    setReveal(false);
    setError(null);
    setSubmitting(false);
  }, []);

  // Nothing typed or generated may outlive the dialog: clear on close, and
  // generate a fresh password on open.
  React.useEffect(() => {
    clear();
    if (open) setPassword(generateSecurePassword());
  }, [open, clear]);

  const findRoleId = async (): Promise<string | null> => {
    for (let page = 1; page <= MAX_ROLE_PAGES; page++) {
      const { data } = await client.query({
        query: GET_USER_ROLES,
        variables: { page, limit: ROLES_LIMIT },
        fetchPolicy: "network-only",
      });
      const connection = data?.rolesPagination;
      const hit = (connection?.items ?? []).find(
        (role: { id: string; name: string }) => role.name === ROLE_NAME,
      );
      if (hit) return String(hit.id);
      if (!connection?.pageInfo?.hasNextPage) return null;
    }
    return null;
  };

  const handleCreate = async () => {
    // Cheap checks first, so a missing role is only looked up for a form that
    // is otherwise valid.
    const early = validateExternalUser({
      email,
      password,
      teamId,
      roleId: "pending",
    });
    if (early) {
      setError(early);
      return;
    }
    setSubmitting(true);
    try {
      const normalised = normaliseExternalEmail(email);
      const { data: found } = await client.query({
        query: GET_USERS,
        variables: {
          page: 1,
          limit: 1,
          filters: [{ email: { eq: normalised } }],
        },
        fetchPolicy: "network-only",
      });
      if ((found?.usersPagination?.items ?? []).length > 0) {
        setError("exists");
        return;
      }
      const roleId = await findRoleId();
      const invalid = validateExternalUser({ email, password, teamId, roleId });
      if (invalid || !teamId || !roleId) {
        setError(invalid ?? "roleMissing");
        return;
      }
      setError(null);
      await createUser(
        externalUserInput({ email, password, teamId, roleId, now: new Date() }),
      );
      toast.success(t("success"));
      clear();
      onOpenChange(false);
    } catch (caught) {
      toast.error(t("failed"), {
        description: caught instanceof Error ? caught.message : undefined,
      });
    } finally {
      setSubmitting(false);
    }
  };

  const errorText = error ? t(`errors.${error}`) : null;
  const errorFor = (kinds: FieldError[]) =>
    error && kinds.includes(error) ? errorText : null;
  const emailError = errorFor(["emailInvalid", "exists"]);
  const teamError = errorFor(["teamRequired"]);
  const passwordError = errorFor(["passwordTooShort"]);
  const roleError = errorFor(["roleMissing"]);

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="max-w-md">
        <DialogHeader>
          <DialogTitle>{t("title")}</DialogTitle>
          <DialogDescription>{t("description")}</DialogDescription>
        </DialogHeader>

        <div className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="add-external-email">{t("email")}</Label>
            <Input
              id="add-external-email"
              type="email"
              value={email}
              onChange={(event) => {
                setEmail(event.target.value);
                if (error === "emailInvalid" || error === "exists") {
                  setError(null);
                }
              }}
              autoFocus
              aria-invalid={emailError ? true : undefined}
            />
            {emailError ? (
              <p className="text-sm text-destructive" role="alert">
                {emailError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label>{t("team")}</Label>
            <TeamSelector
              value={teamId ?? undefined}
              onChange={(id) => {
                setTeamId(id);
                if (error === "teamRequired") setError(null);
              }}
              excludeNames={EXCLUDED_TEAMS}
            />
            {teamError ? (
              <p className="text-sm text-destructive" role="alert">
                {teamError}
              </p>
            ) : null}
          </div>

          <div className="space-y-2">
            <Label htmlFor="add-external-password">{t("password")}</Label>
            <div className="flex items-center gap-1">
              <Input
                id="add-external-password"
                type={reveal ? "text" : "password"}
                value={password}
                onChange={(event) => {
                  setPassword(event.target.value);
                  if (error === "passwordTooShort") setError(null);
                }}
                autoComplete="new-password"
                className="font-mono"
                aria-invalid={passwordError ? true : undefined}
              />
              <Button
                type="button"
                variant="ghost"
                size="icon"
                aria-label={reveal ? t("hidePassword") : t("showPassword")}
                aria-pressed={reveal}
                onClick={() => setReveal((r) => !r)}
                className="shrink-0"
              >
                {reveal ? (
                  <EyeOff aria-hidden="true" className="size-4" />
                ) : (
                  <Eye aria-hidden="true" className="size-4" />
                )}
              </Button>
              <CopyButton value={password} label={t("copyPassword")} />
            </div>
            {passwordError ? (
              <p className="text-sm text-destructive" role="alert">
                {passwordError}
              </p>
            ) : (
              <p className="text-xs text-muted-foreground">{t("hint")}</p>
            )}
          </div>

          {roleError ? (
            <p className="text-sm text-destructive" role="alert">
              {roleError}
            </p>
          ) : null}
        </div>

        <DialogFooter>
          <Button
            variant="outline"
            onClick={() => onOpenChange(false)}
            disabled={submitting}
          >
            {t("cancel")}
          </Button>
          <Button onClick={handleCreate} disabled={submitting}>
            {submitting ? (
              <>
                <Loader2 className="mr-2 size-4 animate-spin" />
                {t("creating")}
              </>
            ) : (
              t("submit")
            )}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  );
}
