import { describe, expect, it } from "vitest";
import { contentText } from "./content";
import { SAVINGS_CLAIM } from "./register";
import { getWorld } from "./fixtures";
// A scene step's own copy (including its figure) lives in lib/demo/scenes.ts,
// not on the step. contentOf reads from wherever the content actually is, so
// the checks below still see a scene's words and figure — see its docblock.
import { contentOf } from "./step-content";
import { stepMedium } from "./booking";
import {
  CHAPTERS,
  DEMO_BOOKING_URL,
  type DemoChapter,
  type DemoStep,
  nextPosition,
  prevPosition,
  resolveStep,
  startOfChapter,
  startPosition,
} from "./tour";

const FIXTURE: DemoChapter[] = [
  {
    id: "techdoc",
    title: "A",
    goal: "g",
    steps: [
      {
        id: "a1",
        route: "/demo/tour",
        anchor: null,
        title: "t",
        content: [{ kind: "paragraph", text: "b" }],
      },
      {
        id: "a2",
        route: "/demo/tour",
        anchor: null,
        title: "t",
        content: [{ kind: "paragraph", text: "b" }],
      },
    ],
  },
  {
    id: "ingestion",
    title: "B",
    goal: "g",
    steps: [
      {
        id: "b1",
        route: "/demo/tour",
        anchor: null,
        title: "t",
        content: [{ kind: "paragraph", text: "b" }],
      },
    ],
  },
];

describe("resolveStep", () => {
  it("returns the step at a valid position", () => {
    expect(resolveStep(FIXTURE, { chapter: "techdoc", step: 1 })?.id).toBe("a2");
  });

  it("returns null for an out-of-range step", () => {
    expect(resolveStep(FIXTURE, { chapter: "techdoc", step: 9 })).toBeNull();
  });

  it("returns null for an unknown chapter", () => {
    expect(resolveStep(FIXTURE, { chapter: "evals", step: 0 })).toBeNull();
  });
});

describe("nextPosition", () => {
  it("advances within a chapter", () => {
    expect(nextPosition(FIXTURE, { chapter: "techdoc", step: 0 })).toEqual({
      chapter: "techdoc",
      step: 1,
    });
  });

  it("rolls over into the next chapter", () => {
    expect(nextPosition(FIXTURE, { chapter: "techdoc", step: 1 })).toEqual({
      chapter: "ingestion",
      step: 0,
    });
  });

  it("returns null at the very end", () => {
    expect(nextPosition(FIXTURE, { chapter: "ingestion", step: 0 })).toBeNull();
  });
});

describe("prevPosition", () => {
  it("rolls back to the LAST step of the previous chapter", () => {
    expect(prevPosition(FIXTURE, { chapter: "ingestion", step: 0 })).toEqual({
      chapter: "techdoc",
      step: 1,
    });
  });

  it("returns null at the very start", () => {
    expect(prevPosition(FIXTURE, { chapter: "techdoc", step: 0 })).toBeNull();
  });
});

