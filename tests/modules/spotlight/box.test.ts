import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  type BoxEvent,
  boxReducer,
  type BoxState,
  EMPTY_BOX,
} from "../../../src/modules/spotlight/box/box.ts";
import {
  type BoxContext,
  nextIntent,
} from "../../../src/modules/spotlight/box/keys.ts";
import {
  getMonthDays,
  readTypedDay,
  resolveSentenceDay,
} from "../../../src/modules/spotlight/sentence/dates.ts";
import { suggest } from "../../../src/modules/spotlight/suggestions/suggest.ts";
import type { Sentence } from "../../../src/modules/spotlight/types.ts";
import { file, person, SEND, WRITE } from "../../support/sentences.ts";

const play = (state: BoxState, ...events: BoxEvent[]) =>
  events.reduce(boxReducer, state);

const box = (over: Partial<BoxState> = {}): BoxState => ({
  ...EMPTY_BOX,
  highlighted: over.query || over.sentenceId ? 0 : -1,
  ...over,
});

const press = (
  state: BoxState,
  key: string,
  context: Partial<
    BoxContext & { isComposing: boolean; isShift: boolean }
  > = {},
) => {
  const { isComposing = false, isShift = false, ...rest } = context;
  return nextIntent(
    state,
    { isComposing, isShift, key },
    { completion: "", count: 3, sentence: null, ...rest },
  );
};

const taken = (sentence: Sentence, subject = file("Plan")) =>
  play(box({ query: "plan" }), {
    suggestion: suggest({
      query: "plan",
      sentences: [sentence],
      subjects: [subject],
    }).suggestions[0],
    type: "take",
  });

const go = (sentence: Sentence, blank: string | null): BoxEvent => ({
  blank,
  sentence,
  type: "go",
});

const typed = (sentence: Sentence | null, text: string): BoxEvent => ({
  sentence,
  text,
  type: "type",
});

const pick = (sentence: Sentence, value = person("Ada")): BoxEvent => ({
  sentence,
  type: "pick",
  value,
});

const move: BoxEvent = { by: 1, count: 3, type: "move" };

const sending = () => taken(SEND);

const finished = () => play(sending(), pick(SEND));

describe("the box", () => {
  test("typing la la land gives three words", () => {
    let state = box();
    for (const letter of "la la land") {
      if (letter === " ") assert.equal(press(state, " "), null);
      state = play(state, typed(null, state.query + letter));
    }
    assert.equal(state.query, "la la land");
  });

  test("a taken sentence waits in its first empty blank", () => {
    const state = sending();
    assert.equal(state.sentenceId, "send");
    assert.equal(state.active, "person");
    assert.equal(state.values.day[0].key, "today");
  });

  test("a pick leads to the next missing blank, then to the end", () => {
    assert.equal(finished().active, null);
    const state = play(sending(), go(SEND, "file"), pick(SEND, file("Other")));
    assert.equal(state.active, "person");
  });

  test("changing a blank empties those that follow from it", () => {
    const other = play(finished(), go(SEND, "file"), pick(SEND, file("Other")));
    assert.equal(other.values.person, undefined);
    assert.equal(other.values.day[0].key, "today");
    const same = play(finished(), go(SEND, "file"), pick(SEND, file("Plan")));
    assert.equal(same.values.person[0].key, "Ada");
  });

  test("a switch goes on and off", () => {
    const on = { key: "on", label: "Urgent" };
    const state = play(finished(), go(SEND, "urgent"), pick(SEND, on));
    assert.equal(state.values.urgent.length, 1);
    const off = play(state, go(SEND, "urgent"), pick(SEND, on));
    assert.equal(off.values.urgent, undefined);
  });

  test("a blank for several collects them, each once", () => {
    const state = play(
      box({ active: "files", sentenceId: "write", text: "te" }),
      pick(WRITE, file("Tea")),
      pick(WRITE, file("Milk")),
    );
    assert.equal(state.active, "files");
    assert.equal(state.text, "");
    assert.deepEqual(
      state.values.files.map(({ key }) => key),
      ["Tea", "Milk"],
    );
    const less = play(state, pick(WRITE, file("Tea")));
    assert.deepEqual(
      less.values.files.map(({ key }) => key),
      ["Milk"],
    );
  });

  test("a text blank is filled as it is typed, up to its length", () => {
    const start = box({ active: "name", sentenceId: "write" });
    const state = play(start, typed(WRITE, " Horror night for the ages"));
    assert.equal(state.text.length, 20);
    assert.equal(state.values.name[0].label, "Horror night for th");
    assert.equal(play(state, typed(WRITE, "  ")).values.name, undefined);
    const back = play(state, go(WRITE, "files"), go(WRITE, "name"));
    assert.equal(back.text, "Horror night for th");
  });

  test("the rest of the query lands in the first empty blank", () => {
    const { suggestions } = suggest({
      query: "write a note Tea",
      sentences: [WRITE],
      subjects: [],
    });
    const state = play(box(), { suggestion: suggestions[0], type: "take" });
    assert.equal(state.active, "name");
    assert.equal(state.values.name[0].label, "Tea");
  });

  test("typing at the end goes to the first empty blank", () => {
    const state = play(finished(), typed(SEND, "u"));
    assert.equal(state.active, "urgent");
    assert.equal(state.text, "u");
  });

  test("moving goes round", () => {
    assert.equal(
      play(box(), { by: -1, count: 3, type: "move" }).highlighted,
      2,
    );
    assert.equal(play(box({ highlighted: 2 }), move).highlighted, 0);
    assert.equal(
      play(box(), { by: 1, count: 0, type: "move" }).hasMoved,
      false,
    );
  });
});

