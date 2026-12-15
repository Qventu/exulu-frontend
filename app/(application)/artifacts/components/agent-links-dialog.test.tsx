// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";

import en from "@/messages/en.json";
import { AgentLinksDialog } from "./agent-links-dialog";

const api = vi.hoisted(() => ({ getSettings: vi.fn(), update: vi.fn() }));
vi.mock("@/lib/api/shared-artifacts", () => ({ sharedArtifactsApi: api }));
vi.mock("@apollo/client", async (original) => ({
  ...await original<typeof import("@apollo/client")>(),
  useQuery: () => ({ data: { agentsPagination: { items: [{ id: "agent-a", name: "Analyst" }] } } }),
}));

function show() {
  const onClose = vi.fn();
  const onSaved = vi.fn();
  render(
    <NextIntlClientProvider locale="en" messages={en}>
      <AgentLinksDialog name="sales" title="Sales" onClose={onClose} onSaved={onSaved} />
    </NextIntlClientProvider>,
  );
  return { onClose, onSaved };
}

describe("Editing an app's linked agents", () => {
  afterEach(() => {
    cleanup();
    vi.resetAllMocks();
  });

  it("preserves inaccessible links and saves only the agent assignments", async () => {
    const hidden = { key: "prior", agentId: "unknown" };
    api.getSettings.mockResolvedValue({ auth_mode: "regular", s3key: "x.htm", agent_slots: [hidden] });
    api.update.mockResolvedValue({ name: "sales" });
    const { onClose, onSaved } = show();
    const add = await screen.findByRole("button", { name: /Analyst Link/ });
    const save = screen.getByRole("button", { name: en.artifacts.saveAgentLinks }) as HTMLButtonElement;
    expect(save.disabled).toBe(true);
    fireEvent.click(add);
    expect(api.update).not.toHaveBeenCalled();
    fireEvent.click(save);
    await waitFor(() => expect(onSaved).toHaveBeenCalledOnce());
    expect(api.update).toHaveBeenCalledWith("sales", { agent_slots: [hidden, { key: "analyst", agentId: "agent-a" }] });
    expect(onClose).toHaveBeenCalledOnce();
  });

  it.each([
    { auth_mode: "regular", s3key: "now.pdf", agent_slots: [] },
    { auth_mode: "public", s3key: "x.html", agent_slots: [] },
    { auth_mode: "regular", s3key: "x.html", agent_slots: {} },
  ])("blocks saving if the share no longer supports linking", async (settings) => {
    api.getSettings.mockResolvedValue(settings);
    show();
    await screen.findByRole("alert");
    fireEvent.click(screen.getByText(en.artifacts.saveAgentLinks));
    expect(api.update).not.toHaveBeenCalled();
  });
});
