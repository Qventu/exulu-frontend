import type { ShareAuthMode } from "@/lib/api/shared-artifacts";

/**
 * Why a release cannot be saved as it stands. The backend only accepts a
 * released share that is a login share with rights_mode "teams" and at least
 * one team. A share that is not a login share is not blocked: its payload
 * sends `external_access: false` and so leaves the release.
 */
export function externalReleaseBlocker(input: {
  externalAccess: boolean | undefined;
  authMode: ShareAuthMode;
  rightsMode: string;
  teamCount: number;
}): "needs_team" | null {
  return input.externalAccess === true && input.authMode === "regular" && (input.rightsMode !== "teams" || input.teamCount === 0)
    ? "needs_team"
    : null;
}
