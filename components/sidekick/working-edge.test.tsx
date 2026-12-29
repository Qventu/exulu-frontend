// @vitest-environment jsdom
/**
 * The Sidekick's "working" edge: a CSS-only glow around the panel while a turn
 * runs, and one status line saying what it is doing.
 *
 * The stylesheet is checked as text: jsdom applies no CSS, and what must not
 * regress there (no violet, a static outline under reduced motion, no pointer
 * capture) is a property of the file itself.
 */
import { readFileSync } from "node:fs";
import path from "node:path";

import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, test } from "vitest";

import deMessages from "@/messages/de.json";
import enMessages from "@/messages/en.json";

import { WorkingEdge } from "./working-edge";
import type { TurnActivity } from "@/app/(application)/chat/use-turn-progress";

afterEach(cleanup);

function renderEdge(activity: TurnActivity, locale: "en" | "de" = "en") {
  return render(
    <NextIntlClientProvider
      locale={locale}
      messages={locale === "en" ? enMessages : deMessages}
    >
      <WorkingEdge activity={activity}>
        <div data-testid="content">conversation</div>
      </WorkingEdge>
    </NextIntlClientProvider>,
  );
}

const wrapper = (container: HTMLElement) =>
  container.querySelector<HTMLElement>('[data-slot="sidekick-working-edge"]')!;

