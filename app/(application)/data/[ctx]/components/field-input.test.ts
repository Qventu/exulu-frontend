import { describe, expect, it } from "vitest";

import { buildFieldInput } from "./field-input";

const fields = [
  { name: "amount", type: "decimal" },
  { name: "qty", type: "number" },
];

describe("buildFieldInput", () => {
  it("canonicalises decimals and leaves number fields alone", () => {
    expect(buildFieldInput(fields, { amount: "12.", qty: "5." })).toEqual({
      amount: "12",
      qty: "5.",
    });
  });
  it("sends null for empty or lone-minus decimals", () => {
    expect(buildFieldInput(fields, { amount: "-" }).amount).toBeNull();
    expect(buildFieldInput(fields, { amount: "" }).amount).toBeNull();
    expect(buildFieldInput(fields, {}).amount).toBeNull();
  });
});
