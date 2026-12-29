// @vitest-environment jsdom
/**
 * "@" in a project session lists the project's shared files in their own
 * group, labelled with the project name, and inserts `project/<name>` — the
 * form the agent's prompt and tools understand. Session files keep inserting
 * their bare name.
 */
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

const api = vi.hoisted(() => ({ sessionList: vi.fn(), projectList: vi.fn() }));
vi.mock("@/lib/api/session-files", () => ({
  sessionFilesApi: { list: api.sessionList },
}));
vi.mock("@/lib/api/project-files", async (orig) => ({
  ...(await orig<typeof import("@/lib/api/project-files")>()),
  projectFilesApi: { list: api.projectList },
}));
vi.mock("@apollo/client", async (orig) => ({
  ...(await orig<typeof import("@apollo/client")>()),
  useLazyQuery: () => [vi.fn().mockResolvedValue({}), { data: undefined }],
}));

import type { ChatSessionController } from "../../hooks";
import { notifySessionFilesChanged } from "@/components/widgets/files-panel/upload";
import { useComposerAutocomplete } from "./use-composer-autocomplete";

const f = (name: string, key: string) => ({
  key,
  name,
  size: 1,
  lastModified: "2026-11-16T10:00:00.000Z",
  contentType: "text/plain",
  presignedUrl: "u",
});
const SESSION_FILE = f("notes.md", "user_1/s1/notes.md");
const PROJECT_FILE = f("brief.pdf", "projects/p1/brief.pdf");

const controller = (projectFiles: ChatSessionController["projectFiles"]) =>
  ({
    agent: { id: "a1", name: "A", tools: [], skills: [], sandbox_enabled: true },
    maxInputLength: 10_000,
    session: { id: "s1" },
    disabledTools: [],
    projectFiles,
  }) as unknown as ChatSessionController;

function setup(projectFiles: ChatSessionController["projectFiles"]) {
  const textarea = document.createElement("textarea");
  textarea.value = "@";
  textarea.setSelectionRange(1, 1);
  const inputRef = { current: textarea };
  const setInput = vi.fn();
  const wrapper = ({ children }: { children: React.ReactNode }) => (
    <NextIntlClientProvider locale="en" messages={enMessages}>
      {children}
    </NextIntlClientProvider>
  );
  const hook = renderHook(
    () =>
      useComposerAutocomplete({
        controller: controller(projectFiles),
        input: "@",
        setInput,
        inputRef,
        onExecuteCommand: vi.fn(),
      }),
    { wrapper },
  );
  act(() => hook.result.current.onSelect({} as never));
  return { ...hook, setInput };
}

beforeEach(() => {
  api.sessionList.mockReset().mockResolvedValue({ files: [SESSION_FILE] });
  api.projectList
    .mockReset()
    .mockResolvedValue({ canWrite: true, files: [PROJECT_FILE] });
});
afterEach(cleanup);

describe("useComposerAutocomplete '@' with a project", () => {
  it("lists project files in their own group labelled with the project name", async () => {
    const { result } = setup({
      id: "p1",
      name: "Atlas",
      canWrite: true,
      files: [PROJECT_FILE],
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    const [session, project] = result.current.items;
    expect(session).toMatchObject({ name: "notes.md", kind: "file" });
    expect(session.group).toBeUndefined();
    expect(project).toMatchObject({
      name: "project/brief.pdf",
      displayName: "brief.pdf",
      kind: "file",
      group: "Project · Atlas",
    });
  });

  it("inserts project/<name> for a project file", async () => {
    const { result, setInput } = setup({
      id: "p1",
      name: "Atlas",
      canWrite: true,
      files: [PROJECT_FILE],
    });
    await waitFor(() => expect(result.current.items).toHaveLength(2));
    act(() => result.current.applySuggestion(result.current.items[1]));
    expect(setInput).toHaveBeenCalledWith("@project/brief.pdf ");
  });

  it("without a project lists only session files and never asks the project route", async () => {
    const { result } = setup(null);
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0].name).toBe("notes.md");
    expect(api.projectList).not.toHaveBeenCalled();
  });
});

/**
 * A file dropped or pasted into the chat is referenced in the draft without
 * the "@" menu ever opening; its token must still be highlighted.
 */
