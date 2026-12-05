import { beforeEach, describe, expect, test, vi } from "vitest";

let failing = false;
const query = vi.fn();
vi.mock("@/app/api/auth/[...nextauth]/options", () => ({
  pool: {
    query: async (...a: unknown[]) => {
      if (failing) throw new Error("db down");
      return query(...a);
    },
  },
}));

import {
  companionAccountsAllowed,
  isCompanionAccount,
  isCompanionViewer,
  loadCompanionAccountRows,
} from "./account";

const ext = { type: "external", role_name: "external", super_admin: false };

describe("isCompanionAccount", () => {
  test("external type, external role, not super admin", () => expect(isCompanionAccount(ext)).toBe(true));
  test("super_admin null counts as not super admin", () =>
    expect(isCompanionAccount({ ...ext, super_admin: null })).toBe(true));
  test("internal account", () =>
    expect(isCompanionAccount({ type: "user", role_name: "default", super_admin: false })).toBe(false));
  test("super admin with role external", () =>
    expect(isCompanionAccount({ ...ext, super_admin: true })).toBe(false));
  test("type external with another role", () =>
    expect(isCompanionAccount({ ...ext, role_name: "default" })).toBe(false));
  test("missing role", () => expect(isCompanionAccount({ type: "external" })).toBe(false));
});

describe("companionAccountsAllowed", () => {
  test("empty is refused", () => expect(companionAccountsAllowed([])).toBe(false));
  test("all must qualify", () => {
    expect(companionAccountsAllowed([ext, ext])).toBe(true);
    expect(companionAccountsAllowed([ext, { type: "user", role_name: "default" }])).toBe(false);
  });
});

describe("isCompanionViewer", () => {
  beforeEach(() => {
    failing = false;
    query.mockReset();
  });
  test("empty email never queries", async () => {
    expect(await isCompanionViewer("")).toBe(false);
    expect(await isCompanionViewer(null)).toBe(false);
    expect(query).not.toHaveBeenCalled();
  });
  test("true for an external account, with the documented query", async () => {
    query.mockResolvedValue({ rows: [ext] });
    expect(await isCompanionViewer("a@p.de")).toBe(true);
    expect(query.mock.calls[0]![0]).toBe(
      "SELECT users.type, users.super_admin, roles.name AS role_name FROM users LEFT JOIN roles ON users.role = roles.id WHERE LOWER(users.email) = LOWER($1)",
    );
    expect(query.mock.calls[0]![1]).toEqual(["a@p.de"]);
  });
  test("false when the query fails", async () => {
    failing = true;
    expect(await isCompanionViewer("a@p.de")).toBe(false);
  });
  test("loadCompanionAccountRows returns the rows", async () => {
    query.mockResolvedValue({ rows: [ext] });
    expect(await loadCompanionAccountRows("a@p.de")).toEqual([ext]);
  });
});
