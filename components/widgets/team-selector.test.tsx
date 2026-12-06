// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeAll, describe, expect, it, vi } from "vitest";

vi.mock("@apollo/client", async (importOriginal) => ({
  ...(await importOriginal<typeof import("@apollo/client")>()),
  useQuery: () => ({
    loading: false,
    data: {
      teamsPagination: {
        items: [
          { id: "t1", name: "Porsche PCH" },
          { id: "ext", name: "External" },
          { id: "t2", name: "Staff" },
        ],
      },
    },
  }),
}));

import { TeamSelector } from "./team-selector";

beforeAll(() => {
  globalThis.ResizeObserver ??= class {
    observe() {}
    unobserve() {}
    disconnect() {}
  } as unknown as typeof ResizeObserver;
  Element.prototype.scrollIntoView ??= () => {};
});
afterEach(cleanup);

const offered = (props: { excludeNames?: string[] }) => {
  render(<TeamSelector onChange={() => {}} {...props} />);
  fireEvent.click(screen.getByRole("combobox"));
  return ["Porsche PCH", "External", "Staff"].filter(
    (n) => screen.queryByText(n) !== null,
  );
};

describe("TeamSelector excludeNames", () => {
  it("offers every team without the prop", () => {
    expect(offered({})).toEqual(["Porsche PCH", "External", "Staff"]);
  });

  it("hides a team by name, case-insensitively, and keeps the others", () => {
    expect(offered({ excludeNames: ["external"] })).toEqual(["Porsche PCH", "Staff"]);
  });
});
