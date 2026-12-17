import { createTranslator } from "next-intl";
import { describe, expect, test } from "vitest";

import en from "@/messages/en.json";

import {
  describeOp,
  isScheduleRead,
  isSidekickOpPart,
  readOpOutput,
  readOpProgress,
  sidekickOpKind,
  type OpKind,
} from "./sidekick-op-card-data";

const t = createTranslator({ locale: "en", messages: en, namespace: "sidekick" }) as unknown as (
  key: string,
  values?: Record<string, string | number>,
) => string;

const lineText = (kind: OpKind, input: unknown, names = {}) =>
  describeOp(kind, input, t, names)
    .lines.map((l) => `${l.label} | ${l.value}`)
    .join("\n");

describe("isSidekickOpPart", () => {
  test.each([
    "tool-sidekick_eval_set_save",
    "tool-sidekick_eval_run",
    "tool-sidekick_routine_save",
    "tool-sidekick_routine_schedule",
    "tool-sidekick_routine_run",
    "tool-sidekick_routine_email_trigger",
    "tool-sidekick_settings_set",
  ])("%s is an op part", (type) => {
    expect(isSidekickOpPart({ type })).toBe(true);
  });

  test.each(["tool-sidekick_agent_create", "tool-sidekick_agent_update", "tool-sidekick_read", "tool-sidekick_settings_read", "tool-routine_run", "text"])(
    "%s is not",
    (type) => {
      expect(isSidekickOpPart({ type })).toBe(false);
    },
  );

  test("the kind of each part type", () => {
    expect(sidekickOpKind({ type: "tool-sidekick_routine_email_trigger" })).toBe("routineEmailTrigger");
    expect(sidekickOpKind({ type: "tool-sidekick_agent_update" })).toBeNull();
  });
});

describe("isScheduleRead", () => {
  test("neither cron nor remove is a read", () => {
    expect(isScheduleRead("routineSchedule", { routineId: "r1" })).toBe(true);
    expect(isScheduleRead("routineSchedule", { routineId: "r1", remove: false })).toBe(true);
  });
  test("a cron or a remove is not", () => {
    expect(isScheduleRead("routineSchedule", { routineId: "r1", cron: "0 9 * * 1-5" })).toBe(false);
    expect(isScheduleRead("routineSchedule", { routineId: "r1", remove: true })).toBe(false);
    expect(isScheduleRead("routineRun", { routineId: "r1" })).toBe(false);
  });
});

