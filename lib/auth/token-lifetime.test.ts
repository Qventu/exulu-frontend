import { describe, expect, it } from "vitest";

import {
  DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS,
  personalTokenMaxAgeDays,
} from "./token-lifetime";

describe("personalTokenMaxAgeDays", () => {
  it("defaults to 90", () => {
    expect(DEFAULT_PERSONAL_TOKEN_MAX_AGE_DAYS).toBe(90);
  });

  it.each([
    [undefined, 90],
    ["", 90],
    ["abc", 90],
    ["0", 90],
    ["-5", 90],
    ["30", 30],
    ["365", 365],
    ["30.9", 30],
    ["3650", 3650],
    ["3651", 90],
    ["0.5", 90],
    ["1e21", 90],
    ["1e-7", 90],
    ["Infinity", 90],
    ["99999", 90],
  ])("PERSONAL_TOKEN_MAX_AGE_DAYS=%j gives %d", (value, expected) => {
    expect(personalTokenMaxAgeDays({ PERSONAL_TOKEN_MAX_AGE_DAYS: value })).toBe(expected);
  });

  it("reads process.env when called, not at import time", () => {
    const before = process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
    try {
      process.env.PERSONAL_TOKEN_MAX_AGE_DAYS = "45";
      expect(personalTokenMaxAgeDays()).toBe(45);
      delete process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
      expect(personalTokenMaxAgeDays()).toBe(90);
    } finally {
      if (before === undefined) delete process.env.PERSONAL_TOKEN_MAX_AGE_DAYS;
      else process.env.PERSONAL_TOKEN_MAX_AGE_DAYS = before;
    }
  });
});
