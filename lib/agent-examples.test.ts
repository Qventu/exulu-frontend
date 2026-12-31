import { describe, expect, it } from "vitest";

import {
  readAgentExamples,
  resolveAgentExamples,
  writeAgentExamples,
} from "./agent-examples";

describe("readAgentExamples", () => {
  it("reads the object and its JSON string alike", () => {
    const stored = { default: ["How do I start?"], de: ["Wie fange ich an?"] };
    expect(readAgentExamples(stored)).toEqual(stored);
    expect(readAgentExamples(JSON.stringify(stored))).toEqual(stored);
  });

  it("is empty for nothing and for broken data", () => {
    for (const broken of [null, undefined, "", "not json", 7, ["de"], "[1]", '"text"']) {
      expect(readAgentExamples(broken)).toEqual({});
    }
  });

  it("keeps `default` and locale-shaped keys, drops the rest", () => {
    expect(
      readAgentExamples({
        default: ["a"],
        fr: ["b"],
        "de-CH": ["c"],
        DE: ["d"],
        "not a locale": ["e"],
        toolong: ["f"],
      }),
    ).toEqual({ default: ["a"], fr: ["b"], "de-CH": ["c"] });
  });

  it("brings each list to the contract", () => {
    expect(
      readAgentExamples({
        default: ["  one  ", "", "   ", 7, null, "two", "three", "four"],
        de: "not a list",
        fr: [],
        it: ["x".repeat(250)],
      }),
    ).toEqual({ default: ["one", "two", "three"], it: ["x".repeat(200)] });
  });
});

describe("writeAgentExamples", () => {
  it("trims, drops empty questions and keeps at most three per language", () => {
    expect(
      writeAgentExamples({
        default: [" one ", "", "two"],
        de: ["a", "b", "c", "d"],
      }),
    ).toEqual({ default: ["one", "two"], de: ["a", "b", "c"] });
  });

  it("drops a language whose questions were all emptied", () => {
    expect(writeAgentExamples({ default: ["one"], de: ["", "  ", ""] })).toEqual({
      default: ["one"],
    });
  });

  it("stores null rather than an empty object when nothing is written", () => {
    expect(writeAgentExamples({ default: ["", "", ""], de: [] })).toBeNull();
    expect(writeAgentExamples({})).toBeNull();
    expect(writeAgentExamples(null)).toBeNull();
    expect(writeAgentExamples(undefined)).toBeNull();
  });

  it("round-trips every language", () => {
    const stored = { default: ["a"], de: ["b"], fr: ["c", "d"], "de-CH": ["e"] };
    expect(writeAgentExamples(readAgentExamples(stored))).toEqual(stored);
    expect(writeAgentExamples(readAgentExamples(JSON.stringify(stored)))).toEqual(stored);
  });
});

describe("resolveAgentExamples", () => {
  const examples = {
    default: ["Default question"],
    de: ["Deutsche Frage"],
    "de-CH": ["Schweizer Frage"],
  };

  it("prefers the exact locale", () => {
    expect(resolveAgentExamples(examples, "de-CH")).toEqual(["Schweizer Frage"]);
    expect(resolveAgentExamples(examples, "de-ch")).toEqual(["Schweizer Frage"]);
    expect(resolveAgentExamples(examples, "de")).toEqual(["Deutsche Frage"]);
  });

  it("falls back to the language of a regional locale", () => {
    expect(resolveAgentExamples(examples, "de-AT")).toEqual(["Deutsche Frage"]);
    expect(resolveAgentExamples(examples, "de_AT")).toEqual(["Deutsche Frage"]);
  });

  it("falls back to the default for a language without a list", () => {
    for (const locale of ["fr", "fr-CH", "", null, undefined]) {
      expect(resolveAgentExamples(examples, locale)).toEqual(["Default question"]);
    }
  });

  it("shows nothing when there is neither a list nor a default", () => {
    expect(resolveAgentExamples({ de: ["Deutsche Frage"] }, "fr")).toEqual([]);
    expect(resolveAgentExamples(null, "de")).toEqual([]);
    expect(resolveAgentExamples("not json", "de")).toEqual([]);
  });

  it("reads a JSON string", () => {
    expect(resolveAgentExamples(JSON.stringify(examples), "de")).toEqual(["Deutsche Frage"]);
  });
});
