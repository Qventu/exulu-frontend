import { describe, expect, it } from "vitest";

import { fallbackTitle } from "./items";

describe("fallbackTitle", () => {
  it("drops a leading UUID and its separator", () => {
    expect(fallbackTitle("7139e339-8a29-4689-bc42-2aae9b2baa62-open_pulse_pitch")).toBe("open_pulse_pitch");
    expect(fallbackTitle("7139E339-8A29-4689-BC42-2AAE9B2BAA62_pitch")).toBe("pitch");
  });

  it("drops a trailing .html or .htm, and nothing else", () => {
    expect(fallbackTitle("ai.open-kunden.explainer.html")).toBe("ai.open-kunden.explainer");
    expect(fallbackTitle("guide.HTM")).toBe("guide");
    expect(fallbackTitle("report.pdf")).toBe("report.pdf");
  });

  it("leaves an ordinary slug alone", () => {
    expect(fallbackTitle("mission-aufzug-dashboard")).toBe("mission-aufzug-dashboard");
  });

  it("never returns an empty title", () => {
    expect(fallbackTitle("7139e339-8a29-4689-bc42-2aae9b2baa62.html")).toBe("7139e339-8a29-4689-bc42-2aae9b2baa62");
    expect(fallbackTitle(".html")).toBe(".html");
  });
});