describe("the keys", () => {
  test("Enter takes nothing from an empty box nobody moved in", () => {
    assert.equal(press(box(), "Enter"), null);
    assert.deepEqual(press(play(box(), move), "Enter"), { type: "pick" });
  });

  test("Up and Down move, when there is somewhere to go", () => {
    assert.deepEqual(press(box(), "ArrowDown"), { by: 1, type: "move" });
    assert.deepEqual(press(box(), "ArrowUp"), { by: -1, type: "move" });
    assert.equal(press(box(), "ArrowDown", { count: 0 }), null);
    assert.equal(press(box(), "ArrowRight"), null);
  });

  test("Up raises stars, and so does Right", () => {
    const state = box({ active: "stars", sentenceId: "write" });
    for (const key of ["ArrowUp", "ArrowRight"])
      assert.deepEqual(press(state, key, { sentence: WRITE }), {
        by: 1,
        type: "move",
      });
  });

  test("Tab completes, then goes to the next blank, then leaves", () => {
    assert.deepEqual(press(box({ query: "pl" }), "Tab", { completion: "an" }), {
      type: "complete",
    });
    assert.equal(press(box({ query: "plan" }), "Tab"), null);
    const sentence = SEND;
    assert.deepEqual(press(sending(), "Tab", { sentence }), {
      blank: "day",
      type: "go",
    });
    assert.deepEqual(press(finished(), "Tab", { sentence }), {
      blank: "urgent",
      type: "go",
    });
    const last = play(finished(), go(SEND, "urgent"));
    assert.equal(press(last, "Tab", { sentence }), null);
  });

  test("Tab takes what was typed or reached instead of losing it", () => {
    const sentence = SEND;
    const text = play(sending(), typed(SEND, "hopper"));
    assert.deepEqual(press(text, "Tab", { sentence }), { type: "pick" });
    const moved = play(sending(), move);
    assert.deepEqual(press(moved, "Tab", { sentence }), { type: "pick" });
  });

  test("Shift+Tab goes to the blank before", () => {
    const context = { isShift: true, sentence: SEND };
    assert.deepEqual(press(sending(), "Tab", context), {
      blank: "file",
      type: "go",
    });
    assert.deepEqual(press(finished(), "Tab", context), {
      blank: "urgent",
      type: "go",
    });
    const first = play(sending(), go(SEND, "file"));
    assert.equal(press(first, "Tab", context), null);
  });

  test("Space picks after a move, and is a space again after typing", () => {
    const moved = play(box({ query: "la" }), move);
    assert.deepEqual(press(moved, " "), { type: "pick" });
    assert.equal(press(play(moved, typed(null, "la l")), " "), null);
  });

  test("Space picks at once where nothing is typed", () => {
    const at = (blank: string, sentence: Sentence) =>
      press(play(box(), go(sentence, blank)), " ", { sentence });
    assert.deepEqual(at("person", SEND), { type: "pick" });
    assert.deepEqual(at("day", SEND), { type: "pick" });
    assert.deepEqual(at("urgent", SEND), { type: "pick" });
    assert.deepEqual(at("stars", WRITE), { type: "pick" });
    assert.equal(at("file", SEND), null);
    assert.equal(at("name", WRITE), null);
  });

  test("Space can be typed while narrowing choices", () => {
    const state = play(sending(), typed(SEND, "grace"));
    assert.equal(press(state, " ", { sentence: SEND }), null);
  });

  test("Enter picks, moves to the first missing blank, then runs", () => {
    const sentence = SEND;
    assert.deepEqual(press(box({ query: "p" }), "Enter"), { type: "pick" });
    assert.equal(press(box({ query: "p" }), "Enter", { count: 0 }), null);
    assert.deepEqual(press(sending(), "Enter", { sentence }), { type: "pick" });
    const elsewhere = play(sending(), go(SEND, "day"));
    assert.deepEqual(press(elsewhere, "Enter", { sentence }), {
      blank: "person",
      type: "go",
    });
    assert.deepEqual(press(finished(), "Enter", { sentence }), { type: "run" });
  });

  test("Enter runs from an optional blank left as it is", () => {
    const state = play(finished(), go(SEND, "urgent"));
    assert.deepEqual(press(state, "Enter", { sentence: SEND }), {
      type: "run",
    });
    assert.deepEqual(press(play(state, move), "Enter", { sentence: SEND }), {
      type: "pick",
    });
  });

  test("Backspace clears, goes back one, then returns to typing", () => {
    const sentence = SEND;
    assert.equal(press(box({ query: "p" }), "Backspace"), null);
    const text = play(sending(), typed(SEND, "a"));
    assert.equal(press(text, "Backspace", { sentence }), null);
    assert.deepEqual(press(finished(), "Backspace", { sentence }), {
      blank: "urgent",
      type: "go",
    });
    assert.deepEqual(press(sending(), "Backspace", { sentence }), {
      blank: "file",
      type: "go",
    });
    const first = play(sending(), go(SEND, "file"));
    assert.deepEqual(press(first, "Backspace", { sentence }), {
      type: "clear",
    });
    const empty = play(first, { sentence, type: "clear" });
    assert.deepEqual(press(empty, "Backspace", { sentence }), {
      type: "release",
    });
    const free = play(empty, { type: "release" });
    assert.deepEqual(free, box({ query: "plan" }));
  });

  test("Escape closes the picker, then puts the surface away", () => {
    assert.deepEqual(press(sending(), "Escape", { sentence: SEND }), {
      type: "close",
    });
    assert.deepEqual(press(finished(), "Escape", { sentence: SEND }), {
      type: "away",
    });
    assert.deepEqual(press(box(), "Escape"), { type: "away" });
  });

  test("everything belongs to an input method while it composes", () => {
    for (const key of ["Enter", " ", "Tab", "Escape", "ArrowDown", "Backspace"])
      assert.equal(
        press(play(sending(), move), key, {
          isComposing: true,
          sentence: SEND,
        }),
        null,
      );
  });
});