describe("describeOp", () => {
  test("a test set lists every case's question and expected answer", () => {
    const op = describeOp(
      "evalSetSave",
      {
        name: "Refunds",
        cases: [
          { name: "Late refund", question: "Can I get a refund after 40 days?", expected: "No, 30 days at most." },
          { name: "Broken item", question: "My kettle broke, what now?", expected: "Offer a replacement." },
        ],
      },
      t,
    );
    expect(op.title).toBe("Create the test set “Refunds”?");
    const text = op.lines.map((l) => l.value).join("\n");
    expect(text).toContain("Can I get a refund after 40 days?");
    expect(text).toContain("No, 30 days at most.");
    expect(text).toContain("My kettle broke, what now?");
    expect(text).toContain("Offer a replacement.");
    expect(op.lines.map((l) => l.label)).toEqual(expect.arrayContaining(["Case 1: Late refund", "Case 2: Broken item"]));
    expect(op.warnings).toEqual([]);
  });

  test("an update of a test set names the set it changes", () => {
    const op = describeOp("evalSetSave", { evalSetId: "s1", name: "Refunds", cases: [] }, t, { evalSet: "Old name" });
    expect(op.title).toBe("Update the test set “Refunds”?");
    expect(lineText("evalSetSave", { evalSetId: "s1", name: "Refunds", cases: [] }, { evalSet: "Old name" })).toContain(
      "Test set | Old name",
    );
  });

  test("an existing case without a question keeps it, and says so", () => {
    const op = describeOp(
      "evalSetSave",
      { evalSetId: "s1", name: "Refunds", cases: [{ id: "c1", name: "Late refund", expected: "No, 30 days at most." }] },
      t,
    );
    expect(op.lines.map((l) => l.id)).toEqual(["evalSetId", "name", "cases.0"]);
    expect(op.lines[2].value).toBe("Question: kept as it is\nExpected answer: No, 30 days at most.\nUpdates an existing case.");
  });

  test("a new case without a question is invalid input: shown raw", () => {
    const op = describeOp("evalSetSave", { evalSetId: "s1", name: "Refunds", cases: [{ name: "Late refund", expected: "No." }] }, t);
    const line = op.lines.find((l) => l.id === "cases.0")!;
    expect(line.label).toBe("cases.0");
    expect(line.value).toBe('{"name":"Late refund","expected":"No."}');
  });

  test("a case id on a new set is not labelled an update, and the id is shown", () => {
    const op = describeOp("evalSetSave", { name: "Refunds", cases: [{ id: "c1", name: "Late refund", question: "Refund?", expected: "No." }] }, t);
    const text = op.lines.map((l) => `${l.label} | ${l.value}`).join("\n");
    expect(text).not.toContain("Updates an existing case.");
    expect(text).toContain("cases.0.id | c1");
  });

  test("a re-run keeps the run's pass mark and judge: no default is claimed", () => {
    const text = lineText("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1" });
    expect(text).toContain("Pass mark | as saved in the run");
    expect(text).not.toContain("(default)");
  });

  test("a re-run with a pass mark, judge or name shows them as given", () => {
    const text = lineText("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1", passThreshold: 90, judgePrompt: "Be strict.", name: "Again" });
    expect(text).toContain("Pass mark | 90 of 100");
    expect(text).toContain("Judge instructions | Be strict.");
    expect(text).toContain("Name | Again");
  });

  test("more than 20 cases without a selection warns that the call will be refused", () => {
    const warning = "The Sidekick can run at most 20 cases at a time. This set has 25, so this call will be refused.";
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1" }, t, { caseCount: 25 }).warnings).toContain(warning);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: [] }, t, { caseCount: 25 }).warnings).toContain(warning);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: ["c1"] }, t, { caseCount: 25 }).warnings).not.toContain(warning);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1" }, t, { caseCount: 20 }).warnings).not.toContain(warning);
  });

  test("a re-run that gives a pass mark, judge or name warns that the call will be refused", () => {
    const refused =
      "This call will be refused: running a saved run again keeps its own pass mark, judge instructions and name, so none of them can be given.";
    for (const extra of [{ passThreshold: 90 }, { judgePrompt: "Be strict." }, { name: "Again" }]) {
      expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1", ...extra }, t).warnings).toContain(refused);
    }
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1" }, t).warnings).not.toContain(refused);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", passThreshold: 90 }, t).warnings).not.toContain(refused);
  });

  test("a selection of more than 20 cases warns that the call will be refused", () => {
    const ids = (n: number) => Array.from({ length: n }, (_, k) => `c${k}`);
    const warning = "The Sidekick can run at most 20 cases at a time. This call selects 21, so it will be refused.";
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: ids(21) }, t).warnings).toContain(warning);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1", caseIds: ids(21) }, t).warnings).toContain(warning);
    expect(describeOp("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: ids(20) }, t).warnings.join(" ")).not.toMatch(/at most 20/);
  });

  test("a test run states the three warnings", () => {
    const op = describeOp("evalRun", { evalSetId: "s1", agentId: "a1" }, t);
    expect(op.warnings).toEqual([
      "The agent's own model grades its answers: the same model that answers also judges, so scores can be generous, and grading spends that model's budget. The judge compares the agent's answer with the expected answer only; it does not see the question.",
      "Each case costs at least two model calls: the agent's answer and the judge's score.",
      "During the run the agent may use all its tools without asking anyone, including tools that send or change things: real e-mails, real records.",
    ]);
  });

  test("a test run shows the raw ids until names resolve, then the names", () => {
    const input = { evalSetId: "s1", agentId: "a1", caseIds: ["c1", "c2"], passThreshold: 80 };
    expect(describeOp("evalRun", input, t).title).toBe("Run the tests in “s1” on “a1”?");
    const text = lineText("evalRun", input, { agent: "Support", evalSet: "Refunds" });
    expect(text).toContain("Agent | Support");
    expect(text).toContain("Test set | Refunds");
    expect(text).toContain("Cases | 2 selected cases: c1, c2");
    expect(text).toContain("Pass mark | 80 of 100");
  });

  test("a test run without cases or pass mark runs all cases at the default mark", () => {
    const text = lineText("evalRun", { evalSetId: "s1", agentId: "a1" });
    expect(text).toContain("Cases | All cases in the set");
    expect(text).toContain("Pass mark | 70 of 100 (default)");
  });

  test("a test run counts the set's cases and names the selected ones it can", () => {
    expect(lineText("evalRun", { evalSetId: "s1", agentId: "a1" }, { caseCount: 4 })).toContain("Cases | All 4 cases in the set");
    expect(lineText("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: [] }, { caseCount: 4 })).toContain(
      "Cases | All 4 cases in the set",
    );
    expect(
      lineText("evalRun", { evalSetId: "s1", agentId: "a1", caseIds: ["c1", "c9"] }, { caseCount: 4, caseNames: new Map([["c1", "Late refund"]]) }),
    ).toContain("Cases | 2 selected cases: Late refund, c9");
  });

  test("a routine with automatic approval says so and warns", () => {
    const op = describeOp(
      "routineSave",
      { name: "Weekly digest", agentId: "a1", steps: ["Summarise {topic}", "Mail it"], queue: "default", autoApproveTools: true },
      t,
    );
    expect(op.title).toBe("Create the routine “Weekly digest”?");
    const text = op.lines.map((l) => `${l.label} | ${l.value}`).join("\n");
    expect(text).toContain("Step 1 | Summarise {topic}");
    expect(text).toContain("Step 2 | Mail it");
    expect(text).toContain("Queue | default");
    expect(text).toContain("Tools approved automatically | Yes");
    expect(op.warnings.join(" ")).toContain("without asking anyone");
  });

  test("a routine without automatic approval says what that means, and has no warning", () => {
    const op = describeOp("routineSave", { name: "Digest", agentId: "a1", steps: ["x"] }, t);
    expect(op.lines.find((l) => l.id === "autoApproveTools")?.value).toBe(
      "No: a run stops and waits at the first tool that asks for approval.",
    );
    expect(op.warnings).toEqual([]);
  });

  test("a schedule shows the cron, its words, the server time and who it runs as", () => {
    const text = lineText("routineSchedule", { routineId: "r1", cron: "0 9 * * 1-5" }, { routine: "Digest" });
    expect(describeOp("routineSchedule", { routineId: "r1", cron: "0 9 * * 1-5" }, t, { routine: "Digest" }).title).toBe(
      "Schedule “Digest”?",
    );
    expect(text).toContain("Schedule | 0 9 * * 1-5");
    expect(text).toContain("In words | Weekdays at 09:00");
    expect(text).toContain("Time zone | The server's time");
    expect(text).toContain("Runs as | You");
  });

  test("a cron without a preset has no words line", () => {
    expect(lineText("routineSchedule", { routineId: "r1", cron: "5 4 * * *" })).not.toContain("In words");
  });

  test("removing the schedule says so", () => {
    const op = describeOp("routineSchedule", { routineId: "r1", remove: true }, t);
    expect(op.title).toBe("Remove the schedule of “r1”?");
    expect(op.lines.map((l) => l.value)).toContain("Remove the schedule");
  });

  test("a run once says it runs now, as you, with its variables", () => {
    const text = lineText("routineRun", { routineId: "r1", variables: { topic: "Pricing" } });
    expect(text).toContain("When | Now, once");
    expect(text).toContain("Runs as | You");
    expect(text).toContain("topic | Pricing");
  });

  describe("an e-mail trigger says on or off and who may send afterwards", () => {
    const email = (input: Record<string, unknown>, names = {}) => describeOp("routineEmailTrigger", { routineId: "r1", ...input }, t, names);
    const senders = (op: ReturnType<typeof describeOp>) => op.lines.find((l) => l.id === "allowedSenders")?.value;
    const OPEN = "Anyone who knows the trigger's address can start this routine.";

    test("a given list", () => {
      const op = email({ enabled: true, allowedSenders: ["a@x.com", "*@y.com"] });
      expect(senders(op)).toBe("a@x.com, *@y.com");
      expect(op.warnings).toEqual([]);
    });

    test("off", () => {
      expect(email({ enabled: false }, { emailTrigger: { status: "found", senders: [] } }).lines[0]).toMatchObject({ label: "E-mail trigger", value: "Off" });
    });

    test("off on a routine without a trigger: nothing will change, and no sender line", () => {
      const op = email({ enabled: false }, { emailTrigger: { status: "none" } });
      expect(op.lines).toEqual([
        { id: "enabled", label: "E-mail trigger", value: "This routine has no e-mail trigger, so nothing will change." },
      ]);
      const withSenders = email({ enabled: false, allowedSenders: ["a@x.com"] }, { emailTrigger: { status: "none" } });
      expect(withSenders.lines).toEqual([
        {
          id: "enabled",
          label: "E-mail trigger",
          value: "This routine has no e-mail trigger, so nothing will change. The senders given are not saved.",
        },
      ]);
      expect(withSenders.warnings).toEqual([]);
    });

    test("off with senders given: the list shows only once the trigger is known to exist", () => {
      expect(senders(email({ enabled: false, allowedSenders: ["a@x.com"] }, { emailTrigger: { status: "loading" } }))).toBe(
        "Loading the current senders…",
      );
      expect(senders(email({ enabled: false, allowedSenders: ["a@x.com"] }, { emailTrigger: { status: "failed" } }))).toBe(
        "The current senders couldn't be loaded.",
      );
      expect(senders(email({ enabled: false, allowedSenders: ["a@x.com"] }, { emailTrigger: { status: "found", senders: [] } }))).toBe(
        "a@x.com",
      );
    });

    test("senders left out, with an existing list: that list", () => {
      const op = email({ enabled: true }, { emailTrigger: { status: "found", senders: ["boss@x.com"] } });
      expect(senders(op)).toBe("boss@x.com");
      expect(op.warnings).toEqual([]);
    });

    test("senders left out, no trigger yet: anyone, with the warning", () => {
      const op = email({ enabled: true }, { emailTrigger: { status: "none" } });
      expect(senders(op)).toBe("Anyone (this trigger is new)");
      expect(op.warnings).toEqual([OPEN]);
    });

    test("an explicit empty list: anyone, with the warning", () => {
      const op = email({ enabled: true, allowedSenders: [] });
      expect(senders(op)).toBe("Anyone");
      expect(op.warnings).toEqual([OPEN]);
    });

    test("open to anyone but switched off: no warning", () => {
      expect(email({ enabled: false, allowedSenders: [] }).warnings).toEqual([]);
      expect(email({ enabled: false }, { emailTrigger: { status: "none" } }).warnings).toEqual([]);
    });

    test("while the trigger loads, and when it cannot be read", () => {
      expect(senders(email({ enabled: true }))).toBe("Loading the current senders…");
      expect(senders(email({ enabled: true }, { emailTrigger: { status: "loading" } }))).toBe("Loading the current senders…");
      const failed = email({ enabled: true }, { emailTrigger: { status: "failed" } });
      expect(senders(failed)).toBe("The current senders couldn't be loaded.");
      expect(failed.warnings).toEqual([]);
    });

    test("an empty sender entry is shown raw", () => {
      const op = email({ enabled: true, allowedSenders: ["a@x.com", ""] });
      expect(op.lines.find((l) => l.label === "Who may send")).toBeUndefined();
      expect(op.lines).toContainEqual({ id: "allowedSenders", label: "allowedSenders", value: '["a@x.com",""]' });
    });
  });

  describe("routine settings: steps, queue and automatic approval", () => {
    const value = (op: ReturnType<typeof describeOp>, id: string) => op.lines.find((l) => l.id === id)?.value;
    const ON = { routineSettings: { status: "found", autoApprove: true, queue: "default" } } as const;
    const OFF = { routineSettings: { status: "found", autoApprove: false, queue: null } } as const;
    const WARN = "This routine's agent may use every tool without asking anyone, on every run, including scheduled and e-mail-triggered runs, also when nobody is watching.";

    test("an update without steps keeps them; a create without steps will be refused", () => {
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, OFF), "steps")).toBe("Kept as they are");
      expect(value(describeOp("routineSave", { name: "D", agentId: "a1" }, t), "steps")).toBe(
        "None given. This call will be refused: a new routine needs at least one step.",
      );
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1", steps: ["x"] }, t, OFF), "steps")).toBeUndefined();
    });

    test("an update that omits the flag shows the kept value, with the warning when it is on", () => {
      const on = describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, ON);
      expect(value(on, "autoApproveTools")).toBe("Kept: on");
      expect(on.warnings).toEqual([WARN]);
      const off = describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, OFF);
      expect(value(off, "autoApproveTools")).toBe("Kept: off");
      expect(off.warnings).toEqual([]);
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, { routineSettings: { status: "loading" } }), "autoApproveTools")).toBe(
        "Loading the routine's setting…",
      );
    });

    test("an update that omits the queue shows the kept queue, or the automatic choice when it has none", () => {
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, ON), "queue")).toBe("Kept: default");
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, OFF), "queue")).toMatch(/^Not given: the instance's only queue is used/);
      expect(value(describeOp("routineSave", { routineId: "r1", name: "D", agentId: "a1" }, t, { routineSettings: { status: "failed" } }), "queue")).toBe(
        "The routine's setting couldn't be loaded.",
      );
    });

    test.each([
      ["routineRun", { routineId: "r1" }],
      ["routineSchedule", { routineId: "r1", cron: "0 9 * * 1-5" }],
      ["routineEmailTrigger", { routineId: "r1", enabled: true, allowedSenders: ["a@x.com"] }],
    ] as const)("%s says whether the routine approves tools automatically", (kind, input) => {
      const on = describeOp(kind, input, t, ON);
      expect(value(on, "routine.autoApprove")).toBe("Yes: during a run the agent uses its tools without asking anyone.");
      expect(on.warnings).toContain(WARN);
      const off = describeOp(kind, input, t, OFF);
      expect(value(off, "routine.autoApprove")).toBe("No: a run stops and waits at the first tool that asks for approval.");
      expect(off.warnings).not.toContain(WARN);
      expect(value(describeOp(kind, input, t), "routine.autoApprove")).toBe("Loading the routine's setting…");
    });

    test("removing a schedule or switching the trigger off starts no run: no approval line", () => {
      expect(value(describeOp("routineSchedule", { routineId: "r1", remove: true }, t, ON), "routine.autoApprove")).toBeUndefined();
      expect(
        value(describeOp("routineEmailTrigger", { routineId: "r1", enabled: false }, t, { ...ON, emailTrigger: { status: "found", senders: [] } }), "routine.autoApprove"),
      ).toBeUndefined();
    });
  });

  test("a re-run runs the saved run's cases, never the set's count", () => {
    expect(lineText("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1" }, { caseCount: 4 })).toContain(
      "Cases | The cases of the saved run",
    );
    expect(
      lineText("evalRun", { evalSetId: "s1", agentId: "a1", evalRunId: "e1", caseIds: ["c1", "c9"] }, { caseCount: 4, caseNames: new Map([["c1", "Late refund"]]) }),
    ).toContain("Cases | 2 named cases of the saved run: Late refund, c9");
  });

  test("a case with a missing or empty expected answer is invalid: shown raw", () => {
    const missing = describeOp("evalSetSave", { name: "S", cases: [{ name: "a", question: "q" }] }, t);
    expect(missing.lines).toContainEqual({ id: "cases.0", label: "cases.0", value: '{"name":"a","question":"q"}' });
    const empty = describeOp("evalSetSave", { evalSetId: "s1", name: "S", cases: [{ id: "c1", name: "a", expected: "  " }] }, t);
    expect(empty.lines).toContainEqual({ id: "cases.0", label: "cases.0", value: '{"id":"c1","name":"a","expected":"  "}' });
    expect(empty.lines.map((l) => l.value).join("\n")).not.toContain("Expected answer:");
  });

  test("a known key with an unexpected type is shown raw", () => {
    const save = describeOp("routineSave", { name: 42, agentId: "a1", steps: ["x"], queue: ["q1"] }, t);
    expect(save.lines).toContainEqual({ id: "name", label: "name", value: "42" });
    expect(save.lines).toContainEqual({ id: "queue", label: "queue", value: '["q1"]' });
    expect(save.lines.filter((l) => l.id === "name")).toHaveLength(1);
    const schedule = describeOp("routineSchedule", { routineId: "r1", remove: "yes" }, t);
    expect(schedule.lines).toContainEqual({ id: "remove", label: "remove", value: "yes" });
  });

  test("a test case that is not an object is shown raw", () => {
    const op = describeOp("evalSetSave", { name: "S", cases: ["just a question"] }, t);
    expect(op.lines).toContainEqual({ id: "cases.0", label: "cases.0", value: "just a question" });
  });

  test("an unknown input key becomes a raw line", () => {
    const op = describeOp("routineRun", { routineId: "r1", priority: "high", extra: { a: 1 } }, t);
    expect(op.lines).toEqual(
      expect.arrayContaining([
        { id: "priority", label: "priority", value: "high" },
        { id: "extra", label: "extra", value: '{"a":1}' },
      ]),
    );
  });

  test("an unknown key inside a test case becomes a raw line", () => {
    const op = describeOp("evalSetSave", { name: "S", cases: [{ name: "a", question: "q", expected: "e", weight: 3 }] }, t);
    expect(op.lines).toContainEqual({ id: "cases.0.weight", label: "cases.0.weight", value: "3" });
  });
});

