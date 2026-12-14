// @vitest-environment jsdom
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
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

// The utility-model select reads the model catalogue; no Apollo provider here.
vi.mock("@apollo/client", async (orig) => ({
  ...(await orig<typeof import("@apollo/client")>()),
  useQuery: () => ({
    data: {
      litellmCatalog: [
        { model_name: "gpt-5-mini" },
        { model_name: "gemini-flash" },
      ],
    },
    loading: false,
  }),
}));

// Radix Select needs these in jsdom.
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.setPointerCapture ??= () => {};
Element.prototype.releasePointerCapture ??= () => {};
Element.prototype.scrollIntoView ??= () => {};

const base: MeasureControlsProps = {
  values: {
    dedupe_search_hits: true,
    search_result_cap_enabled: true,
    search_result_cap_tokens: 20000,
    old_tool_outputs_enabled: true,
    old_tool_outputs_turns: 3,
    utility_model: "",
  },
  capRange: { min: 5000, max: 50000, step: 5000 },
  turnsRange: { min: 1, max: 10, step: 1 },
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
    fireEvent.click(
      screen.getByRole("checkbox", {
        name: "Do not resend hits already delivered",
      }),
    );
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
    expect(onChange).toHaveBeenLastCalledWith({
      search_result_cap_tokens: 50000,
    });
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
    show({
      shares: {
        dedupe_search_hits: 4,
        search_result_cap: null,
        old_tool_outputs: 2,
      },
    });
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
    expect(screen.getByRole("combobox").hasAttribute("disabled")).toBe(true);
    expect(screen.getByRole("spinbutton").hasAttribute("disabled")).toBe(true);
  });

  const off = {
    old_tool_outputs_enabled: true,
    old_tool_outputs_turns: 3,
    utility_model: "",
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

  describe("history and utility model", () => {
    const turnsBox = () =>
      screen.getByRole("spinbutton", { name: "Keep the last turns in full" });
    const oldBox = () =>
      screen.getByRole("checkbox", {
        name: "Shorten tool outputs from earlier turns",
      });

    it("toggling the old-outputs checkbox emits only that key", () => {
      const onChange = vi.fn();
      show({ onChange });
      fireEvent.click(oldBox());
      expect(onChange).toHaveBeenCalledTimes(1);
      expect(onChange).toHaveBeenCalledWith({
        old_tool_outputs_enabled: false,
      });
    });

    it("commits the turns on blur, clamped to the range, as one key", async () => {
      const onChange = vi.fn().mockResolvedValue(undefined);
      show({ onChange });
      expect((turnsBox() as HTMLInputElement).value).toBe("3");
      fireEvent.change(turnsBox(), { target: { value: "5" } });
      expect(onChange).not.toHaveBeenCalled();
      fireEvent.blur(turnsBox());
      expect(onChange).toHaveBeenLastCalledWith({ old_tool_outputs_turns: 5 });
      await waitFor(() =>
        expect((turnsBox() as HTMLInputElement).value).toBe("3"),
      );
      fireEvent.change(turnsBox(), { target: { value: "99" } });
      fireEvent.blur(turnsBox());
      expect(onChange).toHaveBeenLastCalledWith({ old_tool_outputs_turns: 10 });
      await waitFor(() =>
        expect((turnsBox() as HTMLInputElement).value).toBe("3"),
      );
      fireEvent.change(turnsBox(), { target: { value: "0" } });
      fireEvent.keyDown(turnsBox(), { key: "Enter" });
      expect(onChange).toHaveBeenLastCalledWith({ old_tool_outputs_turns: 1 });
    });

    it("shows the turns inline in the sentence, around the input", () => {
      show();
      expect(screen.getByText("Keep the last")).toBeTruthy();
      expect(screen.getByText("turns in full")).toBeTruthy();
    });

    it("keeps the typed turns until the save settles", async () => {
      let settle: () => void = () => {};
      const onChange = vi.fn(() => new Promise<void>((r) => (settle = r)));
      show({ onChange });
      fireEvent.change(turnsBox(), { target: { value: "6" } });
      fireEvent.blur(turnsBox());
      fireEvent.keyDown(turnsBox(), { key: "Enter" });
      expect(onChange).toHaveBeenCalledTimes(1);
      expect((turnsBox() as HTMLInputElement).value).toBe("6");
      settle();
      await waitFor(() =>
        expect((turnsBox() as HTMLInputElement).value).toBe("3"),
      );
    });

    it("sends nothing for an empty or unchanged turns value", () => {
      const onChange = vi.fn();
      show({ onChange });
      fireEvent.change(turnsBox(), { target: { value: "" } });
      fireEvent.blur(turnsBox());
      fireEvent.change(turnsBox(), { target: { value: "3" } });
      fireEvent.blur(turnsBox());
      expect(onChange).not.toHaveBeenCalled();
    });

    it("disables the turns field while the checkbox is off, keeping the value", () => {
      show({
        values: {
          ...base.values,
          old_tool_outputs_enabled: false,
          old_tool_outputs_turns: 4,
        },
      });
      expect(turnsBox().hasAttribute("disabled")).toBe(true);
      expect((turnsBox() as HTMLInputElement).value).toBe("4");
    });

    it("shows the old-outputs share only while the measure is on", () => {
      show({ shares: { old_tool_outputs: 8 } });
      expect(screen.getByText("-8 %")).toBeTruthy();
      cleanup();
      show({
        values: { ...base.values, old_tool_outputs_enabled: false },
        shares: { old_tool_outputs: 8 },
      });
      expect(screen.queryByText("-8 %")).toBeNull();
    });

    it("shows the utility calls as a count, never a percentage", () => {
      show({ utilityCalls: 1240 });
      expect(screen.getByText("1,240 calls moved")).toBeTruthy();
      expect(screen.queryByText(/%/)).toBeNull();
      cleanup();
      show({ utilityCalls: 1 });
      expect(screen.getByText("1 call moved")).toBeTruthy();
    });

    it('shows the agent\'s own model for "" and writes "" for the first entry', async () => {
      const onChange = vi.fn();
      show({
        onChange,
        values: { ...base.values, utility_model: "gemini-flash" },
      });
      const trigger = screen.getByRole("combobox");
      expect(trigger.textContent).toContain("gemini-flash");
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
      fireEvent.click(
        await screen.findByRole("option", { name: "Agent's own model" }),
      );
      expect(onChange).toHaveBeenCalledWith({ utility_model: "" });
    });

    it("writes the chosen catalogue model", async () => {
      const onChange = vi.fn();
      show({ onChange });
      const trigger = screen.getByRole("combobox");
      expect(trigger.textContent).toContain("Agent's own model");
      fireEvent.keyDown(trigger, { key: "ArrowDown" });
      fireEvent.click(
        await screen.findByRole("option", { name: /gpt-5-mini/i }),
      );
      expect(onChange).toHaveBeenCalledWith({ utility_model: "gpt-5-mini" });
    });

    it("flags a stored model that left the catalogue in the attention colour", () => {
      show({ values: { ...base.values, utility_model: "retired-model" } });
      const stale = screen.getByText("retired-model (not available)");
      expect(stale.className).toContain("text-warning");
      expect(stale.className).not.toContain("destructive");
    });
  });
});
