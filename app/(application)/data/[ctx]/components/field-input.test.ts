import { describe, expect, it } from "vitest";

import {
  buildCreateFieldInput,
  buildFieldInput,
  buildModalCreateFieldInput,
} from "./field-input";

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

describe.each([
  ["buildCreateFieldInput", buildCreateFieldInput],
  ["buildModalCreateFieldInput", buildModalCreateFieldInput],
])("%s", (_name, build) => {
  const fs = [...fields, { name: "note", type: "text" }];
  it("canonicalises decimals and leaves other fields exactly as before", () => {
    expect(build(fs, { amount: "12.", qty: "5.", note: "hi" })).toEqual({
      amount: "12",
      qty: "5.",
      note: "hi",
    });
    expect(build(fs, { amount: ".5" }).amount).toBe("0.5");
  });
  it("omits decimals that are not set", () => {
    expect("amount" in build(fs, { amount: "" })).toBe(false);
    expect("amount" in build(fs, { amount: "-" })).toBe(false);
    expect("amount" in build(fs, {})).toBe(false);
  });
  it("skips non-editable decimal fields", () => {
    expect(
      build([{ name: "amount", type: "decimal", editable: false }], {
        amount: "1",
      }),
    ).toEqual({});
  });
});

describe("buildCreateFieldInput", () => {
  it("skips calculated fields", () => {
    expect(
      buildCreateFieldInput(
        [{ name: "amount", type: "decimal", calculated: true }],
        { amount: "1" },
      ),
    ).toEqual({});
  });
});
