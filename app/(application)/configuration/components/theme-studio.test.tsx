// @vitest-environment jsdom
import { MockedProvider, type MockedResponse } from "@apollo/client/testing";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import { afterEach, describe, expect, it, vi } from "vitest";

import {
  applyThemeToDocument,
  instanceThemeCss,
  THEME_STYLE_ID,
} from "@/lib/instance-theme";
import messages from "@/messages/en.json";

import type { PublishableTheme } from "../hooks";
import {
  GET_THEME_CONFIGURATION,
  UPDATE_THEME_CONFIGURATION,
} from "../queries";
import { SPECIAL_THEMES } from "../theme-presets";
import { ThemeStudio } from "./theme-studio";

vi.mock("@/lib/fonts", () => ({ fontVariables: "" }));
vi.mock("@/components/shell/mobile-topbar", () => ({
  MobileTopbarAction: () => null,
}));

const custom = {
  light: { "--tenant-color": "coral" },
  dark: { "--tenant-color": "pink" },
};
const terminal = SPECIAL_THEMES.find(
  (preset) => preset.id === "terminal",
)!.theme;
const item = (theme: PublishableTheme) => ({
  id: "theme-id",
  config_key: "theme_config",
  config_value: theme,
  description: "Platform theme configuration",
  createdAt: null,
  updatedAt: null,
});
function readTheme(theme: PublishableTheme) {
  return {
    request: {
      query: GET_THEME_CONFIGURATION,
      variables: { config_key: { eq: "theme_config" } },
    },
    result: {
      data: { platform_configurationsPagination: { items: [item(theme)] } },
    },
  };
}

async function setup(mocks: MockedResponse[] = []) {
  applyThemeToDocument(custom);
  render(
    <MockedProvider addTypename={false} mocks={[readTheme(custom), ...mocks]}>
      <NextIntlClientProvider locale="en" messages={messages}>
        <ThemeStudio />
      </NextIntlClientProvider>
    </MockedProvider>,
  );
  await waitFor(() => expect(button("Terminal").disabled).toBe(false));
}
const button = (name: string) =>
  screen.getByRole<HTMLButtonElement>("button", { name });
const openTab = (name: string) =>
  fireEvent.mouseDown(screen.getByRole("tab", { name }), { button: 0 });

afterEach(() => {
  cleanup();
  applyThemeToDocument({});
  document.getElementById(THEME_STYLE_ID)?.remove();
});

describe("ThemeStudio", () => {
  it("keeps a custom draft while browsing and can return to the saved theme", async () => {
    await setup();
    openTab("Customize");
    fireEvent.change(screen.getByDisplayValue("coral"), {
      target: { value: "orange" },
    });
    openTab("Theme library");
    fireEvent.click(button("Liquid Glass"));
    fireEvent.click(button("Terminal"));
    expect(button("Terminal").getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(button("Restore my edits"));
    openTab("Customize");
    expect(screen.getByDisplayValue("orange")).toBeTruthy();
    fireEvent.click(button("Discard changes"));
    expect(screen.getByDisplayValue("coral")).toBeTruthy();
    expect(button("Publish theme").disabled).toBe(true);
    expect(document.documentElement.dataset.impLight).toBeUndefined();
  });

  it("only updates the instance on confirmation and replaces both modes without stale variables", async () => {
    const update = vi.fn(() => ({
      data: { platform_configurationsUpdateOneById: { item: item(terminal) } },
    }));
    await setup([
      {
        request: {
          query: UPDATE_THEME_CONFIGURATION,
          variables: {
            id: "theme-id",
            data: {
              config_key: "theme_config",
              config_value: terminal,
              description: "Platform theme configuration",
            },
          },
        },
        result: update,
      },
      readTheme(terminal),
    ]);

    fireEvent.click(button("Terminal"));
    fireEvent.click(button("Publish theme"));
    const dialog = screen.getByRole("alertdialog");
    expect(update).not.toHaveBeenCalled();
    const tag = document.getElementById(THEME_STYLE_ID)!;
    expect(tag.textContent).toContain("--tenant-color");
    fireEvent.click(
      within(dialog).getByRole("button", { name: "Publish theme" }),
    );
    await waitFor(() =>
      expect(document.documentElement.dataset.impDark).toBe("terminal"),
    );
    expect(update).toHaveBeenCalledOnce();
    expect(document.documentElement.dataset.impLight).toBe("terminal");
    expect(tag.textContent).toBe(instanceThemeCss(terminal));
    expect(tag.textContent).not.toContain("--tenant-color");
    expect(button("Publish theme").disabled).toBe(true);
    applyThemeToDocument({ light: {}, dark: {} });
    expect(document.documentElement.dataset.impDark).toBeUndefined();
    expect(document.documentElement.dataset.impLight).toBeUndefined();
    expect(tag.textContent?.trim()).toBe("");
  });
});