describe("CHAPTERS", () => {
  it("tells the story data-first, chat as the payoff", () => {
    // The tour opens on the customer's mess of data (`daten`), then structures
    // it (`struktur`), ingests a document (`aufnahme`) and permissions it
    // (`zugriff`) — all BEFORE the visitor meets the chat. By the time
    // `techdoc` opens, the citation it shows is a conclusion the visitor can
    // check against what they just watched arrive, not a claim they have to
    // take on faith.
    //
    // `memory` follows `techdoc` rather than sitting after `config`, which is
    // where an earlier spec put it: a correction needs an answer to correct,
    // and sending the visitor chat → knowledge → agent editor → BACK to chat
    // read as a mistake — you think you have finished with a surface and the
    // tour drops you on it again.
    //
    // The old `ingestion` chapter (`lib/demo/chapters/ingestion.ts`) is gone;
    // `aufnahme` took over its role in the tour. The `"ingestion"` id itself
    // survives as a test-fixture position — see
    // lib/demo/fixtures/chapter-ingestion.ts — but it names no chapter here.
    //
    // `config` still carries a backward reference to the refusal shown in
    // `memory` ("Kapitel 6"); if this order changes again, that line and the
    // forward references in `struktur` ("Kapitel 7") and `aufnahme`
    // ("Kapitel 5") all point at neighbours and would need rewriting.
    expect(CHAPTERS.map((c) => c.id)).toEqual([
      "daten",
      "struktur",
      "aufnahme",
      "zugriff",
      "techdoc",
      "memory",
      "config",
      "evals",
      "email",
      "meetings",
      "kosten",
      "contact",
    ]);
  });

  const hasFigure = (step: DemoStep) => contentOf(step).some((b) => b.kind === "figure");

  it("illustrates chapter openings and nothing else", () => {
    // At most one schematic per chapter — unconditional, regardless of what
    // kind of step carries it. An image on every step would compete with the
    // product screen the tour is pointing at, which is the thing the visitor
    // is meant to be looking at.
    //
    // WHERE that one figure may sit depends on what is on screen beside it:
    //
    // - PRODUCT ROUTE: the content area shows a real screen the step is
    //   pointing at, and the figure sits in the panel next to it. On
    //   anything but the chapter's opening step that competes with the very
    //   screen the visitor is being asked to look at — the same "images
    //   compete" argument above, applied to a single step — so it must be on
    //   chapter.steps[0].
    //
    // - SCENE (route under /demo/szene/): the figure IS the content area.
    //   There is no product screen behind it to compete with, so the
    //   opening-step constraint does not apply — a scene's figure may sit
    //   anywhere in the chapter. (daten.ts's scene figure happens to sit at
    //   step 0 too, but that is incidental, not required by this rule: it is
    //   the only scene this rule ever met before chapter 3 put one at
    //   index 2.)
    for (const chapter of CHAPTERS) {
      const illustrated = chapter.steps.filter(hasFigure);
      expect(
        illustrated.length,
        `${chapter.id} should illustrate at most one step`,
      ).toBeLessThanOrEqual(1);
      if (illustrated.length === 1) {
        const [step] = illustrated;
        const isScene = step.route.startsWith("/demo/szene/");
        if (!isScene) {
          expect(
            hasFigure(chapter.steps[0]),
            `${chapter.id}'s schematic is on a product-route step, where it sits beside a real screen: it belongs on the chapter's opening step`,
          ).toBe(true);
        }
      }
    }
  });

  // Figure-path existence is owned by lib/demo/chapters/index.test.ts
  // ("points every figure at a file that exists"). It reads through
  // contentOf, so it scans every step of every chapter INCLUDING the scene
  // steps whose blocks live in lib/demo/scenes.ts — for a while it read
  // step.content directly and silently skipped three of the eleven figures.

  it("gives every chapter at least one step", () => {
    for (const chapter of CHAPTERS) {
      expect(chapter.steps.length).toBeGreaterThan(0);
    }
  });

  it("starts a chapter at step 0", () => {
    expect(startOfChapter("evals")).toEqual({ chapter: "evals", step: 0 });
  });
});

