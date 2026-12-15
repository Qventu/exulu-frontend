// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, expect, it } from "vitest";

import en from "@/messages/en.json";
import { PageToolLinks } from "./page-tool-links";

afterEach(cleanup);

it.each([
  ["artifacts", "Companion server", "/companion"],
  ["analytics", "Session optimization", "/session-optimization"],
] as const)("only admins get the %s tool link", (parent, label, href) => {
  const links = (admin: boolean) => (
    <NextIntlClientProvider locale="en" messages={en}>
      <PageToolLinks parent={parent} user={{ super_admin: admin }} />
    </NextIntlClientProvider>
  );
  const { rerender } = render(links(false));
  expect(screen.queryByRole("link")).toBeNull();
  rerender(links(true));
  expect(screen.getAllByRole("link")).toHaveLength(1);
  expect(screen.getByRole("link", { name: label }).getAttribute("href")).toBe(href);
});
