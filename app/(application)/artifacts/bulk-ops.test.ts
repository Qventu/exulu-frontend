import { describe, expect, test } from "vitest";

import { bulkSharingPayload } from "./bulk-ops";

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