describe("the reading load", () => {
  const words = (s: string) => s.split(/\s+/).filter(Boolean).length;
  // Word count is measured over the prose only. A figure's alt text is for
  // screen readers, not a sighted visitor's eyes, and folding it into this
  // budget would make the cap track the schematic's accessibility label
  // rather than the copy the visitor actually reads.
  // Reads from lib/demo/scenes.ts for a scene step, same reasoning as
  // contentOf above: the words moved there, the cap should still see them.
  const proseOf = (step: DemoStep) =>
    contentText(contentOf(step).filter((b) => b.kind !== "figure"));

  it("keeps every step under a paragraph", () => {
    // The tour was reported as overwhelming, and the measurement agreed: 29
    // steps and 1093 words, five and a half minutes of reading inside a
    // twelve-minute tour. The worst offender was the OPENING step at 76 words,
    // which is the worst possible place for the longest paragraph — patience
    // is highest there and investment is zero.
    //
    // Density also ran opposite to attention: the two shortest steps were the
    // ones reviewers singled out as best, and the heaviest clustered in the
    // late chapters where attention is thinnest.
    //
    // ONE cap of 90, for every step, because there is one presentation now.
    // The old two-tier cap (45 for a step on a product route, 90 for a scene)
    // measured a geometry that no longer exists: 45 was three lines at a
    // 480px Shepherd popover, and the 90 was "a scene replaces the screen
    // full-bleed, so it gets double". Both are gone — every step renders the
    // same way, into a 420px panel or a 768px scene column, with the panel's
    // body scrolling if a step runs long.
    //
    // 90 is still a real ceiling, for the reason the 45 was: copy grows back
    // if nothing stops it, and this suite is the only thing that reads the
    // whole tour at once. More so since sub-project 2: every word is on
    // screen without a click, so the cap IS the reading load. The TIGHT
    // constraint is `lead` — the one-sentence subtitle — which
    // lib/demo/chapters/index.test.ts caps at 20 words.
    const CAP = 90;
    // The closing step is marketing's offer page (2026-10-20): a headline, a
    // box with a price and four points, a button and its micro-copy — scanned
    // as a page, not read as a paragraph, and word for word theirs. It gets
    // its own ceiling; the chapter-rail steps keep the one above.
    const OFFER_CAP = 120;
    for (const chapter of CHAPTERS) {
      for (const step of chapter.steps) {
        const w = words(proseOf(step));
        if (contentOf(step).some((b) => b.kind === "offer")) {
          expect(w, `${step.id} is ${w} words — over the offer cap of ${OFFER_CAP}`).toBeLessThanOrEqual(OFFER_CAP);
          continue;
        }
        expect(
          w,
          `${step.id} is ${w} words — over the cap of ${CAP}; trim it, split the step, or move the detail behind its Kurzfassung`,
        ).toBeLessThanOrEqual(CAP);
      }
    }
  });

  it("opens on something short", () => {
    // A visitor reads this before the tour has shown them anything.
    expect(words(proseOf(CHAPTERS[0].steps[0]))).toBeLessThanOrEqual(32);
  });

  // Two consecutive worlds compared for equality, ignoring `position` —
  // getWorld() stamps `{ ...clone(world), position: pos }` onto every world it
  // returns, and `pos.step` always differs between two consecutive steps, so a
  // naive deep-compare would report every pair as "changed" even when nothing
  // else about the world moved. Excluding it is what makes this a check on the
  // WORLD rather than a check that a different step number was requested.
  const worldSignature = (chapterId: DemoChapter["id"], step: number) => {
    const { position: _position, ...rest } = getWorld({ chapter: chapterId, step });
    return JSON.stringify(rest);
  };

  it("never puts two consecutive steps on the same anchor", () => {
    // A shared anchor+route used to always mean "the screen does not change
    // between them", so the tour reads as marking time and the visitor pays a
    // click for nothing. Both pairs that did this — the evals grid and the
    // routine runs — were merged; a reviewer had independently flagged the
    // first as a stall.
    //
    // The anchor was a PROXY for "nothing changed", and that proxy was sound
    // as long as every world was static. This rule carried a second clause
    // for a while — the earlier step had to AUTO-ADVANCE, so no click was
    // paid — because struktur spotlights the same list across two steps on
    // purpose while the world underneath changes (3 contexts → 7, the
    // chapter's whole device).
    //
    // Every advanceAfterMs was removed on 2026-09-14 after a walkthrough
    // with OPEN's marketing lead: "so schnell ist halt keiner zum Lesen".
    // The timers moved the tour on before anyone finished reading, so the
    // tour now advances only on a click. That retires the clause rather
    // than breaking the pairs it protected: the harm this rule exists to
    // catch is a click that BUYS NOTHING, and a click that visibly takes
    // the list from 3 entries to 7 buys something. What still fails is a
    // shared anchor+route whose world does not move at all — which is
    // exactly what the evals-grid and routine-runs stalls were.
    //
    // Known limit: worldSignature diffs the WHOLE world, not the slice the
    // anchor actually renders. A pair that shares an anchor but changes only
    // some anchor-irrelevant part of the world — leaving the anchored UI
    // itself static — would still pass here, which is the same
    // same-screen-different-metadata shape the "routine runs" stall had.
    // Necessary but not sufficient: a reviewer must separately confirm the
    // anchored content is what changed, not merely that something did.
    // There's no automated check for that because there's no anchor→field
    // map, and building one for a case that has never occurred in the tour
    // would be speculative infrastructure.
    for (const chapter of CHAPTERS) {
      for (let i = 1; i < chapter.steps.length; i++) {
        const previous = chapter.steps[i - 1];
        const current = chapter.steps[i];
        if (!current.anchor) continue;
        const sameScreen = current.anchor === previous.anchor && current.route === previous.route;
        if (!sameScreen) continue;
        const worldGenuinelyChanged =
          worldSignature(chapter.id, i - 1) !== worldSignature(chapter.id, i);
        expect(
          worldGenuinelyChanged,
          `${current.id} repeats ${previous.id}'s screen and anchor without changing the world`,
        ).toBe(true);
      }
    }
  });
});

