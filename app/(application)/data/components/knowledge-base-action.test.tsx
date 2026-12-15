// @vitest-environment jsdom
import { MockedProvider, type MockedResponse } from "@apollo/client/testing";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import messages from "@/messages/en.json";
import { UserContext } from "@/app/(application)/authenticated";
import {
  CREATE_KNOWLEDGE_BASE,
  KNOWLEDGE_BASE_DEFINITION,
  KNOWLEDGE_BASE_OPTIONS,
  UPDATE_KNOWLEDGE_BASE,
} from "../queries";
import { KnowledgeBaseAction } from "./knowledge-base-action";

const router = vi.hoisted(() => ({ push: vi.fn(), refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/app/(application)/authenticated", async () => ({
  UserContext: (await import("react")).createContext(null),
}));

const options = (models = ["embed"], filesEnabled = true): MockedResponse => ({
  request: { query: KNOWLEDGE_BASE_OPTIONS },
  result: {
    data: {
      knowledgeBaseOptions: {
        filesEnabled,
        models,
        queues: ["documents"],
        defaultQueue: "documents",
        chunkers: ["sentence", "recursive"],
      },
    },
  },
});

const definition = (editable: boolean | null): MockedResponse => ({
  request: { query: KNOWLEDGE_BASE_DEFINITION, variables: { id: "kb_1" } },
  result: {
    data: {
      knowledgeBaseOptions: { filesEnabled: true },
      contextById: {
        id: "kb_1",
        name: "Guide",
        description: "",
        embedder: { model: "embed", queue: null },
        fields: [
          { name: "content", type: "markdown" },
          { name: "category", type: "text" },
        ],
        management:
          editable === null
            ? null
            : { cover: 0, revision: 3, canEdit: editable, chunker: "sentence" },
      },
    },
  },
});

