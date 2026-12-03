// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import enMessages from "@/messages/en.json";
import type { Context } from "@/types/models/context";

import { ItemCalculatedSection } from "./item-calculated-section";

afterEach(cleanup);

describe("ItemCalculatedSection decimal", () => {
  it("formats a calculated decimal with grouping", () => {
    const context = {
      id: "c",
      fields: [{ name: "total", label: "Total", type: "decimal", calculated: true }],
    } as unknown as Context;
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <ItemCalculatedSection
          context={context}
          item={{ id: "i", total: "1234567.5" } as never}
        />
      </NextIntlClientProvider>,
    );
    const toggle = screen.queryByText("1,234,567.5")
      ? null
      : screen.getAllByRole("button")[0];
    if (toggle) fireEvent.click(toggle);
    expect(screen.getByText("1,234,567.5")).toBeTruthy();
  });
});