describe("the chapters that show something invented", () => {
  // Everything in the tour is real except a small, named set of artefacts,
  // and every one of them has to say so ON SCREEN rather than in a comment.
  // The evals disclosure shipped as a source comment only — and that comment
  // additionally claimed the narration "deliberately claims no measured
  // result" while the narration asserted a measured regression beside
  // invented numbers. A reviewer found it by reading the screens. Nothing in
  // this file could have, so these assert the visitor-facing half.
  //
  // This describe block used to be titled "the two chapters that show
  // something invented" — a count baked into a name that went stale the
  // moment `kosten` (invented spend figures) became a third. Titled without
  // a count now so the next addition does not silently make the title false
  // again.
  const bodies = (id: string) =>
    CHAPTERS.find((c) => c.id === id)!
      .steps.map((s) => `${s.title} ${contentText(s.content)}`)
      .join(" ");

  it("tells the visitor the eval scores are not measurements", () => {
    expect(bodies("evals")).toMatch(/beispielhaft/i);
  });

  it("never states a measured eval outcome", () => {
    // The two phrasings that made invented numbers read as findings.
    expect(bodies("evals")).not.toMatch(/misses the terminology question/i);
    expect(bodies("evals")).not.toMatch(/drags the suite average/i);
  });

  it("tells the visitor the work instruction was written by hand", () => {
    expect(bodies("meetings")).toMatch(/von Hand/i);
  });

  it("tells the visitor chapter 6's memory cloud is made of example entries", () => {
    expect(bodies("memory")).toMatch(/Beispieleinträge/);
  });

  it("tells the visitor the cost figures are examples, not measurements", () => {
    expect(bodies("kosten")).toMatch(/Beispielwerte/i);
  });

  it("states the platform in chapter 10 and keeps the hand-made document honest", () => {
    expect(bodies("meetings")).toMatch(/Teams, Google Meet und Zoom/);
    expect(bodies("meetings")).toMatch(/Sprecherzuordnung/);
    expect(bodies("meetings")).toMatch(/Follow-up-Mails/);
    expect(bodies("meetings")).toMatch(/von Hand/i);
  });

  it("frames chapter 11's first step as making usage visible", () => {
    const first = CHAPTERS.find((c) => c.id === "kosten")!.steps[0];
    expect(first.title).toBe("Mach die KI-Nutzung sichtbar");
    expect(contentText(first.content)).toMatch(/welche Modelle am besten funktionieren/);
    expect(contentText(first.content)).toMatch(/Beispielwerte/);
  });

  it("never claims the cost chapter proves a return", () => {
    // kosten's own honest disclaimer reads "Wir behaupten hier keine
    // Einsparung" — a denial, not a claim, and it contains the word
    // "Einsparung". A naive `not.toMatch(/Einsparung/i)` would fail on the
    // very sentence that makes the chapter honest, and the tempting fix
    // would be to delete the disclaimer instead of the assertion. So this
    // forbids CLAIM PHRASINGS a savings pitch would use, never the bare
    // word: "spart Ihnen", "günstiger als", "amortisiert sich", "rechnet
    // sich" and "zahlt sich aus" all assert a return; "keine Einsparung"
    // asserts the opposite and must keep passing.
    // The pattern lives in lib/demo/register.ts and knows every register
    // ("spart euch" as much as "spart Ihnen"), since the tour is du-form now.
    expect(bodies("kosten")).not.toMatch(SAVINGS_CLAIM);
  });
});