function mount(
  mocks: MockedResponse[],
  contextId?: string,
  permission = "write",
) {
  return render(
    <MockedProvider mocks={mocks}>
      <UserContext.Provider
        value={{ user: { role: { knowledge: permission, agents: "write" } } }}
      >
        <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
          <KnowledgeBaseAction contextId={contextId} />
        </NextIntlClientProvider>
      </UserContext.Provider>
    </MockedProvider>,
  );
}

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe("KnowledgeBaseAction", () => {
  it("uses the deployment defaults with just a name, then opens the workspace", async () => {
    mount([
      options(),
      {
        request: {
          query: CREATE_KNOWLEDGE_BASE,
          variables: {
            input: {
              cover: 0,
              name: "Guide",
              description: "",
              fields: [],
              model: "embed",
              queue: "documents",
              chunker: "sentence",
            },
          },
        },
        result: { data: { createKnowledgeBase: "kb_1" } },
      },
    ]);
    fireEvent.click(await screen.findByText("New knowledge base"));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "  Guide  " },
    });
    fireEvent.click(screen.getByText("Create knowledge base"));
    await waitFor(() => expect(router.push).toHaveBeenCalledWith("/data/kb_1"));
  });

  it("explains a missing model and blocks creation", async () => {
    mount([options([])]);
    fireEvent.click(await screen.findByText("New knowledge base"));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Guide" },
    });
    expect(screen.getByRole("alert").textContent).toContain("LiteLLM");
    expect(
      screen.getByText("Create knowledge base").hasAttribute("disabled"),
    ).toBe(true);
  });

  it("adds only new fields, preserving existing fields and the observed revision", async () => {
    mount(
      [
        definition(true),
        definition(true),
        {
          request: {
            query: UPDATE_KNOWLEDGE_BASE,
            variables: {
              input: {
                cover: 0,
                id: "kb_1",
                revision: 3,
                name: "Guide",
                description: "",
                addFields: [
                  { name: "product_line", type: "text", index: false },
                ],
              },
            },
          },
          result: { data: { updateKnowledgeBase: "kb_1" } },
        },
      ],
      "kb_1",
    );
    fireEvent.click(await screen.findByText("Settings"));
    fireEvent.click(screen.getByText("Customize fields"));
    fireEvent.click(screen.getByText("Add field"));
    fireEvent.click(screen.getByRole("button", { name: "Text" }));
    const field = screen.getByLabelText("Field 1 name");
    fireEvent.change(field, { target: { value: "category" } });
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Save changes"));
    expect(screen.getByRole("alert").textContent).toContain("already exists");
    fireEvent.change(screen.getByLabelText("Field 1 name"), {
      target: { value: "Product line" },
    });
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Save changes"));
    await waitFor(() => expect(router.refresh).toHaveBeenCalledOnce());
  });

  it("creates document and choice fields from the full field menu", async () => {
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        unobserve() {}
        disconnect() {}
      },
    );
    const original = HTMLElement.prototype.scrollIntoView;
    HTMLElement.prototype.scrollIntoView = vi.fn();
    try {
      mount([
        options(),
        {
          request: {
            query: CREATE_KNOWLEDGE_BASE,
            variables: {
              input: {
                cover: 0,
                name: "Manuals",
                description: "",
                fields: [
                  {
                    name: "document",
                    type: "file",
                    fileKind: "documents",
                    index: false,
                  },
                  {
                    name: "stage",
                    type: "enum",
                    enumValues: ["DRAFT", "IN_REVIEW"],
                    index: false,
                  },
                ],
                model: "embed",
                queue: "documents",
                chunker: "sentence",
              },
            },
          },
          result: { data: { createKnowledgeBase: "kb_2" } },
        },
      ]);
      fireEvent.click(await screen.findByText("New knowledge base"));
      fireEvent.change(screen.getByLabelText("Name"), {
        target: { value: "Manuals" },
      });
      fireEvent.click(screen.getByText("Customize fields"));
      for (const [index, name, label] of [
        [1, "document", "File"],
        [2, "stage", "Choice"],
      ]) {
        fireEvent.click(screen.getByText("Add field"));
        fireEvent.click(screen.getByRole("button", { name: "Text" }));
        fireEvent.change(screen.getByLabelText(`Field ${index} name`), {
          target: { value: name },
        });
        fireEvent.keyDown(screen.getByLabelText(`Field ${index} type`), {
          key: "Enter",
        });
        expect(await screen.findAllByRole("option")).toHaveLength(13);
        fireEvent.keyDown(screen.getByRole("option", { name: String(label) }), {
          key: "Enter",
        });
      }
      fireEvent.change(screen.getByLabelText("Choices"), {
        target: { value: "Draft, In review" },
      });
      fireEvent.click(screen.getByText("Done"));
      fireEvent.click(screen.getByText("Create knowledge base"));
      await waitFor(() =>
        expect(router.push).toHaveBeenCalledWith("/data/kb_2"),
      );
    } finally {
      vi.unstubAllGlobals();
      HTMLElement.prototype.scrollIntoView = original;
    }
  });

  it("persists the selected cover, template and advanced settings", async () => {
    mount([
      options(),
      {
        request: {
          query: CREATE_KNOWLEDGE_BASE,
          variables: {
            input: {
              name: "Policies",
              description: "",
              cover: 1,
              model: "embed",
              queue: "documents",
              chunker: "recursive",
              fields: [
                {
                  name: "document",
                  type: "file",
                  fileKind: "documents",
                  index: false,
                },
              ],
            },
          },
        },
        result: { data: { createKnowledgeBase: "kb_new" } },
      },
    ]);
    fireEvent.click(await screen.findByText("New knowledge base"));
    fireEvent.change(screen.getByLabelText("Name"), {
      target: { value: "Policies" },
    });
    fireEvent.click(screen.getByRole("button", { name: "Lighthouse" }));
    fireEvent.click(screen.getByText("Documents"));
    expect(screen.getByText("Document")).toBeTruthy();
    fireEvent.click(screen.getByText("Search settings"));
    fireEvent.click(
      screen.getByText(messages.knowledge.base.presets.recursive),
    );
    expect(screen.getByText(/Library hours/)).toBeTruthy();
    fireEvent.click(screen.getByText("Done"));
    fireEvent.click(screen.getByText("Create knowledge base"));
    await waitFor(() =>
      expect(router.push).toHaveBeenCalledWith("/data/kb_new"),
    );
  });

  it("does not offer creation to a reader", () => {
    mount([], undefined, "read");
    expect(screen.queryByRole("button")).toBeNull();
  });

  it.each([null, false])(
    "does not offer settings for code or someone else's definition (%s)",
    async (editable) => {
      const response = definition(editable);
      const received = vi.fn(() => response.result as any);
      mount([{ ...response, result: received }], "kb_1");
      await waitFor(() => expect(received).toHaveBeenCalledOnce());
      expect(screen.queryByRole("button")).toBeNull();
    },
  );
});
