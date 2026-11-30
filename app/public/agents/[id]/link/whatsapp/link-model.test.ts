import { describe, expect, it } from "vitest";
import { ChannelApiError, type CustomerLink } from "@/lib/api/whatsapp-channel";
import {
  expiryFrom,
  formatCountdown,
  isSessionExpired,
  secondsLeft,
  spacedCode,
  viewForError,
} from "./link-model";

const links: CustomerLink[] = [
  { id: "l1", identityMasked: "+49 *** 1234", expires_at: "2027-01-01T00:00:00Z" },
];

describe("expiryFrom", () => {
  it("adds the lifetime in seconds to now", () => {
    expect(expiryFrom(1000, 600)).toBe(601000);
  });
});

describe("secondsLeft", () => {
  it("counts whole seconds", () => {
    expect(secondsLeft(601000, 1000)).toBe(600);
  });
  it("is never negative", () => {
    expect(secondsLeft(1000, 5000)).toBe(0);
  });
  it("rounds a partial second down", () => {
    expect(secondsLeft(1999, 1000)).toBe(0);
  });
  it("counts a non-finite expiry or clock as 0", () => {
    expect(secondsLeft(NaN, 1000)).toBe(0);
    expect(secondsLeft(Infinity, 1000)).toBe(0);
    expect(secondsLeft(-Infinity, 1000)).toBe(0);
    expect(secondsLeft(601000, NaN)).toBe(0);
    expect(secondsLeft(expiryFrom(1000, NaN), 1000)).toBe(0);
    expect(secondsLeft(expiryFrom(1000, Infinity), 1000)).toBe(0);
  });
});

describe("formatCountdown", () => {
  it("formats minutes and padded seconds", () => {
    expect(formatCountdown(545)).toBe("9:05");
    expect(formatCountdown(0)).toBe("0:00");
    expect(formatCountdown(600)).toBe("10:00");
  });
  it("shows a non-finite input as 0:00", () => {
    expect(formatCountdown(NaN)).toBe("0:00");
    expect(formatCountdown(Infinity)).toBe("0:00");
    expect(formatCountdown(-Infinity)).toBe("0:00");
  });
});

describe("spacedCode", () => {
  it("splits the dash for reading aloud", () => {
    expect(spacedCode("AB12-CD34")).toBe("AB12 CD34");
  });
  it("leaves unknown shapes unchanged", () => {
    expect(spacedCode("x")).toBe("x");
  });
});

describe("isSessionExpired", () => {
  it("is true for a 401 only", () => {
    expect(isSessionExpired(new ChannelApiError("x", 401))).toBe(true);
    expect(isSessionExpired(new ChannelApiError("x", 403))).toBe(false);
    expect(isSessionExpired(new Error("401"))).toBe(false);
  });
});

describe("viewForError", () => {
  it("maps 404 to unavailable", () => {
    expect(viewForError(new ChannelApiError("x", 404), links)).toEqual({ kind: "unavailable" });
  });
  it("maps 403 to noAccess", () => {
    expect(viewForError(new ChannelApiError("x", 403), links)).toEqual({ kind: "noAccess" });
  });
  it("maps 429 to ready with rateLimited, keeping links", () => {
    expect(viewForError(new ChannelApiError("x", 429), links)).toEqual({
      kind: "ready",
      links,
      notice: "rateLimited",
    });
  });
  it("maps 503 to ready with tryLater, keeping links", () => {
    expect(viewForError(new ChannelApiError("x", 503), links)).toEqual({
      kind: "ready",
      links,
      notice: "tryLater",
    });
  });
  it("maps other statuses and plain errors to failed, keeping links", () => {
    const failed = { kind: "ready", links, notice: "failed" };
    expect(viewForError(new ChannelApiError("x", 500), links)).toEqual(failed);
    expect(viewForError(new Error("boom"), links)).toEqual(failed);
  });
});
