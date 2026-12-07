// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, test } from "vitest";

import enMessages from "@/messages/en.json";

import { EMPTY_RBAC, SharingForm, sharingPayload } from "./sharing-form";

describe("sharingPayload", () => {
  test("sharingPayload omits agent_slots outside regular mode", () => {
    const value = { authMode: "public", expiry: "never", rightsMode: "public", rbac: EMPTY_RBAC, agentSlots: [{ key: "a", agentId: "a1" }] } as any;
    expect("agent_slots" in sharingPayload(value)).toBe(false);
  });

  test("sharingPayload includes agent_slots in regular mode", () => {
    const value = { authMode: "regular", expiry: "never", rightsMode: "private", rbac: EMPTY_RBAC, agentSlots: [{ key: "a", agentId: "a1" }] } as any;
    expect(sharingPayload(value).agent_slots).toEqual([{ key: "a", agentId: "a1" }]);
  });
});

describe("sharingPayload external_access", () => {
  const regular = { authMode: "regular", expiry: "never", rightsMode: "teams", rbac: { users: [], roles: [], teams: [{ id: "t1", rights: "read" }] }, agentSlots: [] } as any;
  test("released regular share sends the flag", () => expect(sharingPayload({ ...regular, externalAccess: true }).external_access).toBe(true));
  test("unknown flag is not sent", () => expect("external_access" in sharingPayload(regular)).toBe(false));
  test("moving a share off login clears the release in the same request", () =>
    expect(sharingPayload({ ...regular, authMode: "public", externalAccess: true }).external_access).toBe(false));
});

describe("SharingForm release notice", () => {
  const base = { authMode: "public", expiry: "never", rightsMode: "public", rbac: EMPTY_RBAC, agentSlots: [], password: "" } as any;
  const mount = (value: any) =>
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <SharingForm value={value} onChange={() => {}} shareName="x" />
      </NextIntlClientProvider>,
    );
  const text = "This artifact is released externally. Saving with this access mode ends the external release.";
  test("a released share moved off login says the release ends", () => {
    mount({ ...base, externalAccess: true });
    expect(screen.getByText(text)).toBeTruthy();
    cleanup();
    mount({ ...base, externalAccess: false });
    expect(screen.queryByText(text)).toBeNull();
  });
});

afterEach(cleanup);
