import { describe, expect, it } from "vitest";

import {
  canManageKey,
  issuerCapabilities,
  keyCreateGrants,
  keyHasNoRights,
} from "./issuer";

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

  it("never sends super_admin, for any issuer or scope", () => {
    for (const caps of [admin, issuer, assigner])
      for (const scope of ["admin", "agents"] as const)
        expect(keyCreateGrants(caps, scope, "r1")).not.toHaveProperty(
          "super_admin",
        );
  });

  it("a super admin's Platform key carries the picked role", () => {
    expect(keyCreateGrants(admin, "admin", "r1")).toEqual({ role: "r1" });
    expect(keyCreateGrants(admin, "admin", undefined)).toEqual({});
  });

  it("a Platform key of a non-picker carries their own role", () => {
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
    expect(keyCreateGrants(admin, "agents", "r1")).toEqual({});
  });
});

describe("keyHasNoRights", () => {
  it("is true for a Platform key without a role", () => {
    expect(keyHasNoRights({ scope_mode: "admin", role: null })).toBe(true);
    expect(keyHasNoRights({ scope_mode: null, role: null })).toBe(true);
  });
  it("is false with a role or for an Agents key", () => {
    expect(keyHasNoRights({ scope_mode: "admin", role: { id: "r1" } })).toBe(false);
    expect(keyHasNoRights({ scope_mode: "admin", role: "r1" })).toBe(false);
    expect(keyHasNoRights({ scope_mode: "agents", role: null })).toBe(false);
  });
});
