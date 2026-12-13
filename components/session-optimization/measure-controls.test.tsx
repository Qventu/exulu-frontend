// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";

import { MeasureControls, type MeasureControlsProps } from "./measure-controls";

// Radix measures the slider track; jsdom has no ResizeObserver.
globalThis.ResizeObserver ??= class {
  observe() {}
  unobserve() {}
  disconnect() {}
};

const base: MeasureControlsProps = {
  values: {
    dedupe_search_hits: true,
    search_result_cap_enabled: true,
    search_result_cap_tokens: 20000,
  },
  capRange: { min: 5000, max: 50000, step: 5000 },
  onChange: () => {},
};

function show(props: Partial<MeasureControlsProps> = {}) {
  return render(
    <NextIntlClientProvider locale="en" messages={en}>
      <MeasureControls {...base} {...props} />
    </NextIntlClientProvider>,
  );
}

describe("MeasureControls", () => {
  afterEach(cleanup);

  it("reports a toggled checkbox with only that key", () => {
    const onChange = vi.fn();
    show({ onChange });
    fireEvent.click(screen.getByRole("checkbox", { name: "Do not resend hits already delivered" }));
    expect(onChange).toHaveBeenCalledTimes(1);
    expect(onChange).toHaveBeenCalledWith({ dedupe_search_hits: false });
  });

  it("shows the cap as k tokens and commits slider values on the step grid", () => {
    const onChange = vi.fn();
    show({ onChange });
    expect(screen.getByText("20k tokens")).toBeTruthy();
    const thumb = screen.getByRole("slider", { name: "Size per search" });
    expect(thumb.getAttribute("aria-valuenow")).toBe("20000");
    fireEvent.keyDown(thumb, { key: "ArrowRight" });
    expect(onChange).toHaveBeenCalledWith({ search_result_cap_tokens: 25000 });
    fireEvent.keyDown(thumb, { key: "End" });
    expect(onChange).toHaveBeenLastCalledWith({ search_result_cap_tokens: 50000 });
    for (const [patch] of onChange.mock.calls) {
      expect(patch.search_result_cap_tokens % 5000).toBe(0);
    }
  });

  it("swallows a rejecting onChange and falls back to the stored value", async () => {
    const onChange = vi.fn().mockRejectedValue(new Error("nope"));
    show({ onChange });
    fireEvent.keyDown(screen.getByRole("slider"), { key: "ArrowRight" });
    await waitFor(() => expect(screen.getByText("20k tokens")).toBeTruthy());
    expect(onChange).toHaveBeenCalledTimes(1);
  });

  it("renders shares as -N % and null as 'no data yet'", () => {
    show({ shares: { dedupe_search_hits: 4, search_result_cap: null } });
    expect(screen.getByText("-4 %").className).toContain("text-success");
    expect(screen.getByText("no data yet")).toBeTruthy();
  });

  it("renders no share figures when shares is not passed", () => {
    show();
    expect(screen.queryByText("no data yet")).toBeNull();
    expect(screen.queryByText(/ %$/)).toBeNull();
  });

  it("disables all controls", () => {
    show({ disabled: true });
    for (const box of screen.getAllByRole("checkbox")) {
      expect(box.hasAttribute("disabled")).toBe(true);
    }
    expect(
      screen.getByRole("slider").getAttribute("data-disabled"),
    ).not.toBeNull();
  });

  const off = {
    dedupe_search_hits: true,
    search_result_cap_enabled: false,
    search_result_cap_tokens: 20000,
  };

  it("with the cap off the slider is disabled, keeps the budget and no share shows", () => {
    show({
      values: off,
      shares: { dedupe_search_hits: 4, search_result_cap: 9 },
    });
    const box = screen.getByRole("checkbox", {
      name: "Limit the size per search",
    });
    expect(box.getAttribute("aria-checked")).toBe("false");
    expect(
      screen.getByRole("slider").getAttribute("data-disabled"),
    ).not.toBeNull();
    expect(screen.getByText("20k tokens")).toBeTruthy();
    expect(screen.queryByText("-9 %")).toBeNull();
    expect(screen.getByText("-4 %")).toBeTruthy();
  });

  it("with the cap on the slider is enabled and the share shows", () => {
    show({ shares: { dedupe_search_hits: 4, search_result_cap: 9 } });
    expect(
      screen
        .getByRole("checkbox", { name: "Limit the size per search" })
        .getAttribute("aria-checked"),
    ).toBe("true");
    expect(screen.getByRole("slider").getAttribute("data-disabled")).toBeNull();
    expect(screen.getByText("-9 %")).toBeTruthy();
  });

  it("always warns in the attention colour, never primary", () => {
    show({ values: off });
    const warning = screen.getByText(
      en.sessionOptimization.measures.search_result_cap.warning,
    );
    expect(warning.className).toContain("text-warning");
    expect(warning.className).not.toContain("primary");
  });

  it("toggling the cap checkbox emits only that key", () => {
    const onChange = vi.fn();
    show({ values: off, onChange });
    fireEvent.click(
      screen.getByRole("checkbox", { name: "Limit the size per search" }),
    );
    expect(onChange).toHaveBeenCalledWith({ search_result_cap_enabled: true });
  });
});
