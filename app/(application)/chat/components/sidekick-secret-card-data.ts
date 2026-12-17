/**
 * Pure helpers for the Sidekick's secure key card (sidekick-secret-card.tsx):
 * what the tool asks for, what the backend's POST /sidekick/secret answered,
 * and what the tool returned. No React, no fetch. The key itself never
 * passes through here.
 */
import { SIDEKICK_SECRET_PART } from "@/lib/sidekick/tool-names";

export type WebSearchProviderId = "perplexity" | "tavily" | "brave";
const PROVIDERS: readonly string[] = ["perplexity", "tavily", "brave"];

export type SecretRequestInput = {
  purpose: string;
  suggestedName: string;
  providerChoices: WebSearchProviderId[];
  existingVariableOk: boolean;
};

const isRecord = (value: unknown): value is Record<string, unknown> =>
  typeof value === "object" && value !== null && !Array.isArray(value);

/** Lenient: the input is partial while it streams. */
export const readSecretInput = (part: { input?: unknown }): SecretRequestInput => {
  const input = isRecord(part.input) ? part.input : {};
  return {
    purpose: typeof input.purpose === "string" ? input.purpose : "",
    suggestedName: typeof input.suggested_name === "string" ? input.suggested_name : "",
    providerChoices: Array.isArray(input.provider_choices)
      ? (input.provider_choices.filter((p) => typeof p === "string" && PROVIDERS.includes(p)) as WebSearchProviderId[])
      : [],
    existingVariableOk: input.existing_variable_ok === true,
  };
};

export const isSidekickSecretPart = (part: { type?: string } | null | undefined): boolean =>
  part?.type === SIDEKICK_SECRET_PART;

/** The backend's pattern for a new variable name (ee/sidekick/secret-store.ts). */
export const isValidVariableName = (name: string): boolean => /^[A-Za-z][A-Za-z0-9_]{1,99}$/.test(name);

export type SecretOutcome =
  | { kind: "stored"; variable: string }
  | { kind: "exists" }
  | { kind: "not_pending" }
  | { kind: "no_access" }
  | { kind: "invalid"; unknownVariable?: true }
  | { kind: "failed" };

export const mapSecretResponse = (status: number, body: unknown): SecretOutcome => {
  const record = isRecord(body) ? body : {};
  const error = typeof record.error === "string" ? record.error : "";
  if (status === 200) {
    return record.ok === true && typeof record.variable === "string" && record.variable
      ? { kind: "stored", variable: record.variable }
      : { kind: "failed" };
  }
  if (status === 400 && error === "invalid") return { kind: "invalid" };
  if (status === 403 && error === "no_access") return { kind: "no_access" };
  if (status === 404 && error === "not_pending") return { kind: "not_pending" };
  if (status === 404 && error === "unknown_variable") return { kind: "invalid", unknownVariable: true };
  if (status === 409 && error === "exists") return { kind: "exists" };
  return { kind: "failed" };
};

export type SecretOutput =
  | { type: "sidekick_secret_stored"; variable: string; result: string }
  | { type: "sidekick_secret_not_stored"; result: string }
  | { type: "sidekick_no_access"; result: string };

export const readSecretOutput = (part: { output?: unknown }): SecretOutput | null => {
  const output = part.output;
  if (!isRecord(output)) return null;
  const result = typeof output.result === "string" ? output.result : "";
  switch (output.type) {
    case "sidekick_secret_stored":
      return typeof output.variable === "string" && output.variable
        ? { type: "sidekick_secret_stored", variable: output.variable, result }
        : null;
    case "sidekick_secret_not_stored":
      return { type: "sidekick_secret_not_stored", result };
    case "sidekick_no_access":
      return { type: "sidekick_no_access", result };
    default:
      return null;
  }
};
