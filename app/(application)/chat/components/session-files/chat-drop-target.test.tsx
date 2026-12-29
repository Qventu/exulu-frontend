// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  screen,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";

import enMessages from "@/messages/en.json";

const upload = vi.hoisted(() => ({
  uploadSessionFiles: vi.fn(async (_sessionId: string, files: File[]) => ({
    uploaded: files.length,
    failed: 0,
    rejected: false,
    names: files.map((f) => f.name),
  })),
}));
vi.mock("@/components/widgets/files-panel/upload", () => ({ uploadSessionFiles: upload.uploadSessionFiles }));
const toasts = vi.hoisted(() => ({ info: vi.fn() }));
vi.mock("sonner", () => ({ toast: toasts }));

import { ChatDropTarget } from "./chat-drop-target";

/**
 * Dragging a file over the conversation is trained behaviour ("if I drop it
 * in the chat, the agent sees it"). With the sandbox on, the overlay names the
 * destination, the files panel opens to show it, and the drop uploads there.
 */

const makeController = (overrides: Record<string, unknown> = {}) => ({
  agent: { id: "a1", name: "Agent", sandbox_enabled: true },
  writeAccess: true,
  filesPanelOpen: false,
  setFilesPanelOpen: vi.fn(async () => {}),
  ensureSession: vi.fn(async () => ({ id: "s1" })),
  seedInput: vi.fn(),
  ...overrides,
});

function renderTarget(controller: ReturnType<typeof makeController>) {
  return render(
    <NextIntlClientProvider locale="en" messages={enMessages}>
      <ChatDropTarget controller={controller as never}>
        <div data-testid="conversation">conversation</div>
      </ChatDropTarget>
    </NextIntlClientProvider>,
  );
}

const fileDrag = (files: File[] = []) => ({
  dataTransfer: { types: ["Files"], files, items: [] },
});

const filePaste = (files: File[], types: string[] = ["Files"]) => ({
  clipboardData: { types, files, items: [] },
});

