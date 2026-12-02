import { describe, expect, test } from "vitest";

import { bulkSharingBlocker, bulkSharingClearsRelease, bulkSharingPayload } from "./bulk-ops";

const EMPTY = { users: [], roles: [], teams: [] };

describe("bulkSharingPayload external_access", () => {
  test("bulk public clears the release", () =>
    expect(bulkSharingPayload({ authMode: "public", password: "", rightsMode: "public", rbac: EMPTY })).toMatchObject({ external_access: false }));
  test("bulk password clears the release", () =>
    expect(bulkSharingPayload({ authMode: "password", password: "x", rightsMode: "public", rbac: EMPTY })).toMatchObject({ external_access: false }));
  test("bulk regular off teams clears the release", () =>
    expect(bulkSharingPayload({ authMode: "regular", password: "", rightsMode: "users", rbac: EMPTY })).toMatchObject({ external_access: false }));
  test("bulk regular+teams leaves the release alone", () =>
    expect("external_access" in bulkSharingPayload({ authMode: "regular", password: "", rightsMode: "teams", rbac: EMPTY })).toBe(false));
});

describe("bulk release guards", () => {
  test("choices that clear releases are named", () => {
    expect(bulkSharingClearsRelease({ authMode: "public", rightsMode: "public" })).toBe(true);
    expect(bulkSharingClearsRelease({ authMode: "regular", rightsMode: "users" })).toBe(true);
    expect(bulkSharingClearsRelease({ authMode: "regular", rightsMode: "teams" })).toBe(false);
  });
  test("login + teams without a team is blocked, with one it is not", () => {
    expect(bulkSharingBlocker({ authMode: "regular", rightsMode: "teams", rbac: EMPTY })).toBe("needs_team");
    expect(bulkSharingBlocker({ authMode: "regular", rightsMode: "teams", rbac: { ...EMPTY, teams: [{ id: "t", rights: "read" }] } })).toBeNull();
    expect(bulkSharingBlocker({ authMode: "regular", rightsMode: "users", rbac: EMPTY })).toBeNull();
    expect(bulkSharingBlocker({ authMode: "public", rightsMode: "teams", rbac: EMPTY })).toBeNull();
  });
});