describe("useComposerAutocomplete highlight after an upload", () => {
  it("highlights the reference once the session's folder changes", async () => {
    const input = "see @notes.md ";
    const textarea = document.createElement("textarea");
    textarea.value = input;
    const { result } = renderHook(
      () =>
        useComposerAutocomplete({
          controller: controller(null),
          input,
          setInput: vi.fn(),
          inputRef: { current: textarea },
          onExecuteCommand: vi.fn(),
        }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <NextIntlClientProvider locale="en" messages={enMessages}>
            {children}
          </NextIntlClientProvider>
        ),
      },
    );
    expect(result.current.tokenRanges).toEqual([]);
    act(() => notifySessionFilesChanged("s1"));
    await waitFor(() =>
      expect(result.current.tokenRanges).toEqual([{ start: 4, end: 13, kind: "@" }]),
    );
  });
});

/**
 * An auto-inserted reference is a live "@" query that still matches its own
 * file. Left alone, the menu opens over it and Enter picks instead of sends.
 */
describe("useComposerAutocomplete settleCaret", () => {
  const mount = () => {
    const input = "@notes.md ";
    const textarea = document.createElement("textarea");
    textarea.value = input;
    textarea.setSelectionRange(input.length, input.length);
    const hook = renderHook(
      () =>
        useComposerAutocomplete({
          controller: controller(null),
          input,
          setInput: vi.fn(),
          inputRef: { current: textarea },
          onExecuteCommand: vi.fn(),
        }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <NextIntlClientProvider locale="en" messages={enMessages}>
            {children}
          </NextIntlClientProvider>
        ),
      },
    );
    return { ...hook, input };
  };

  it("opens the menu over a reference the caret merely lands behind", async () => {
    const { result } = mount();
    act(() => result.current.onSelect({} as never));
    await waitFor(() => expect(result.current.menuOpen).toBe(true));
  });

  it("keeps the menu shut once the caret is settled there", async () => {
    const { result, input } = mount();
    act(() => result.current.settleCaret(input, input.length));
    await waitFor(() => expect(api.sessionList).toHaveBeenCalled());
    act(() => result.current.onSelect({} as never));
    expect(result.current.menuOpen).toBe(false);
  });
});

/**
 * Signed-in guests of an agent that offers files get "@" too. Their
 * controller has no sandbox flag and no `session`; the composer hands the
 * hook the files session instead.
 */
describe("useComposerAutocomplete '@' in a guest chat", () => {
  const guestController = {
    agent: { id: "a1", name: "A", tools: [], skills: [] },
    maxInputLength: 8000,
    session: null,
    disabledTools: [],
    projectFiles: null,
  } as unknown as ChatSessionController;

  const mount = (guestFiles: { sessionId: string | null } | undefined, input = "@") => {
    const textarea = document.createElement("textarea");
    textarea.value = input;
    textarea.setSelectionRange(input.length, input.length);
    const hook = renderHook(
      () =>
        useComposerAutocomplete({
          controller: guestController,
          input,
          setInput: vi.fn(),
          inputRef: { current: textarea },
          onExecuteCommand: vi.fn(),
          guestMode: true,
          guestFiles,
        }),
      {
        wrapper: ({ children }: { children: React.ReactNode }) => (
          <NextIntlClientProvider locale="en" messages={enMessages}>
            {children}
          </NextIntlClientProvider>
        ),
      },
    );
    act(() => hook.result.current.onSelect({} as never));
    return hook;
  };

  it("lists the session's files", async () => {
    const { result } = mount({ sessionId: "s1" });
    await waitFor(() => expect(result.current.items).toHaveLength(1));
    expect(result.current.items[0]).toMatchObject({ name: "notes.md", kind: "file" });
    expect(api.sessionList).toHaveBeenCalledWith("s1");
    expect(result.current.menuOpen).toBe(true);
  });

  it("highlights a reference to one of them", async () => {
    const { result } = mount({ sessionId: "s1" }, "see @notes.md ");
    await waitFor(() =>
      expect(result.current.tokenRanges).toEqual([{ start: 4, end: 13, kind: "@" }]),
    );
  });

  it("shows the empty state, without a request, before the session exists", () => {
    const { result } = mount({ sessionId: null });
    expect(result.current.kind).toBe("@");
    expect(result.current.items).toEqual([]);
    expect(api.sessionList).not.toHaveBeenCalled();
  });

  it("stays off for guests of an agent without files", () => {
    const { result } = mount(undefined);
    expect(result.current.kind).toBeNull();
    expect(api.sessionList).not.toHaveBeenCalled();
  });
});
