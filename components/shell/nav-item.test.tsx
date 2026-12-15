// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it, vi } from "vitest";

import { SidebarProvider } from "@/components/ui/sidebar";
import messages from "@/messages/en.json";
import { NAV_ENTRIES } from "./nav-config";
import { NavItem } from "./nav-item";

vi.mock("next/navigation", () => ({ usePathname: () => "/agents" }));
vi.mock("@/hooks/use-mobile", () => ({ useIsMobile: () => true }));

afterEach(cleanup);

function renderAgents() {
  const entry = NAV_ENTRIES.find(({ id }) => id === "agents")!;
  const onSelect = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <SidebarProvider>
        <ul>
          <NavItem entry={entry} onSelect={onSelect} />
        </ul>
      </SidebarProvider>
    </NextIntlClientProvider>,
  );
  return { link: screen.getByRole("link", { name: "Agents" }), onSelect };
}

it("keeps the animated artwork decorative inside the current link", () => {
  const { link } = renderAgents();
  expect(link.getAttribute("href")).toBe("/agents");
  expect(link.getAttribute("aria-current")).toBe("page");
  expect(link.querySelectorAll("svg")).toHaveLength(1);
  expect(link.querySelector("svg")?.getAttribute("aria-hidden")).toBe("true");
});

it.each(["pointerup", "pointercancel"])(
  "starts touch feedback before a click and clears it on %s",
  (endEvent) => {
    const { link, onSelect } = renderAgents();
    // jsdom 26 does not implement PointerEvent.
    const press = (pointerType: string) =>
      fireEvent(
        link,
        Object.assign(new Event("pointerdown", { bubbles: true }), {
          pointerType,
        }),
      );
    press("mouse");
    expect(link.hasAttribute("data-touching")).toBe(false);
    fireEvent.pointerUp(link);
    press("touch");
    expect(link.hasAttribute("data-touching")).toBe(true);
    fireEvent(link, new Event(endEvent, { bubbles: true }));
    expect(link.hasAttribute("data-touching")).toBe(false);
    expect(onSelect).not.toHaveBeenCalled();
  },
);
