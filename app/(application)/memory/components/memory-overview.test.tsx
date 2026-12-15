// @vitest-environment jsdom
import { ApolloLink, Observable } from "@apollo/client";
import { MockedProvider } from "@apollo/client/testing";
import {
  cleanup,
  fireEvent,
  render,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import { NextIntlClientProvider } from "next-intl";
import * as React from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import en from "@/messages/en.json";
import { UserContext } from "@/app/(application)/authenticated";
import { MemoryOverview } from "./memory-overview";

vi.mock("@/app/(application)/authenticated", async () => {
  const { createContext } = await import("react");
  return { UserContext: createContext(null) };
});
vi.mock("@/lib/demo/flag", () => ({ isDemoMode: () => false }));
afterEach(cleanup);

function mount({
  agents = "write",
  knowledge = "write",
  models = ["default", "other"],
  stale = false,
} = {}) {
  const writes = vi.fn();
  const create = vi.fn();
  const directory = [
    { id: "one", name: "Editor", memory: null as string | null, active: true },
    {
      id: "two",
      name: "Producer",
      memory: "sales" as string | null,
      active: true,
    },
  ];
  const pools = [
    { id: "sales", name: "Sales" },
    { id: "support", name: "Support" },
  ];
  const link = new ApolloLink(
    (op) =>
      new Observable((observer) => {
        const { operationName, variables } = op;
        const agent = directory.find((a) => a.id === variables.id);
        function result() {
          switch (operationName) {
            case "MemoryBases":
              return {
                memoryBases: pools.map((p) => ({
                  ...p,
                  description: null,
                  valid: true,
                  missing: [],
                  missingFromCode: false,
                  stats: null,
                  agents: directory
                    .filter((a) => a.memory === p.id)
                    .map(({ id, name }) => ({ id, name })),
                })),
              };
            case "MemoryAgentCount":
              return { memoryAgentCount: 2 };
            case "MemoryDirectory":
              return {
                agentsPagination: {
                  items: directory.map((a) => ({ ...a })),
                  pageInfo: { hasNextPage: false },
                },
              };
            case "MemoryPoolOptions":
              return {
                memoryPoolOptions: {
                  models,
                  queues: ["jobs"],
                  defaultQueue: "jobs",
                  types: ["FACT"],
                },
              };
            case "CreateMemoryPool":
              create(variables.input);
              pools.push({ id: "created", name: variables.input.name });
              return { createMemoryPool: "created" };
            case "AgentCurrentPool":
              return {
                agentById: {
                  id: agent!.id,
                  memory: stale ? "another" : agent!.memory,
                },
              };
            case "SetAgentMemoryPool":
              writes(variables);
              agent!.memory = variables.memory;
              return {
                agentsUpdateOneById: {
                  item: { id: agent!.id, memory: agent!.memory },
                },
              };
            default:
              throw new Error(operationName);
          }
        }
        observer.next({ data: result() });
        observer.complete();
      }),
  );
  const value = {
    user: { super_admin: false, role: { agents, knowledge } },
  } as React.ContextType<typeof UserContext>;
  render(
    <NextIntlClientProvider locale="en" timeZone="UTC" messages={en}>
      <UserContext.Provider value={value}>
        <MockedProvider link={link}>
          <MemoryOverview />
        </MockedProvider>
      </UserContext.Provider>
    </NextIntlClientProvider>,
  );
  return { writes, create };
}

const click = (name: string | RegExp) =>
  fireEvent.click(screen.getByRole("button", { name }));
async function newPool() {
  fireEvent.click(
    await screen.findByRole("button", { name: "New memory pool" }),
  );
  fireEvent.change(await screen.findByLabelText("Pool name"), {
    target: { value: "  Team  " },
  });
}

describe("Memory pools", () => {
  it("uses the registry defaults and offers to connect agents after creation", async () => {
    const { create, writes } = mount();
    await newPool();
    click("Create pool");
    await screen.findByText("Agents for Team");
    expect(create).toHaveBeenCalledWith({ name: "Team", description: "" });
    expect(writes).not.toHaveBeenCalled();
    click(/Editor/);
    click("Connect 1 agent");
    await waitFor(() =>
      expect(writes).toHaveBeenCalledWith({ id: "one", memory: "created" }),
    );
    await waitFor(() => expect(screen.queryByRole("dialog")).toBeNull());
    expect(
      within(await screen.findByRole("article", { name: "Team" })).getByText(
        "Editor",
      ),
    ).toBeTruthy();
  });
  it("validates type names and sends the chosen model, queue and new category", async () => {
    const { create } = mount();
    await newPool();
    fireEvent.click(screen.getByText("Memory types and indexing"));
    const type = screen.getByLabelText("Memory types");
    fireEvent.change(type, { target: { value: "fact" } });
    expect(
      (screen.getByRole("button", { name: "Create pool" }) as HTMLButtonElement)
        .disabled,
    ).toBe(true);
    fireEvent.change(type, { target: { value: "feature request" } });
    fireEvent.change(screen.getByLabelText(/Embedding model/), {
      target: { value: "other" },
    });
    fireEvent.change(screen.getByLabelText(/Processing queue/), {
      target: { value: "" },
    });
    click("Create pool");
    await screen.findByText("Agents for Team");
    expect(create).toHaveBeenCalledWith({
      name: "Team",
      description: "",
      model: "other",
      queue: null,
      types: ["FACT", "FEATURE_REQUEST"],
    });
    click("Skip for now");
  });
  it("explains an unavailable embedding model without submitting", async () => {
    const { create } = mount({ models: [] });
    fireEvent.click(
      await screen.findByRole("button", { name: "New memory pool" }),
    );
    expect((await screen.findByRole("alert")).textContent).toContain(
      "embedding model",
    );
    expect(create).not.toHaveBeenCalled();
  });
  it.each([
    ["read", "write", false],
    ["write", "read", true],
  ])(
    "respects agent %s and knowledge %s rights",
    async (agents, knowledge, edit) => {
      mount({ agents, knowledge });
      await screen.findByRole("article", { name: "Sales" });
      expect(
        screen.queryByRole("button", { name: "New memory pool" }),
      ).toBeNull();
      expect(!!screen.queryByRole("button", { name: "Connect agents" })).toBe(
        edit,
      );
    },
  );
  it("reviews a drag to a different pool before changing only that agent's memory", async () => {
    const { writes } = mount();
    const source = await screen.findByRole("button", { name: /Producer/ });
    const target = screen.getByRole("article", { name: "Support" });
    const dataTransfer = { setData: vi.fn() };
    fireEvent.dragStart(source, { dataTransfer });
    fireEvent.dragOver(target, { dataTransfer });
    fireEvent.drop(target, { dataTransfer });
    expect(
      await screen.findByText("Saved memories stay in their original pool."),
    ).toBeTruthy();
    expect(writes).not.toHaveBeenCalled();
    click("Confirm changes");
    await waitFor(() =>
      expect(writes).toHaveBeenCalledWith({ id: "two", memory: "support" }),
    );
  });
  it("allows explicit disconnection while keeping memories", async () => {
    const { writes } = mount();
    fireEvent.click(await screen.findByRole("button", { name: /Producer/ }));
    fireEvent.click(
      screen.getByRole("radio", { name: "Disconnect from pool" }),
    );
    click("Confirm changes");
    await waitFor(() =>
      expect(writes).toHaveBeenCalledWith({ id: "two", memory: null }),
    );
  });
  it("rejects a stale connection without overwriting it", async () => {
    const { writes } = mount({ stale: true });
    fireEvent.click(await screen.findByRole("button", { name: /Editor/ }));
    fireEvent.click(screen.getByRole("radio", { name: "Support" }));
    click("Connect 1 agent");
    expect((await screen.findByRole("alert")).textContent).toContain("Editor");
    expect(writes).not.toHaveBeenCalled();
  });
});
