// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useQuery: () => ({
    loading: false,
    data: {
      rolesPagination: {
        items: [
          { id: "r-inf", name: "Model access", inference: true },
          { id: "r-none", name: "Empty", inference: null },
          { id: "r-mixed", name: "Editor", agents: "write", inference: true },
        ],
      },
    },
  }),
}));

import { KeysRoleSelector } from "./keys-role-selector";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

/** Opens the picker and returns the summary line under the role's name. */
const summaryOf = (roleName: string, locale: "en" | "de" = "en") => {
  render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? enMessages : deMessages}>
      <KeysRoleSelector onChange={() => {}} />
    </NextIntlClientProvider>,
  );
  fireEvent.click(screen.getByRole("combobox"));
  return screen.getByText(roleName).nextElementSibling?.textContent;
};

describe("KeysRoleSelector permission summary", () => {
  it("describes an inference-only role as Inference, not as having no permissions", () => {
    expect(summaryOf("Model access")).toBe("Inference");
  });

  it("lists Inference after the read/write areas", () => {
    expect(summaryOf("Editor")).toBe("Agents: Read/Write, Inference");
  });

  it("still describes a role without any right as having none", () => {
    expect(summaryOf("Empty")).toBe(enMessages.keys.roles.noPermissions);
  });

  it("uses the German copy", () => {
    expect(summaryOf("Model access", "de")).toBe("Inference");
  });
});