describe("ChatDropTarget", () => {
  beforeEach(() => {
    upload.uploadSessionFiles.mockClear();
    toasts.info.mockClear();
  });
  afterEach(cleanup);

  it("shows the drop overlay for a file drag and opens the files panel", () => {
    const controller = makeController();
    renderTarget(controller);
    fireEvent.dragEnter(screen.getByTestId("conversation"), fileDrag());
    expect(screen.getByText(enMessages.chat.files.dropTitle)).toBeDefined();
    expect(controller.setFilesPanelOpen).toHaveBeenCalledWith(true);
  });

  it("says the sandbox is off instead of opening the panel", () => {
    const controller = makeController({
      agent: { id: "a1", name: "Agent", sandbox_enabled: false },
    });
    renderTarget(controller);
    fireEvent.dragEnter(screen.getByTestId("conversation"), fileDrag());
    expect(
      screen.getByText(enMessages.chat.attach.sessionFilesDisabled),
    ).toBeDefined();
    expect(controller.setFilesPanelOpen).not.toHaveBeenCalled();
  });

  it("ignores drags that carry no files", () => {
    const controller = makeController();
    renderTarget(controller);
    fireEvent.dragEnter(screen.getByTestId("conversation"), {
      dataTransfer: { types: ["text/plain"], files: [], items: [] },
    });
    expect(screen.queryByText(enMessages.chat.files.dropTitle)).toBeNull();
    expect(controller.setFilesPanelOpen).not.toHaveBeenCalled();
  });

  it("hides the overlay again when the drag leaves", () => {
    const controller = makeController();
    renderTarget(controller);
    const target = screen.getByTestId("conversation");
    fireEvent.dragEnter(target, fileDrag());
    fireEvent.dragLeave(target, fileDrag());
    expect(screen.queryByText(enMessages.chat.files.dropTitle)).toBeNull();
  });

  it("uploads dropped files into the session and clears the overlay", async () => {
    const controller = makeController();
    renderTarget(controller);
    const target = screen.getByTestId("conversation");
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.dragEnter(target, fileDrag([file]));
    await act(async () => {
      fireEvent.drop(target, fileDrag([file]));
    });
    expect(controller.ensureSession).toHaveBeenCalled();
    expect(upload.uploadSessionFiles).toHaveBeenCalledTimes(1);
    const [sessionId, files] = upload.uploadSessionFiles.mock
      .calls[0] as unknown as [string, File[]];
    expect(sessionId).toBe("s1");
    expect(files.map((f) => f.name)).toEqual(["notes.txt"]);
    expect(screen.queryByText(enMessages.chat.files.dropTitle)).toBeNull();
  });

  /**
   * A file handed to the chat is one the user is about to talk about, so it
   * is referenced in the composer for them — by its STORED name, and only
   * the files that actually arrived.
   */
  it("references the dropped files in the composer", async () => {
    const controller = makeController();
    renderTarget(controller);
    const target = screen.getByTestId("conversation");
    const files = [
      new File(["a"], "notes.txt", { type: "text/plain" }),
      new File(["b"], "Q3 report.pdf", { type: "application/pdf" }),
    ];
    await act(async () => {
      fireEvent.drop(target, fileDrag(files));
    });
    expect(controller.seedInput).toHaveBeenCalledTimes(1);
    expect(controller.seedInput).toHaveBeenCalledWith("@notes.txt @Q3 report.pdf", "inline");
  });

  it("references only the files that were stored, under their stored names", async () => {
    upload.uploadSessionFiles.mockResolvedValueOnce({
      uploaded: 1,
      failed: 1,
      rejected: false,
      names: ["notes_1.txt"],
    });
    const controller = makeController();
    renderTarget(controller);
    await act(async () => {
      fireEvent.drop(
        screen.getByTestId("conversation"),
        fileDrag([new File(["a"], "notes 1.txt"), new File(["b"], "broken.bin")]),
      );
    });
    expect(controller.seedInput).toHaveBeenCalledWith("@notes_1.txt", "inline");
  });

  it("adds no reference when nothing was stored", async () => {
    upload.uploadSessionFiles.mockResolvedValueOnce({ uploaded: 0, failed: 0, rejected: true, names: [] });
    const controller = makeController();
    renderTarget(controller);
    await act(async () => {
      fireEvent.drop(screen.getByTestId("conversation"), fileDrag([new File(["a"], "big.bin")]));
    });
    expect(controller.seedInput).not.toHaveBeenCalled();
  });

  it("does not upload when the user has no write access", async () => {
    const controller = makeController({ writeAccess: false });
    renderTarget(controller);
    const target = screen.getByTestId("conversation");
    const file = new File(["hello"], "notes.txt", { type: "text/plain" });
    fireEvent.dragEnter(target, fileDrag([file]));
    await act(async () => {
      fireEvent.drop(target, fileDrag([file]));
    });
    expect(upload.uploadSessionFiles).not.toHaveBeenCalled();
  });

  /**
   * Cmd/Ctrl+V is the other trained way to hand a chat a file (a screenshot
   * above all). A paste bubbles up from the composer and takes the drop path.
   */
  describe("paste", () => {
    const uploadedNames = () =>
      (upload.uploadSessionFiles.mock.calls[0] as unknown as [string, File[]])[1].map((f) => f.name);

    it("uploads a pasted file into the session and opens the files panel", async () => {
      const controller = makeController();
      renderTarget(controller);
      const file = new File(["hello"], "notes.txt", { type: "text/plain" });
      let notPrevented = true;
      await act(async () => {
        notPrevented = fireEvent.paste(screen.getByTestId("conversation"), filePaste([file], ["Files", "text/plain"]));
      });
      // Swallowed, so the file's name is not typed into the composer.
      expect(notPrevented).toBe(false);
      expect(controller.ensureSession).toHaveBeenCalled();
      expect(controller.setFilesPanelOpen).toHaveBeenCalledWith(true);
      expect(uploadedNames()).toEqual(["notes.txt"]);
      expect(controller.seedInput).toHaveBeenCalledWith("@notes.txt", "inline");
    });

    it("gives pasted screenshots distinct names so one never overwrites another", async () => {
      const controller = makeController();
      renderTarget(controller);
      const shots = [
        new File(["a"], "image.png", { type: "image/png" }),
        new File(["b"], "image.png", { type: "image/png" }),
      ];
      await act(async () => {
        fireEvent.paste(screen.getByTestId("conversation"), filePaste(shots));
      });
      const names = uploadedNames();
      expect(names).toHaveLength(2);
      expect(new Set(names).size).toBe(2);
      for (const name of names) expect(name).toMatch(/^pasted-image-\d{8}-\d{6}(-\d+)?\.png$/);
    });

    it("leaves a plain text paste alone", async () => {
      const controller = makeController();
      renderTarget(controller);
      let notPrevented = false;
      await act(async () => {
        notPrevented = fireEvent.paste(screen.getByTestId("conversation"), filePaste([], ["text/plain"]));
      });
      expect(notPrevented).toBe(true);
      expect(upload.uploadSessionFiles).not.toHaveBeenCalled();
    });

    it("pastes the text when a spreadsheet or document copy also carries a picture of itself", async () => {
      const controller = makeController();
      renderTarget(controller);
      const picture = new File(["a"], "image.png", { type: "image/png" });
      let notPrevented = false;
      await act(async () => {
        notPrevented = fireEvent.paste(
          screen.getByTestId("conversation"),
          filePaste([picture], ["text/plain", "text/html", "Files"]),
        );
      });
      expect(notPrevented).toBe(true);
      expect(upload.uploadSessionFiles).not.toHaveBeenCalled();
    });

    it("says why when the sandbox is off, and uploads nothing", async () => {
      const controller = makeController({
        agent: { id: "a1", name: "Agent", sandbox_enabled: false },
      });
      renderTarget(controller);
      const file = new File(["a"], "image.png", { type: "image/png" });
      await act(async () => {
        fireEvent.paste(screen.getByTestId("conversation"), filePaste([file]));
      });
      expect(toasts.info).toHaveBeenCalledWith(enMessages.chat.attach.sessionFilesDisabled);
      expect(upload.uploadSessionFiles).not.toHaveBeenCalled();
    });
  });
});