describe("the closing call to action", () => {
  const closingStep = () => CHAPTERS.at(-1)!.steps.at(-1)!;
  // Through contentOf: the close is a scene since sub-project 4, so its
  // copy lives in lib/demo/scenes.ts like every scene's.
  // NBSPs (the price and the percentages are kept from wrapping) read as spaces here.
  const closing = () => contentText(contentOf(closingStep())).replace(/\u00A0/g, " ");

  it("makes the ask, in the whitepaper's own terms", () => {
    // The tour used to end on a Back button: twelve minutes of someone's
    // attention and then nothing. Whatever else changes here, the last thing
    // a visitor reads has to be an offer.
    //
    // And it has to be the SAME offer. The PDF a lead reads before arriving
    // proposes something specific — ten manuals, two weeks, their own service
    // team's questions — while the close used to invent a vaguer ask than the
    // one they had already been made.
    // Since 2026-10-20 the offer is marketing's: the three-month trial at
    // half price, one box, one ask — word for word as marketing wrote it.
    const text = closing();
    expect(text).toMatch(/Teste OPEN IMP mit deinen Dokumenten/);
    expect(text).toMatch(/50 % Rabatt für Schnellstarter/);
    expect(text).toMatch(/3-Monats-Testphase zum Vorzugspreis/);
    expect(text).toMatch(/600 € \/ Monat/);
    expect(text).toMatch(/startklar in zwei Tagen/);
    expect(text).toMatch(/20 % Servicegebühr/);
    expect(text).toMatch(/maximal 15 Setup-Plätze/);
    expect(text).toMatch(/30 Minuten unverbindlicher Austausch/);
  });

  it("names no customer and puts no second ask in the panel", () => {
    expect(closing()).not.toMatch(/NEW Lift|ALGI/);
    // The scene's button is the one ask; the panel shows the persistent
    // link like every other step (components/demo/tour-panel.tsx).
    expect(closingStep().cta).toBeUndefined();
    expect(closingStep().title).toBe("Dein nächster Schritt");
  });

  it("sends the offer's button as campaign 'probe-3-monate' from the closing step's real position", () => {
    const offer = contentOf(closingStep()).find((b) => b.kind === "offer");
    if (offer?.kind !== "offer") throw new Error("no offer block");
    if (!DEMO_BOOKING_URL) {
      expect(offer.cta).toBeUndefined();
      return;
    }
    const chapterNumber = CHAPTERS.findIndex((c) => c.id === "contact") + 1;
    const url = new URL(offer.cta!.href);
    expect(`${url.origin}${url.pathname}`).toBe(DEMO_BOOKING_URL);
    expect(url.searchParams.get("utm_source")).toBe("open-imp-demo");
    expect(url.searchParams.get("utm_campaign")).toBe("probe-3-monate");
    // The scene hardcodes the position (scenes.ts cannot see CHAPTERS).
    expect(url.searchParams.get("utm_medium")).toBe(stepMedium(chapterNumber, closingStep().id));
    expect(offer.cta!.label).toBe("Planungsgespräch buchen & Rabatt sichern");
    // The label is copy: contentText must carry it so the register scan reads it.
    expect(closing()).toContain(offer.cta!.label);
  });

  it("keeps the price and the percentages from wrapping mid-figure", () => {
    // Marketing, 2026-10-20: at 100 % zoom the old price line broke between
    // "−50" and "%". Number and unit are joined by NBSP.
    const offer = contentOf(closingStep()).find((b) => b.kind === "offer");
    if (offer?.kind !== "offer") throw new Error("no offer block");
    expect(offer.box.price).toBe("600\u00A0€\u00A0/\u00A0Monat");
    expect(offer.box.priceNote).toContain("50\u00A0%");
    expect(offer.box.items.some((i) => i.includes("20\u00A0%"))).toBe(true);
  });

  it("never renders a dead link or a placeholder", () => {
    // DEMO_BOOKING_URL is empty until the HubSpot meetings link exists. An
    // empty href would render as a button that goes nowhere, and a literal
    // placeholder would be worse — so no cta is attached at all.
    if (!DEMO_BOOKING_URL) {
      expect(closingStep().cta).toBeUndefined();
      expect(closing()).not.toContain("<a ");
      expect(closing()).not.toContain("href");
      expect(closing()).not.toMatch(/TO_BE_FILLED|TODO|-----/);
    }
  });

  it("uses the booking link once it is set", () => {
    // The other direction: setting the constant must be the ONLY change
    // needed. If this ever fails, the link was set and the step did not follow.
    if (DEMO_BOOKING_URL) {
      const offer = contentOf(closingStep()).find((b) => b.kind === "offer");
      if (offer?.kind !== "offer") throw new Error("no offer block");
      expect(offer.cta?.href.startsWith(DEMO_BOOKING_URL)).toBe(true);
      expect(offer.cta?.label).toBeTruthy();
    }
  });
});

