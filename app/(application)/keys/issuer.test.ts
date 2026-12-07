import { describe, expect, it } from "vitest";

import { canManageKey, issuerCapabilities, keyCreateGrants } from "./issuer";

const role = (rights: Record<string, string>) => ({
  id: "role-own",
  name: "editor",
  ...rights,
});

describe("issuerCapabilities", () => {
  it("gives a super admin every choice", () => {
    expect(issuerCapabilities({ super_admin: true, role: null })).toEqual({
      superAdmin: true,
      canPickRole: true,
      ownRoleId: null,
    });
  });

  it("locks an api:write user to their own role", () => {
    expect(
      issuerCapabilities({ super_admin: false, role: role({ api: "write" }) }),
    ).toEqual({ superAdmin: false, canPickRole: false, ownRoleId: "role-own" });
  });

  it("lets a users:write user pick any role", () => {
    expect(
      issuerCapabilities({
        super_admin: false,
        role: role({ api: "write", users: "write" }),
      }).canPickRole,
    ).toBe(true);
  });

  it("does not treat users:read as the right to assign roles", () => {
    expect(
      issuerCapabilities({
        super_admin: false,
        role: role({ api: "write", users: "read" }),
      }).canPickRole,
    ).toBe(false);
  });

  it("copes with a missing user or role", () => {
    const none = { superAdmin: false, canPickRole: false, ownRoleId: null };
    expect(issuerCapabilities(null)).toEqual(none);
    expect(issuerCapabilities({ super_admin: false })).toEqual(none);
  });
});

describe("canManageKey", () => {
  const admin = issuerCapabilities({ super_admin: true });
  const issuer = issuerCapabilities({
    super_admin: false,
    role: role({ api: "write" }),
  });

  it("lets a super admin manage every key", () => {
    expect(canManageKey(admin, { super_admin: true })).toBe(true);
    expect(canManageKey(admin, { super_admin: false })).toBe(true);
  });

  it("keeps super-admin keys read-only below super admin", () => {
    expect(canManageKey(issuer, { super_admin: true })).toBe(false);
  });

  it("lets a non-super-admin manage ordinary keys", () => {
    expect(canManageKey(issuer, { super_admin: false })).toBe(true);
    expect(canManageKey(issuer, { super_admin: null })).toBe(true);
    expect(canManageKey(issuer, {})).toBe(true);
  });
});

describe("keyCreateGrants", () => {
  const admin = issuerCapabilities({ super_admin: true });
  const issuer = issuerCapabilities({
    super_admin: false,
    role: role({ api: "write" }),
  });
  const assigner = issuerCapabilities({
    super_admin: false,
    role: role({ api: "write", users: "write" }),
  });

  it("keeps today's request for a super admin's admin key", () => {
    expect(keyCreateGrants(admin, "admin", "role-x")).toEqual({
      super_admin: true,
      role: "role-x",
    });
    expect(keyCreateGrants(admin, "admin", undefined)).toEqual({
      super_admin: true,
      role: undefined,
    });
  });

  it("never asks for super admin on behalf of a non-super-admin", () => {
    expect(keyCreateGrants(issuer, "admin", undefined)).toEqual({
      role: "role-own",
    });
  });

  it("ignores a picked role when the issuer may not pick one", () => {
    expect(keyCreateGrants(issuer, "admin", "role-x")).toEqual({
      role: "role-own",
    });
  });

  it("sends the picked role for a users:write issuer, own role by default", () => {
    expect(keyCreateGrants(assigner, "admin", "role-x")).toEqual({
      role: "role-x",
    });
    expect(keyCreateGrants(assigner, "admin", undefined)).toEqual({
      role: "role-own",
    });
  });

  it("sends no role for an agents-scoped key", () => {
    expect(keyCreateGrants(issuer, "agents", "role-x")).toEqual({});
    expect(keyCreateGrants(admin, "agents", "role-x")).toEqual({
      super_admin: false,
    });
  });
});
