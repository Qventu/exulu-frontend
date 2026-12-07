// Unit tests for the session-owner helpers of the chat lists.
// No React, no Apollo — vitest node environment.

import { describe, expect, it } from "vitest";

import {
  canReadUserNames,
  foreignOwnerIds,
  isForeignSession,
  ownerDisplayName,
  ownerNamesById,
} from "@/lib/session-owner";

describe("isForeignSession", () => {
  it("is false for the viewer's own session, whatever scalar type the ids arrive in", () => {
    expect(isForeignSession({ created_by: 7 }, 7)).toBe(false);
    expect(isForeignSession({ created_by: "7" }, 7)).toBe(false);
  });

  it("is true for a session somebody else created", () => {
    expect(isForeignSession({ created_by: 8 }, 7)).toBe(true);
  });

  it("never marks a session without a creator or a list without a viewer", () => {
    expect(isForeignSession({ created_by: null }, 7)).toBe(false);
    expect(isForeignSession({}, 7)).toBe(false);
    expect(isForeignSession({ created_by: 8 }, undefined)).toBe(false);
  });
});

describe("foreignOwnerIds", () => {
  it("returns each foreign creator once, sorted, without the viewer", () => {
    expect(
      foreignOwnerIds(
        [{ created_by: 9 }, { created_by: 7 }, { created_by: "8" }, { created_by: 9 }, {}],
        7,
      ),
    ).toEqual(["8", "9"]);
  });

  it("is empty when every session is the viewer's own", () => {
    expect(foreignOwnerIds([{ created_by: 7 }, { created_by: "7" }], 7)).toEqual([]);
  });
});

describe("canReadUserNames", () => {
  it("follows the users right of the role, and the super admin flag", () => {
    expect(canReadUserNames({ id: 1, super_admin: true })).toBe(true);
    expect(canReadUserNames({ id: 1, role: { users: "read" } })).toBe(true);
    expect(canReadUserNames({ id: 1, role: { users: "write" } })).toBe(true);
    expect(canReadUserNames({ id: 1, role: { users: null } })).toBe(false);
    expect(canReadUserNames({ id: 1, role: "role-id" })).toBe(false);
    expect(canReadUserNames({ id: 1 })).toBe(false);
    expect(canReadUserNames(null)).toBe(false);
  });
});

describe("ownerDisplayName", () => {
  it("prefers the name, then first and last name, then the email", () => {
    expect(ownerDisplayName({ id: 8, name: "Alex Example", email: "alex@example.com" })).toBe(
      "Alex Example",
    );
    expect(ownerDisplayName({ id: 8, name: " ", firstname: "Alex", lastname: "Example" })).toBe(
      "Alex Example",
    );
    expect(ownerDisplayName({ id: 8, firstname: "Alex" })).toBe("Alex");
    expect(ownerDisplayName({ id: 8, email: "alex@example.com" })).toBe("alex@example.com");
  });

  it("is null without anything to show", () => {
    expect(ownerDisplayName({ id: 8 })).toBeNull();
    expect(ownerDisplayName(null)).toBeNull();
  });
});

describe("ownerNamesById", () => {
  it("keys the names by the owner id as a string", () => {
    expect(
      ownerNamesById([{ id: 8, name: "Alex Example" }, { id: "9", email: "sam@example.com" }, { id: 10 }, null]),
    ).toEqual({ "8": "Alex Example", "9": "sam@example.com" });
  });

  it("is empty without data", () => {
    expect(ownerNamesById(undefined)).toEqual({});
  });
});
