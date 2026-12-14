// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it } from "vitest";

import de from "@/messages/de.json";
import en from "@/messages/en.json";

import { EnergyEstimate } from "./energy-estimate";

globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

function show(props: { lowWh: number; highWh: number }, locale: "en" | "de" = "en") {
  return render(
    <NextIntlClientProvider locale={locale} messages={locale === "en" ? en : de}>
      <EnergyEstimate {...props} tableVersion={1} />
    </NextIntlClientProvider>,
  );
}

describe("EnergyEstimate", () => {
  afterEach(cleanup);

  it("shows the range labelled as an estimate, in the success colour", () => {
    show({ lowWh: 700, highWh: 10000 });
    const line = screen.getByText(/0\.7–10 kWh/);
    expect(line.textContent).toMatch(/estimate/i);
    expect(line.className).toContain("text-success");
    expect(line.className).not.toMatch(/primary/);
  });

  it("is labelled Schätzung in German", () => {
    show({ lowWh: 700, highWh: 10000 }, "de");
    expect(screen.getByText(/0,7–10 kWh/).textContent).toContain("Schätzung");
  });

  it("uses the less-than sentence without 'approx.' for tiny values", () => {
    show({ lowWh: 0.001, highWh: 0.002 });
    const line = screen.getByText(/< 0\.1 Wh/);
    expect(line.textContent).toBe("< 0.1 Wh electricity saved (estimate)");
  });

  it("uses the German less-than sentence", () => {
    show({ lowWh: 0, highWh: 0.04 }, "de");
    expect(screen.getByText(/< 0,1 Wh/).textContent).toBe("< 0,1 Wh Strom gespart (Schätzung)");
  });

  it("renders nothing when there is no estimate", () => {
    const { container } = show({ lowWh: 0, highWh: 0 });
    expect(container.textContent).toBe("");
  });

  it("keeps the note collapsed, opens it with the keyboard-reachable trigger, shows the version", () => {
    show({ lowWh: 700, highWh: 10000 });
    const trigger = screen.getByRole("button", { name: en.sessionOptimization.energy.how });
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
    expect(screen.queryByText(/Current table version 1/)).toBeNull();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("true");
    expect(screen.getByText(/Current table version 1/)).toBeTruthy();
    fireEvent.click(trigger);
    expect(trigger.getAttribute("aria-expanded")).toBe("false");
  });
});
