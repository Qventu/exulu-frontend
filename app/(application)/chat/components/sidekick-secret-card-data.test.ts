import { describe, expect, test } from "vitest";

import {
  isSidekickSecretPart,
  isValidVariableName,
  mapSecretResponse,
  readSecretInput,
  readSecretOutput,
} from "./sidekick-secret-card-data";

describe("readSecretInput", () => {
  test("reads a full input", () => {
    expect(
      readSecretInput({
        input: { purpose: "Web search", suggested_name: "SEARCH_KEY", provider_choices: ["tavily", "brave"], existing_variable_ok: true },
      }),
    ).toEqual({ purpose: "Web search", suggestedName: "SEARCH_KEY", providerChoices: ["tavily", "brave"], existingVariableOk: true });
  });
  test("is lenient while streaming", () => {
    const empty = { purpose: "", suggestedName: "", providerChoices: [], existingVariableOk: false };
    expect(readSecretInput({})).toEqual(empty);
    expect(readSecretInput({ input: undefined })).toEqual(empty);
    expect(readSecretInput({ input: "oops" })).toEqual(empty);
    expect(readSecretInput({ input: { purpose: 4, suggested_name: null, provider_choices: "x" } })).toEqual(empty);
  });
  test("drops unknown providers", () => {
    expect(readSecretInput({ input: { provider_choices: ["brave", "bing", 3] } }).providerChoices).toEqual(["brave"]);
  });
});

describe("isSidekickSecretPart", () => {
  test("matches only the request-secret part", () => {
    expect(isSidekickSecretPart({ type: "tool-sidekick_request_secret" })).toBe(true);
    expect(isSidekickSecretPart({ type: "tool-sidekick_read" })).toBe(false);
    expect(isSidekickSecretPart({})).toBe(false);
  });
});

describe("isValidVariableName", () => {
  test("follows the backend pattern", () => {
    expect(isValidVariableName("SEARCH_KEY")).toBe(true);
    expect(isValidVariableName("a1")).toBe(true);
    expect(isValidVariableName("a")).toBe(false);
    expect(isValidVariableName("1abc")).toBe(false);
    expect(isValidVariableName("_abc")).toBe(false);
    expect(isValidVariableName("my key")).toBe(false);
    expect(isValidVariableName("a-b")).toBe(false);
    expect(isValidVariableName("a".repeat(100))).toBe(true);
    expect(isValidVariableName("a".repeat(101))).toBe(false);
    expect(isValidVariableName("abc\n")).toBe(false);
  });
});

describe("mapSecretResponse", () => {
  test("maps every answer", () => {
    expect(mapSecretResponse(200, { ok: true, variable: "K" })).toEqual({ kind: "stored", variable: "K" });
    expect(mapSecretResponse(400, { ok: false, error: "invalid" })).toEqual({ kind: "invalid" });
    expect(mapSecretResponse(403, { ok: false, error: "no_access" })).toEqual({ kind: "no_access" });
    expect(mapSecretResponse(404, { ok: false, error: "not_pending" })).toEqual({ kind: "not_pending" });
    expect(mapSecretResponse(404, { ok: false, error: "unknown_variable" })).toEqual({ kind: "invalid", unknownVariable: true });
    expect(mapSecretResponse(409, { ok: false, error: "exists" })).toEqual({ kind: "exists" });
    expect(mapSecretResponse(500, { ok: false })).toEqual({ kind: "failed" });
  });
  test("an unparseable body or an unexpected answer is a failure", () => {
    expect(mapSecretResponse(200, null)).toEqual({ kind: "failed" });
    expect(mapSecretResponse(200, { ok: true })).toEqual({ kind: "failed" });
    expect(mapSecretResponse(404, null)).toEqual({ kind: "failed" });
    expect(mapSecretResponse(502, "<html>")).toEqual({ kind: "failed" });
  });
});

describe("readSecretOutput", () => {
  test("reads the three outputs and nothing else", () => {
    expect(readSecretOutput({ output: { type: "sidekick_secret_stored", stored: true, variable: "K", result: "ok" } })).toEqual({
      type: "sidekick_secret_stored",
      variable: "K",
      result: "ok",
    });
    expect(readSecretOutput({ output: { type: "sidekick_secret_not_stored", stored: false, result: "no" } })).toEqual({
      type: "sidekick_secret_not_stored",
      result: "no",
    });
    expect(readSecretOutput({ output: { type: "sidekick_no_access", result: "x" } })).toEqual({ type: "sidekick_no_access", result: "x" });
    expect(readSecretOutput({ output: { type: "other" } })).toBeNull();
    expect(readSecretOutput({ output: { type: "sidekick_secret_stored", stored: true } })).toBeNull();
    expect(readSecretOutput({})).toBeNull();
  });
});
