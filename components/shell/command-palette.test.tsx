// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import { CommandPalette } from "./command-palette";

const push = vi.hoisted(() => vi.fn());
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => ({ push }) }));
vi.mock("@/components/shell/language-provider", () => ({ useLanguage: () => ({ locale: "en" }) }));
vi.mock("@/components/ui/sidebar", () => ({ useSidebar: () => ({}) }));
vi.mock("@/hooks/use-shared-artifacts", () => ({
  useSharedArtifacts: (enabled: boolean) => ({
    items: enabled
      ? [
          {
            id: "1",
            name: "pitch",
            displayTitle: "Matrix",
            type: { labelKey: "typeApp" },
            href: "/artifacts/open/pitch",
          },
          { id: "2", name: "pitch-two", displayTitle: "Archived", archived: true },
          { id: "3", name: "pitch-three", displayTitle: "Expired", expired: true },
        ]
      : [],
  }),
}));
vi.mock("@apollo/client", async (actual) => ({
  ...(await actual<typeof import("@apollo/client")>()),
  useQuery: (_: unknown, options: { skip: boolean; variables?: { search?: string } }) => ({
    data:
      options.skip || !options.variables?.search
        ? {}
        : {
            agentAccessPreview: [
              { id: "agent", name: "Pitch assistant", active: true, canConfigure: false },
              { id: "builder", name: "Pitch builder", active: true, canConfigure: true },
            ],
          },
  }),
}));
beforeEach(() => {
  vi.stubGlobal(
    "ResizeObserver",
    class {
      observe() {}
      unobserve() {}
      disconnect() {}
    },
  );
  Element.prototype.scrollIntoView = vi.fn();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  push.mockReset();
});
function open() {
  render(
    <NextIntlClientProvider locale="en" messages={messages}>
      <CommandPalette user={{ super_admin: true }} config={{}} />
    </NextIntlClientProvider>,
  );
  fireEvent.keyDown(window, { key: "k", ctrlKey: true });
  return screen.getByRole("combobox");
}
it("keeps navigation independent of search and opens the first readable artifact on Enter", async () => {
  const input = open();
  expect(screen.getByText(messages.navigation.artifacts)).toBeTruthy();
  fireEvent.change(input, { target: { value: "pitch" } });
  expect(await screen.findByText(/Matrix ·/)).toBeTruthy();
  expect(screen.queryByText(/Archived|Expired/)).toBeNull();
  fireEvent.keyDown(input, { key: "Enter" });
  expect(push).toHaveBeenCalledWith("/artifacts/open/pitch");
});
it("offers chat first and restricts configuration to writable rows", async () => {
  fireEvent.change(open(), { target: { value: "pitch" } });
  const result = await screen.findByText(/Pitch assistant · Start chat/);
  expect(screen.queryByText(/Pitch assistant · Configure/)).toBeNull();
  expect(screen.getByText(/Pitch builder · Configure/)).toBeTruthy();
  fireEvent.click(result);
  expect(push).toHaveBeenCalledWith("/chat/agent/new");
});
