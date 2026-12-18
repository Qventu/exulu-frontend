// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";
import { RoleDetailPanel } from "./role-detail-panel";

const update = vi.fn().mockResolvedValue({});
vi.mock("../hooks", () => ({
  useCreateUserRole: () => [vi.fn(), false],
  useUpdateUserRole: () => [update, false],
  useRemoveUserRole: () => [vi.fn(), false],
}));

afterEach(() => {
  cleanup();
  update.mockClear();
});

it.each([
  ["Write", "write"],
  ["None", null],
])("saves Knowledge %s independently of Agents", async (label, knowledge) => {
  render(
    <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
      <RoleDetailPanel
        role={{
          id: "staff",
          name: "Staff",
          agents: "write",
          knowledge: "read",
        }}
        onSaved={vi.fn()}
        onDeleted={vi.fn()}
      />
    </NextIntlClientProvider>,
  );
  expect(
    screen.getByLabelText("Knowledge bases — Read").getAttribute("data-state"),
  ).toBe("on");
  fireEvent.click(screen.getByLabelText("Knowledge bases — " + label));
  fireEvent.click(screen.getByRole("button", { name: /^save/i }));
  await waitFor(() =>
    expect(update).toHaveBeenCalledWith(
      "staff",
      expect.objectContaining({ knowledge, agents: "write" }),
    ),
  );
});

it.each([
  [null, "unchecked", true],
  [true, "checked", false],
])(
  "inference %s loads %s and saves %s after a toggle",
  async (inference, state, expected) => {
    render(
      <NextIntlClientProvider locale="en" messages={enMessages} timeZone="UTC">
        <RoleDetailPanel
          role={{ id: "staff", name: "Staff", inference }}
          onSaved={vi.fn()}
          onDeleted={vi.fn()}
        />
      </NextIntlClientProvider>,
    );
    const toggle = screen.getByRole("switch", { name: "Allow inference" });
    expect(toggle.getAttribute("data-state")).toBe(state);
    fireEvent.click(toggle);
    fireEvent.click(screen.getByRole("button", { name: /^save/i }));
    await waitFor(() =>
      expect(update).toHaveBeenCalledWith(
        "staff",
        expect.objectContaining({ inference: expected }),
      ),
    );
  },
);
