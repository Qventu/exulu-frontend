// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import { type AgentExamples, writeAgentExamples } from "@/lib/agent-examples";
import { type WelcomeTranslations, writeWelcomeTranslations } from "@/lib/welcome-message";
import enMessages from "@/messages/en.json";

// The popover select needs a real layout engine; a native select carries the
// same value / onValueChange contract.
vi.mock("@/components/ui/select", () => {
  const Ctx = React.createContext<{ value?: string; onValueChange?: (v: string) => void }>({});
  return {
    Select: ({ value, onValueChange, children }: { value?: string; onValueChange?: (v: string) => void; children: React.ReactNode }) => (
      <Ctx.Provider value={{ value, onValueChange }}>{children}</Ctx.Provider>
    ),
    SelectTrigger: ({ children: _children, ...rest }: { children?: React.ReactNode; "aria-label"?: string }) => {
      const ctx = React.useContext(Ctx);
      const items = React.useContext(ItemsCtx);
      return (
        <select
          aria-label={rest["aria-label"]}
          value={ctx.value ?? ""}
          onChange={(e) => ctx.onValueChange?.(e.target.value)}
        >
          <option value="">-</option>
          {items.map((code) => (
            <option key={code} value={code}>
              {code}
            </option>
          ))}
        </select>
      );
    },
    SelectValue: () => null,
    SelectContent: () => null,
    SelectItem: () => null,
  };
});
// The mocked trigger lists every language the control could offer; the test
// asserts on what the component does with the choice.
const ItemsCtx = React.createContext<string[]>(["fr", "it", "cs", "de"]);

import { WelcomeMessageField } from "./welcome-message-field";

type Seen = {
  message: string[];
  translations: WelcomeTranslations[];
  examples: AgentExamples[];
};

function Harness({
  seen,
  initialTranslations = { de: "Hallo" },
  initialExamples = {},
}: {
  seen: Seen;
  initialTranslations?: WelcomeTranslations;
  initialExamples?: AgentExamples;
}) {
  const [message, setMessage] = React.useState("Hello");
  const [translations, setTranslations] = React.useState(initialTranslations);
  const [examples, setExamples] = React.useState(initialExamples);
  return (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <WelcomeMessageField
        value={message}
        onChange={(next) => {
          seen.message.push(next);
          setMessage(next);
        }}
        translations={translations}
        onTranslationsChange={(next) => {
          seen.translations.push(next);
          setTranslations(next);
        }}
        examples={examples}
        onExamplesChange={(next) => {
          seen.examples.push(next);
          setExamples(next);
        }}
      />
    </NextIntlClientProvider>
  );
}

const box = (id: string) => document.getElementById(id) as HTMLTextAreaElement | null;
const input = (id: string) => document.getElementById(id) as HTMLInputElement | null;
const fresh = (): Seen => ({ message: [], translations: [], examples: [] });

describe("WelcomeMessageField", () => {
  afterEach(cleanup);

  it("shows the default and a field for each further language", () => {
    render(<Harness seen={fresh()} />);
    expect(box("agent-welcome-message")!.value).toBe("Hello");
    expect(box("agent-welcome-message-de")!.value).toBe("Hallo");
  });

  it("offers no field for the default language: the first field is that text", () => {
    render(<Harness seen={fresh()} />);
    expect(box("agent-welcome-message-en")).toBeNull();
  });

  it("edits the default and a version independently", () => {
    const seen = fresh();
    render(<Harness seen={seen} />);
    fireEvent.change(box("agent-welcome-message-de")!, { target: { value: "Hallo zusammen" } });
    expect(seen.translations.at(-1)).toEqual({ de: "Hallo zusammen" });
    expect(seen.message).toEqual([]);
    fireEvent.change(box("agent-welcome-message")!, { target: { value: "Hello there" } });
    expect(seen.message.at(-1)).toBe("Hello there");
  });

  it("keeps a trailing space or line break while someone is typing", () => {
    // Trimming belongs to the save, not to the keystroke.
    render(<Harness seen={fresh()} />);
    fireEvent.change(box("agent-welcome-message-de")!, { target: { value: "Hallo \n" } });
    expect(box("agent-welcome-message-de")!.value).toBe("Hallo \n");
  });
});

