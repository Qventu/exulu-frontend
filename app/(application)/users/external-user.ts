/**
 * Pure rules for creating an external (companion-server) account. The role and
 * team ids are looked up by the caller; nothing is hard-coded here.
 */

export const EXTERNAL_PASSWORD_MIN_LENGTH = 12;

const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function normaliseExternalEmail(email: string): string {
  return email.trim().toLowerCase();
}

export function externalUserInput(input: {
  email: string;
  password: string;
  teamId: string;
  roleId: string;
  now: Date;
}): {
  email: string;
  password: string;
  type: "external";
  role: string;
  team: string;
  emailVerified: string;
} {
  return {
    email: normaliseExternalEmail(input.email),
    password: input.password,
    type: "external",
    role: input.roleId,
    team: input.teamId,
    emailVerified: input.now.toISOString(),
  };
}

export type ExternalUserError =
  | "emailInvalid"
  | "teamRequired"
  | "passwordTooShort"
  | "roleMissing";

export function validateExternalUser(input: {
  email: string;
  password: string;
  teamId: string | null;
  roleId: string | null;
}): ExternalUserError | null {
  if (!EMAIL_REGEX.test(input.email.trim())) return "emailInvalid";
  if (!input.teamId) return "teamRequired";
  if (input.password.length < EXTERNAL_PASSWORD_MIN_LENGTH) {
    return "passwordTooShort";
  }
  if (!input.roleId) return "roleMissing";
  return null;
}