describe("readOpOutput", () => {
  const final = (output: unknown) => ({ type: "tool-sidekick_routine_save", state: "output-available", output });

  test("a routine change", () => {
    expect(
      readOpOutput(
        final({
          type: "sidekick_changed",
          action: "created",
          resource: { type: "routine", id: "r1", label: "Digest" },
          changed: ["name"],
          result: "Created.",
        }),
      ),
    ).toEqual({
      type: "sidekick_changed",
      action: "created",
      resource: { type: "routine", id: "r1", label: "Digest" },
      changed: ["name"],
      result: "Created.",
    });
  });

  test("an eval run resource keeps its set id; a stringified output is read", () => {
    const out = readOpOutput(
      final(
        JSON.stringify({
          type: "sidekick_eval_results",
          resource: { type: "eval_run", id: "e1", label: "Run", evalSetId: "s1" },
          passThreshold: 70,
          total: 1,
          passed: 1,
          failed: 0,
          errored: 0,
          open: 0,
          cases: [{ id: "c1", name: "a", state: "passed", score: 90, question: "q", expected: "e", answer: "x" }],
          result: "1 of 1 passed.",
        }),
      ),
    );
    expect(out?.type).toBe("sidekick_eval_results");
    expect(out && "resource" in out ? out.resource : null).toEqual({ type: "eval_run", id: "e1", label: "Run", evalSetId: "s1" });
  });

  test("a schedule", () => {
    expect(
      readOpOutput(
        final({
          type: "sidekick_schedule",
          action: "read",
          resource: { type: "routine", id: "r1", label: "Digest" },
          schedule: null,
          next: null,
          timezone: "Europe/Berlin",
          result: "No schedule.",
        }),
      ),
    ).toMatchObject({ type: "sidekick_schedule", action: "read", schedule: null, timezone: "Europe/Berlin" });
  });

  test("errors and no access", () => {
    expect(readOpOutput(final({ type: "sidekick_error", result: "Nope" }))).toEqual({ type: "sidekick_error", result: "Nope" });
    expect(readOpOutput(final({ type: "sidekick_no_access", result: "No" }))).toEqual({ type: "sidekick_no_access", result: "No" });
  });

  test("a preliminary output is not a final output", () => {
    expect(
      readOpOutput({ state: "output-available", preliminary: true, output: { type: "sidekick_error", result: "x" } }),
    ).toBeNull();
  });

  test("an unknown type, or no output yet, is null", () => {
    expect(readOpOutput(final({ type: "something_else" }))).toBeNull();
    expect(readOpOutput({ state: "input-available" })).toBeNull();
  });
});