describe("WorkingEdge", () => {
  test("idle: the content only, no edge and no status text", () => {
    const { container } = renderEdge("idle");
    expect(screen.getByTestId("content")).toBeTruthy();
    expect(wrapper(container).hasAttribute("data-working")).toBe(false);
    expect(container.querySelector("[data-edge]")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("");
  });

  test("working with no tool running: the edge and \"Thinking…\"", () => {
    const { container } = renderEdge("thinking");
    expect(wrapper(container).getAttribute("data-working")).toBe("true");
    const edge = container.querySelector("[data-edge]");
    expect(edge).not.toBeNull();
    expect(edge!.getAttribute("aria-hidden")).toBe("true");
    expect(screen.getByRole("status").textContent).toBe("Thinking…");
  });

  test.each([
    ["sidekick_read", "Looking something up…"],
    ["sidekick_playbook", "Reading the method…"],
    ["sidekick_artifact_screenshot", "Taking screenshot…"],
    ["sidekick_agent_create", "Preparing a new agent…"],
    ["sidekick_agent_update", "Preparing a change…"],
    ["some_other_tool", "Working…"],
  ])("a running %s reads %s", (tool, text) => {
    renderEdge(`tool:${tool}`);
    expect(screen.getByRole("status").textContent).toBe(text);
  });

  test("waiting for approval: the edge stops and the line says so", () => {
    const { container } = renderEdge("waiting-for-approval");
    expect(wrapper(container).hasAttribute("data-working")).toBe(false);
    expect(wrapper(container).getAttribute("data-waiting")).toBe("true");
    expect(container.querySelector("[data-edge]")).toBeNull();
    expect(screen.getByRole("status").textContent).toBe("Waiting for your approval");
  });

  test("speaks German too", () => {
    renderEdge("tool:sidekick_agent_update", "de");
    expect(screen.getByRole("status").textContent).toBe("Bereitet eine Änderung vor…");
    cleanup();
    renderEdge("waiting-for-approval", "de");
    expect(screen.getByRole("status").textContent).toBe("Wartet auf Ihre Freigabe");
  });
});

// ---------------------------------------------------------------------------
// The stylesheet
// ---------------------------------------------------------------------------

const css = readFileSync(path.join(__dirname, "working-edge.module.css"), "utf8");
/** Comments may name what is banned; only the rules count. */
const rules = css.replace(/\/\*[\s\S]*?\*\//g, "");

/** Hue (0–360) and saturation (0–1) of an sRGB colour. */
function rgbHue(r: number, g: number, b: number): { hue: number; sat: number } {
  const [rn, gn, bn] = [r / 255, g / 255, b / 255];
  const max = Math.max(rn, gn, bn);
  const min = Math.min(rn, gn, bn);
  const delta = max - min;
  if (delta === 0) return { hue: 0, sat: 0 };
  let hue: number;
  if (max === rn) hue = ((gn - bn) / delta) % 6;
  else if (max === gn) hue = (bn - rn) / delta + 2;
  else hue = (rn - gn) / delta + 4;
  hue = (hue * 60 + 360) % 360;
  const light = (max + min) / 2;
  const sat = delta / (1 - Math.abs(2 * light - 1));
  return { hue, sat };
}

/** HSL hues from blue-violet through purple and magenta to pink. */
const inVioletToPink = (hue: number) => hue >= 255 && hue <= 345;
/** The same band on OKLCH's hue wheel (violet ≈ 290, pink ≈ 350). */
const inVioletToPinkOklch = (hue: number) => hue >= 275 || hue <= 5;

const NAMED = /\b(violet|purple|magenta|fuchsia|orchid|plum|pink|hotpink|deeppink|lavender|indigo|thistle|rebeccapurple|blueviolet|darkviolet|darkorchid|mediumpurple|mediumorchid|darkmagenta|mediumvioletred|palevioletred|slateblue|mediumslateblue|darkslateblue)\b/i;

/** Every colour in a stylesheet that falls in the violet-to-pink range. */
function violetColours(text: string): string[] {
  const found: string[] = [];
  for (const match of text.matchAll(/#([0-9a-f]{3,8})\b/gi)) {
    let hex = match[1];
    if (hex.length === 3 || hex.length === 4) hex = [...hex.slice(0, 3)].map((c) => c + c).join("");
    if (hex.length !== 6 && hex.length !== 8) continue;
    const [r, g, b] = [0, 2, 4].map((i) => parseInt(hex.slice(i, i + 2), 16));
    const { hue, sat } = rgbHue(r, g, b);
    if (sat > 0.1 && inVioletToPink(hue)) found.push(match[0]);
  }
  for (const match of text.matchAll(/rgba?\(\s*([\d.]+)[\s,]+([\d.]+)[\s,]+([\d.]+)/gi)) {
    const { hue, sat } = rgbHue(Number(match[1]), Number(match[2]), Number(match[3]));
    if (sat > 0.1 && inVioletToPink(hue)) found.push(match[0]);
  }
  for (const match of text.matchAll(/hsla?\(\s*(-?[\d.]+)(deg|turn)?[\s,]+([\d.]+)%/gi)) {
    let hue = Number(match[1]) * (match[2] === "turn" ? 360 : 1);
    hue = ((hue % 360) + 360) % 360;
    if (Number(match[3]) > 10 && inVioletToPink(hue)) found.push(match[0]);
  }
  for (const match of text.matchAll(/oklch\(\s*[\d.]+%?\s+([\d.]+)\s+(-?[\d.]+)/gi)) {
    const hue = ((Number(match[2]) % 360) + 360) % 360;
    if (Number(match[1]) > 0.03 && inVioletToPinkOklch(hue)) found.push(match[0]);
  }
  const named = text.match(new RegExp(NAMED, "gi"));
  if (named) found.push(...named);
  // The theme's own violet tokens: --primary and --ring are violet, and the
  // chart series include violet and pink.
  const tokens = text.match(/var\(--(primary|ring|chart-\d+)\b[^)]*\)/g);
  if (tokens) found.push(...tokens);
  return found;
}

describe("where the edge is drawn", () => {
  const inPanel = (role: "complementary" | "dialog", activity: TurnActivity) =>
    render(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <aside role={role} data-testid="panel">
          <header>Sidekick</header>
          <WorkingEdge activity={activity}>
            <div>conversation</div>
          </WorkingEdge>
        </aside>
      </NextIntlClientProvider>,
    );

  // Reported from a live instance: the glow stopped below the panel's header.
  test.each(["complementary", "dialog"] as const)("inside a panel (%s) it is drawn on the panel itself, so it goes around the header too", (role) => {
    const { container } = inPanel(role, "thinking");
    const panel = screen.getByTestId("panel");
    const edge = container.querySelector("[data-edge]")!;
    expect(edge.parentElement).toBe(panel);
    expect(wrapper(container).querySelector("[data-edge]")).toBeNull();
    expect(container.querySelectorAll("[data-edge]")).toHaveLength(1);
  });

  test("it leaves the panel when the work ends", () => {
    const view = inPanel("complementary", "thinking");
    expect(view.container.querySelector("[data-edge]")).not.toBeNull();
    view.rerender(
      <NextIntlClientProvider locale="en" messages={enMessages}>
        <aside role="complementary" data-testid="panel">
          <header>Sidekick</header>
          <WorkingEdge activity="idle">
            <div>conversation</div>
          </WorkingEdge>
        </aside>
      </NextIntlClientProvider>,
    );
    expect(view.container.querySelector("[data-edge]")).toBeNull();
  });

  test("outside a panel it stays on its own wrapper", () => {
    const { container } = renderEdge("thinking");
    expect(wrapper(container).querySelector("[data-edge]")).not.toBeNull();
  });
});

describe("the working edge stylesheet", () => {
  test("the violet check catches violet, purple and pink in every notation", () => {
    for (const sample of [
      "#8b5cf6",
      "#a855f7",
      "#ec4899",
      "#c0f",
      "rgb(139 92 246)",
      "rgba(168, 85, 247, 0.5)",
      "hsl(258 100% 60%)",
      "hsl(0.8turn 70% 50%)",
      "hsla(330, 81%, 60%, 0.4)",
      "oklch(0.6 0.2 300)",
      "oklch(65% 0.25 350)",
      "color: violet",
      "hsl(var(--primary) / 0.4)",
    ]) {
      expect(violetColours(sample), sample).not.toEqual([]);
    }
    for (const sample of [
      "#14b8a6",
      "#0f4c5c",
      "#f59e0b",
      "rgb(20 184 166)",
      "hsl(173 80% 40%)",
      "hsl(38 92% 50%)",
      "oklch(0.7 0.12 185)",
      "#000",
      "#ffffff",
    ]) {
      expect(violetColours(sample), sample).toEqual([]);
    }
  });

  test("has no violet, purple, magenta or pink anywhere, light or dark", () => {
    expect(violetColours(rules)).toEqual([]);
  });

  test("animates nothing under reduced motion and keeps a static outline", () => {
    const reduced = rules.match(
      /@media\s*\(prefers-reduced-motion:\s*reduce\)\s*\{([\s\S]*?)\n\}/,
    );
    expect(reduced).not.toBeNull();
    expect(reduced![1]).toMatch(/animation:\s*none/);
    // The blurred bloom is motion-only decoration: it is not shown at all.
    expect(reduced![1]).toMatch(/\.bloom\s*\{\s*display:\s*none/);
    expect(reduced![1]).toMatch(/border|outline|box-shadow/);
  });

  test("never takes pointer events", () => {
    expect(rules).toMatch(/pointer-events:\s*none/);
  });
});