describe("WelcomeMessageField: languages beyond the interface", () => {
  afterEach(cleanup);

  it("shows every stored language, whichever field it was written for", () => {
    render(
      <Harness
        seen={fresh()}
        initialTranslations={{ de: "Hallo", fr: "Bonjour" }}
        initialExamples={{ default: ["Start?"], it: ["Come inizio?"] }}
      />,
    );
    expect(box("agent-welcome-message-fr")!.value).toBe("Bonjour");
    expect(box("agent-welcome-message-it")!.value).toBe("");
    expect(input("agent-examples-it-1")!.value).toBe("Come inizio?");
    // Each language is a named group, in its own name.
    expect(screen.getByRole("group", { name: "Français" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Italiano" })).toBeTruthy();
    expect(screen.getByRole("group", { name: "Deutsch" })).toBeTruthy();
  });

  it("keeps the other languages when one is edited", () => {
    const seen = fresh();
    render(
      <Harness seen={seen} initialTranslations={{ de: "Hallo", fr: "Bonjour", it: "Ciao" }} />,
    );
    fireEvent.change(box("agent-welcome-message-de")!, { target: { value: "Guten Tag" } });
    expect(writeWelcomeTranslations(seen.translations.at(-1))).toEqual({
      de: "Guten Tag",
      fr: "Bonjour",
      it: "Ciao",
    });
  });

  it("adds a language: a welcome field and three question inputs appear", () => {
    const seen = fresh();
    render(<Harness seen={seen} />);
    expect(box("agent-welcome-message-fr")).toBeNull();
    fireEvent.change(screen.getByLabelText("Add language"), { target: { value: "fr" } });
    expect(box("agent-welcome-message-fr")).not.toBeNull();
    expect(input("agent-examples-fr-1")).not.toBeNull();
    expect(input("agent-examples-fr-3")).not.toBeNull();
    expect(document.activeElement).toBe(box("agent-welcome-message-fr"));
    // Nothing is stored for it until something is written.
    expect(writeWelcomeTranslations(seen.translations.at(-1))).toEqual({ de: "Hallo" });
  });

  it("does not add a language twice", () => {
    const seen = fresh();
    render(<Harness seen={seen} />);
    fireEvent.change(screen.getByLabelText("Add language"), { target: { value: "de" } });
    expect(seen.translations).toEqual([]);
  });

  it("removes an added language from both fields, but offers no removal for an interface language", () => {
    const seen = fresh();
    render(
      <Harness
        seen={seen}
        initialTranslations={{ de: "Hallo", fr: "Bonjour" }}
        initialExamples={{ default: ["Start?"], fr: ["Par où commencer ?"] }}
      />,
    );
    expect(screen.queryByRole("button", { name: "Remove Deutsch" })).toBeNull();
    fireEvent.click(screen.getByRole("button", { name: "Remove Français" }));
    expect(seen.translations.at(-1)).toEqual({ de: "Hallo" });
    expect(seen.examples.at(-1)).toEqual({ default: ["Start?"] });
    expect(box("agent-welcome-message-fr")).toBeNull();
  });
});

describe("WelcomeMessageField: example questions", () => {
  afterEach(cleanup);

  it("shows three inputs for the default and three per language", () => {
    render(
      <Harness seen={fresh()} initialExamples={{ default: ["One", "Two"], de: ["Eins"] }} />,
    );
    expect(input("agent-examples-1")!.value).toBe("One");
    expect(input("agent-examples-2")!.value).toBe("Two");
    expect(input("agent-examples-3")!.value).toBe("");
    expect(input("agent-examples-4")).toBeNull();
    expect(input("agent-examples-de-1")!.value).toBe("Eins");
    expect(input("agent-examples-de-3")!.value).toBe("");
  });

  it("names every input and groups them under the field label", () => {
    render(<Harness seen={fresh()} />);
    const group = screen.getAllByRole("group", { name: "Example questions" })[0];
    const inputs = within(group).getAllByRole("textbox");
    expect(inputs.map((el) => el.getAttribute("aria-label"))).toEqual([
      "Question 1",
      "Question 2",
      "Question 3",
    ]);
    expect(inputs.every((el) => el.getAttribute("maxlength") === "200")).toBe(true);
  });

  it("edits one slot and leaves the others and the other languages alone", () => {
    const seen = fresh();
    render(<Harness seen={seen} initialExamples={{ default: ["One"], de: ["Eins"] }} />);
    fireEvent.change(input("agent-examples-3")!, { target: { value: "Three " } });
    // The slot keeps its place and its trailing space while typing …
    expect(seen.examples.at(-1)).toEqual({ default: ["One", "", "Three "], de: ["Eins"] });
    expect(input("agent-examples-3")!.value).toBe("Three ");
    // … and the gap closes on save.
    expect(writeAgentExamples(seen.examples.at(-1))).toEqual({
      default: ["One", "Three"],
      de: ["Eins"],
    });
  });

  it("stores nothing for a language whose questions were all emptied", () => {
    const seen = fresh();
    render(<Harness seen={seen} initialExamples={{ default: ["One"], de: ["Eins"] }} />);
    fireEvent.change(input("agent-examples-de-1")!, { target: { value: "" } });
    expect(writeAgentExamples(seen.examples.at(-1))).toEqual({ default: ["One"] });
  });
});
