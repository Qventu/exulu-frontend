import { describe, expect, it } from "vitest";

import { isDeclaredReadOnly, readRequestReview } from "./request-review";

const action = (over: Record<string, unknown> = {}) => ({
  action: "update_deal",
  description: "Update a deal",
  path: "/deals",
  fingerprint: "fp",
  method: "POST",
  host: "api.example.com",
  changesData: true,
  hostApproved: true,
  definitionApproved: true,
  keys: [{ name: "CRM_KEY", granted: true, stored: true }],
  ready: true,
  ...over,
});
const review = (actions: unknown[]) => ({ actions, approver: { hosts: true, keys: false }, waiting: { hosts: [], keys: ["K"] } });

describe("readRequestReview", () => {
  it("reads a well-formed review, with declaredReadOnly when it is a boolean", () => {
    const out = readRequestReview(review([action({ declaredReadOnly: true })]));
    expect(out?.actions[0]).toMatchObject({ action: "update_deal", declaredReadOnly: true, fingerprint: "fp", keys: [{ name: "CRM_KEY", granted: true, stored: true }] });
    expect(out?.approver).toEqual({ hosts: true, keys: false });
    expect(out?.waiting).toEqual({ hosts: [], keys: ["K"] });
  });
  it("is null for anything that is not a review, instead of throwing", () => {
    for (const v of [null, undefined, "x", 3, [], {}, { actions: "x", approver: {} }, { actions: [] }, review([null]), review([action({ host: 5 })]), review([action({ action: undefined })])]) {
      expect(readRequestReview(v)).toBeNull();
    }
  });
  it("one unreadable action makes the whole review null, so nothing is hidden from the person", () => {
    expect(readRequestReview(review([action(), "junk"]))).toBeNull();
  });
  it("leaves out a declaredReadOnly that is not a boolean", () => {
    expect(readRequestReview(review([action({ declaredReadOnly: "yes" })]))?.actions[0]).not.toHaveProperty("declaredReadOnly");
  });
});

describe("isDeclaredReadOnly", () => {
  it("uses the server's flag when present", () => {
    expect(isDeclaredReadOnly({ method: "POST", changesData: false, declaredReadOnly: false })).toBe(false);
    expect(isDeclaredReadOnly({ method: "GET", changesData: false, declaredReadOnly: true })).toBe(true);
  });
  it("falls back to a POST that does not change data", () => {
    expect(isDeclaredReadOnly({ method: "POST", changesData: false })).toBe(true);
    expect(isDeclaredReadOnly({ method: "POST", changesData: true })).toBe(false);
    expect(isDeclaredReadOnly({ method: "GET", changesData: false })).toBe(false);
  });
});
