// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";
import type { Context } from "@/types/models/context";

import { ItemFormFields } from "./item-form-fields";

const context = {
  id: "ctx",
  fields: [{ name: "amount", label: "Amount", type: "decimal" }],
} as unknown as Context;

function Harness({ onChange }: { onChange: (d: unknown) => void }) {
  const [data, setData] = React.useState<Record<string, unknown>>({
    amount: "89.9",
  });
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ItemFormFields
        context={context}
        data={data}
        newItem={false}
        editing
        onDataChange={(d) => {
          onChange(d);
          setData(d as Record<string, unknown>);
        }}
      />
    </NextIntlClientProvider>
  );
}

afterEach(cleanup);

describe("decimal field editor", () => {
  it("renders a text input with inputMode decimal", () => {
    render(<Harness onChange={vi.fn()} />);
    const input = screen.getByDisplayValue("89.9") as HTMLInputElement;
    expect(input.type).toBe("text");
    expect(input.getAttribute("inputmode")).toBe("decimal");
  });

  it("refuses a fifth decimal and sends the string", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    const input = screen.getByDisplayValue("89.9") as HTMLInputElement;
    fireEvent.change(input, { target: { value: "12.345678" } });
    expect(onChange).not.toHaveBeenCalled();
    fireEvent.change(input, { target: { value: "12.3456" } });
    expect(onChange).toHaveBeenLastCalledWith({ amount: "12.3456" });
    expect((screen.getByDisplayValue("12.3456") as HTMLInputElement).value).toBe(
      "12.3456",
    );
  });

  it("ignores non-decimal text", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue("89.9"), {
      target: { value: "abc" },
    });
    expect(onChange).not.toHaveBeenCalled();
  });

  it("trims pasted surrounding whitespace", () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    fireEvent.change(screen.getByDisplayValue("89.9"), {
      target: { value: " 12.50" },
    });
    expect(onChange).toHaveBeenLastCalledWith({ amount: "12.50" });
  });
});