describe("startPosition", () => {
  it("is the first step of the first chapter", () => {
    expect(startPosition(FIXTURE)).toEqual({ chapter: FIXTURE[0].id, step: 0 });
  });

  // The regression it exists for. components/demo/tour-provider.tsx carried a
  // literal { chapter: "techdoc", step: 0 } written before the intro chapter
  // was added, so a visitor with no ?tour= param opened on chapter 2 and never
  // saw chapter 1. Deriving the position makes that unrepresentable.
  it("tracks the real chapter list rather than a hardcoded id", () => {
    expect(startPosition().chapter).toBe(CHAPTERS[0].id);
    expect(startPosition().step).toBe(0);
  });

  it("resolves to a real step", () => {
    expect(resolveStep(CHAPTERS, startPosition())).toBeDefined();
  });
});

describe("the tour after sub-project 5", () => {
  it("runs chapter 10 as list → document, with no raw-transcript step between", () => {
    const steps = CHAPTERS.find((c) => c.id === "meetings")!.steps;
    expect(steps.map((s) => s.id)).toEqual(["meetings-list", "meetings-guide"]);
  });

  it("is 38 steps long", () => {
    // 37 before: minus the raw transcript, plus the model catalogue, plus the
    // approval card. The walker derives its list from CHAPTERS, so this is
    // the one place the number is written down.
    // Then minus chapter 11's disclaimer step and chapter 12's chat-screen
    // step (marketing, 2026-10-15).
    // Plus chapter 9's request step and chapter 6's memory map (sub-project 8).
    expect(CHAPTERS.reduce((n, c) => n + c.steps.length, 0)).toBe(38);
  });
});

describe("the closing scene after marketing's second batch", () => {
  const closingStep = () => CHAPTERS.at(-1)!.steps.at(-1)!;

  it("is one step: the offer, with a lead in the panel", () => {
    expect(CHAPTERS.at(-1)!.steps).toHaveLength(1);
    const kinds = contentOf(closingStep()).map((b) => b.kind);
    // Hero, box, button and micro-copy are one block (marketing, 2026-10-20).
    expect(kinds).toEqual(["offer"]);
    expect(closingStep().lead).toBeTruthy();
  });

  it("gives every scene step a lead, so the panel beside a scene is never bare", () => {
    for (const chapter of CHAPTERS) {
      for (const step of chapter.steps) {
        if (step.route.startsWith("/demo/szene/")) expect(step.lead, step.id).toBeTruthy();
      }
    }
  });
});
