// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

import { externalUserInput } from "../external-user";

const createUser = vi.fn();
vi.mock("../hooks", () => ({
  useCreateUser: () => createUser,
  generateSecurePassword: () => "Gen3rated!Pass",
}));

const query = vi.fn();
vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useApolloClient: () => ({ query }),
}));

vi.mock("@/components/widgets/team-selector", () => ({
  TeamSelector: ({
    value,
    onChange,
  }: {
    value?: string;
    onChange: (id: string) => void;
  }) => (
    <select
      aria-label="team"
      value={value ?? ""}
      onChange={(e) => onChange(e.target.value)}
    >
      <option value="">-</option>
      <option value="t1">Porsche PCH</option>
    </select>
  ),
}));

const seenPasswords: string[] = [];
vi.mock("@/components/ui/input", () => ({
  Input: ({ value, ...rest }: { value?: string; id?: string }) => {
    if (rest.id === "add-external-password") seenPasswords.push(String(value));
    return <input value={value} {...(rest as object)} readOnly={false} onChange={(rest as { onChange?: never }).onChange} />;
  },
}));

vi.mock("sonner", () => ({ toast: { success: vi.fn(), error: vi.fn() } }));

import { AddExternalUserDialog } from "./add-external-user-dialog";

const show = () =>
  render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <AddExternalUserDialog open onOpenChange={() => {}} />
    </NextIntlClientProvider>,
  );

let existing: unknown[] = [];

beforeEach(() => {
  seenPasswords.length = 0;
  createUser.mockReset().mockResolvedValue({});
  existing = [];
  query.mockReset().mockImplementation(async ({ variables }) => {
    if (variables?.filters) {
      return { data: { usersPagination: { items: existing } } };
    }
    return {
      data: {
        rolesPagination: {
          pageInfo: { hasNextPage: false },
          items: [
            { id: "r-user", name: "user" },
            { id: "r-ext", name: "external" },
          ],
        },
      },
    };
  });
});
afterEach(cleanup);

const fill = (email: string) => {
  fireEvent.change(screen.getByLabelText("Email"), { target: { value: email } });
  fireEvent.change(screen.getByLabelText("team"), { target: { value: "t1" } });
};
const submit = () =>
  fireEvent.click(screen.getByRole("button", { name: "Add external user" }));

describe("AddExternalUserDialog", () => {
  it("refuses an email that already exists, whatever its type", async () => {
    existing = [{ id: 5, type: "user" }];
    show();
    fill("Anna@Porsche.de");
    submit();
    await screen.findByText("An account with this email already exists.");
    expect(createUser).not.toHaveBeenCalled();
    const call = query.mock.calls.find(([a]) => a.variables?.filters)![0];
    expect(call.variables.filters).toEqual([{ email: { eq: "anna@porsche.de" } }]);
  });

  it("creates with exactly the external input", async () => {
    show();
    fill("anna@porsche.de");
    submit();
    await waitFor(() => expect(createUser).toHaveBeenCalledTimes(1));
    const sent = createUser.mock.calls[0][0];
    expect(sent).toEqual(
      externalUserInput({
        email: "anna@porsche.de",
        password: "Gen3rated!Pass",
        teamId: "t1",
        roleId: "r-ext",
        now: new Date(sent.emailVerified),
      }),
    );
    expect(sent.emailVerified).toBe(new Date(sent.emailVerified).toISOString());
  });

  it("stops when the role external does not exist", async () => {
    query.mockImplementation(async ({ variables }) =>
      variables?.filters
        ? { data: { usersPagination: { items: [] } } }
        : { data: { rolesPagination: { pageInfo: { hasNextPage: false }, items: [] } } },
    );
    show();
    fill("anna@porsche.de");
    submit();
    await screen.findByText("The role “external” does not exist on this instance.");
    expect(createUser).not.toHaveBeenCalled();
  });

  it("does not keep the typed password after the dialog closes", () => {
    const ui = (open: boolean) => (
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <AddExternalUserDialog open={open} onOpenChange={() => {}} />
      </NextIntlClientProvider>
    );
    const { rerender } = render(ui(true));
    fireEvent.change(screen.getByLabelText("Initial password"), {
      target: { value: "typed-secret-123" },
    });
    rerender(ui(false));
    seenPasswords.length = 0;
    rerender(ui(true));
    expect(seenPasswords).not.toContain("typed-secret-123");
    expect(
      (screen.getByLabelText("Initial password") as HTMLInputElement).value,
    ).toBe("Gen3rated!Pass");
  });

  it("clears email and password after a successful create", async () => {
    show();
    fill("anna@porsche.de");
    submit();
    await waitFor(() => expect(createUser).toHaveBeenCalled());
    await waitFor(() =>
      expect((screen.getByLabelText("Initial password") as HTMLInputElement).value).toBe(""),
    );
    expect((screen.getByLabelText("Email") as HTMLInputElement).value).toBe("");
  });
});