describe("days", () => {
  const now = new Date(2026, 0, 1, 0, 5);

  test("are worked out when they are used", () => {
    assert.equal(resolveSentenceDay("today", now), "2026-01-01");
    assert.equal(resolveSentenceDay("yesterday", now), "2025-12-31");
    assert.equal(resolveSentenceDay("none", now), null);
    assert.equal(resolveSentenceDay("2024-02-29", now), "2024-02-29");
    assert.equal(resolveSentenceDay("2023-02-29", now), null);
  });

  test("can be typed", () => {
    const read = (text: string) => readTypedDay(text, now, "en");
    assert.equal(read("2024-05-06"), "2024-05-06");
    assert.equal(read("12 dec"), "2025-12-12");
    assert.equal(read("Dec 12, 2020"), "2020-12-12");
    assert.equal(read("1 january"), "2026-01-01");
    for (const wrong of ["", "dec", "31 feb", "12", "12 dec 20", "2024-13-01"])
      assert.equal(read(wrong), null, wrong);
  });

  test("fill a month from its first weekday", () => {
    const { days, offset } = getMonthDays(new Date(2024, 1, 10), 1);
    assert.equal(days.length, 29);
    assert.equal(days[0], "2024-02-01");
    assert.equal(offset, 3);
  });
});

describe("pointing and the calendar", () => {
  const dating = () => play(sending(), pick(SEND), go(SEND, "day"));
  const now = new Date(2026, 11, 23);
  const calendar = (state: BoxState, key: string) =>
    press(state, key, { now, sentence: SEND });

  test("pointing moves the same selection the keys move", () => {
    const state = play(box({ query: "plan" }), { index: 2, type: "point" });
    assert.equal(state.highlighted, 2);
    assert.equal(state.hasMoved, false);
  });

  test("Right enters the calendar and the arrows walk its days", () => {
    const start = dating();
    assert.deepEqual(calendar(start, "ArrowRight"), {
      key: "2026-12-23",
      type: "day",
    });
    const on = play(start, { key: "2026-12-16", type: "day" });
    assert.deepEqual(calendar(on, "ArrowUp"), {
      key: "2026-12-09",
      type: "day",
    });
    assert.deepEqual(calendar(on, "ArrowDown"), {
      key: "2026-12-23",
      type: "day",
    });
    assert.deepEqual(calendar(on, "Enter"), { type: "pick" });
  });

  test("Left from the first column goes back to the choices", () => {
    const monday = play(dating(), { key: "2026-12-14", type: "day" });
    assert.deepEqual(calendar(monday, "ArrowLeft"), {
      key: null,
      type: "day",
    });
  });
});
