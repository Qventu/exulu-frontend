// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, test, vi } from "vitest";

import enMessages from "@/messages/en.json";

import type { ArtifactListItem } from "../items";

// The RBAC picker loads users, roles and teams from the backend; here it is a
// button per choice that reports what the real one would.
vi.mock("@/components/rbac", () => ({
  RBACControl: ({ onChange }: { onChange: (mode: string, users: unknown[], roles: unknown[], teams: unknown[]) => void }) => (
    <div>
      <button type="button" onClick={() => onChange("teams", [], [], [{ id: "t1", rights: "read" }])}>
        pick teams
      </button>
      <button type="button" onClick={() => onChange("users", [{ id: 1, rights: "read" }], [], [])}>
        pick users
      </button>
    </div>
  ),
}));

import { BulkSharingDialog } from "./bulk-actions";

const KEEPS = "Externally released artifacts in this selection stay released and will be reachable by the teams you choose here.";
const ENDS = "Externally released artifacts in this selection will no longer be released.";

const items = [{ id: "1", name: "a", canManage: true }, { id: "2", name: "b", canManage: true }] as unknown as ArtifactListItem[];

const mount = () =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <BulkSharingDialog items={items} onOpenChange={() => {}} onDone={() => {}} />
    </NextIntlClientProvider>,
  );

afterEach(cleanup);

describe("BulkSharingDialog release notices", () => {
  test("login + teams says released artifacts stay released and reach the chosen teams", () => {
    mount();
    expect(screen.queryByText(KEEPS)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: enMessages.artifacts.accessLoginOption }));
    fireEvent.click(screen.getByText("pick teams"));
    expect(screen.getByText(KEEPS)).toBeTruthy();
    expect(screen.queryByText(ENDS)).toBeNull();
  });

  test("any other choice keeps the notice that the release ends", () => {
    mount();
    fireEvent.click(screen.getByRole("button", { name: enMessages.artifacts.accessLoginOption }));
    fireEvent.click(screen.getByText("pick users"));
    expect(screen.getByText(ENDS)).toBeTruthy();
    expect(screen.queryByText(KEEPS)).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: enMessages.artifacts.accessPublicOption }));
    expect(screen.getByText(ENDS)).toBeTruthy();
    expect(screen.queryByText(KEEPS)).toBeNull();
  });
});