describe("readOpProgress", () => {
  test("an eval progress", () => {
    expect(
      readOpProgress({
        state: "output-available",
        preliminary: true,
        output: {
          type: "sidekick_eval_progress",
          evalRunId: "e1",
          evalSetId: "s1",
          total: 2,
          done: 1,
          cases: [
            { id: "c1", name: "a", state: "passed", score: 80 },
            { id: "c2", name: "b", state: "running" },
          ],
        },
      }),
    ).toEqual({
      type: "sidekick_eval_progress",
      evalRunId: "e1",
      evalSetId: "s1",
      total: 2,
      done: 1,
      cases: [
        { id: "c1", name: "a", state: "passed", score: 80 },
        { id: "c2", name: "b", state: "running" },
      ],
    });
  });

  test("a routine progress", () => {
    expect(
      readOpProgress({ state: "output-available", preliminary: true, output: { type: "sidekick_routine_progress", routineId: "r1", state: "active" } }),
    ).toEqual({ type: "sidekick_routine_progress", routineId: "r1", state: "active" });
  });

  test("a final output is not progress", () => {
    expect(
      readOpProgress({ state: "output-available", output: { type: "sidekick_routine_progress", routineId: "r1", state: "active" } }),
    ).toBeNull();
  });
});

describe("describeOp: the Sidekick's settings", () => {
  const sentences = (input: unknown) =>
    describeOp("settingsSet", input, t)
      .lines.map((l) => `${l.label}: ${l.value}`)
      .join("\n");

  test("web search names the provider and the key, the model its id", () => {
    const d = describeOp(
      "settingsSet",
      { web_search: { provider: "tavily", variable: "sidekick_web_search_key" }, recommended_model: "gpt-x" },
      t,
    );
    expect(d.title).toBe("Change the Sidekick's settings");
    expect(d.lines.map((l) => l.value)).toEqual(["Tavily, key sidekick_web_search_key", "gpt-x"]);
    expect(lineText("settingsSet", { web_search: { provider: "brave", variable: "k_1" } })).toBe("Web search | Brave Search, key k_1");
  });

  test("the line texts read as sentences", () => {
    const text = sentences({ web_search: { provider: "tavily", variable: "sidekick_web_search_key" }, recommended_model: "gpt-x" });
    expect(text).toContain("Web search: Tavily, key sidekick_web_search_key");
    expect(text).toContain("Recommended model: gpt-x");
  });

  test("null goes back to the instance default", () => {
    const text = sentences({ web_search: null, recommended_model: null });
    expect(text).toContain("Web search: back to the instance default");
    expect(text).toContain("Recommended model: back to the instance default");
  });

  test("a field left out is not mentioned; an unknown provider or key shows raw", () => {
    expect(lineText("settingsSet", { recommended_model: "m" })).not.toContain("Web search");
    const raw = describeOp("settingsSet", { web_search: { provider: "bing", variable: "k" }, extra: 1 }, t).lines.map((l) => l.id);
    expect(raw).toContain("web_search");
    expect(raw).toContain("extra");
  });
});

describe("readOpOutput: the Sidekick's settings", () => {
  test("a saved setting is a sidekick_changed with the settings resource", () => {
    const output = {
      type: "sidekick_changed",
      action: "updated",
      resource: { type: "sidekick_settings", id: "sidekick", label: "Sidekick" },
      changed: ["web_search"],
      result: "Saved.",
    };
    expect(readOpOutput({ state: "output-available", output })).toMatchObject({
      type: "sidekick_changed",
      resource: { type: "sidekick_settings", id: "sidekick" },
      changed: ["web_search"],
    });
  });
});
