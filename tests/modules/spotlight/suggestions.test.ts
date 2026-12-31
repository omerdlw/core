import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  groupSuggestions,
  stepGroup,
  stepItem,
} from "../../../src/modules/spotlight/suggestions/groups.ts";
import {
  completionOf,
  readQuery,
  suggest,
} from "../../../src/modules/spotlight/suggestions/suggest.ts";
import {
  ARCHIVE,
  file,
  person,
  SEND,
  SENTENCES,
  WRITE,
} from "../../support/sentences.ts";

const ids = (input: Partial<Parameters<typeof suggest>[0]>) =>
  suggest({
    query: "",
    sentences: SENTENCES,
    subjects: [],
    ...input,
  }).suggestions.map(({ key }) => key);

describe("reading a query", () => {
  test("takes the leading verb and leaves the rest as typed", () => {
    const read = readQuery("  archive  La La  Land ", SENTENCES);
    assert.deepEqual(read.matches, [ARCHIVE]);
    assert.equal(read.rest, "La La Land");
  });

  test("the longest verb wins", () => {
    const read = readQuery("write a note about tea", SENTENCES);
    assert.deepEqual(read.matches, [WRITE]);
    assert.equal(read.rest, "about tea");
  });

  test("a word inside another is not a verb", () => {
    assert.deepEqual(readQuery("senders", SENTENCES).matches, []);
    assert.equal(readQuery("senders", SENTENCES).rest, "senders");
  });

  test("the start of a verb is a hint, and stays in the rest", () => {
    const read = readQuery("arc", SENTENCES);
    assert.deepEqual(read, {
      isPartial: true,
      matches: [ARCHIVE],
      rest: "arc",
    });
  });
});

describe("suggesting", () => {
  const files = ["1", "2", "3", "4", "5", "6"].map((key) => file(key));

  test("gives the best subject most of the room, and others one each", () => {
    const found = ids({ query: "report", subjects: files });
    assert.equal(found.length, 6);
    assert.deepEqual(found.slice(0, 4), [
      "send:1",
      "archive:1",
      "open:1",
      "copy:1",
    ]);
    assert.deepEqual(found.slice(4), ["send:2", "send:3"]);
  });

  test("a lone subject gets the whole room", () => {
    assert.equal(ids({ query: "report", subjects: [file("1")] }).length, 5);
  });

  test("a verb goes over up to five subjects", () => {
    assert.deepEqual(ids({ query: "archive report", subjects: files }), [
      "archive:1",
      "archive:2",
      "archive:3",
      "archive:4",
      "archive:5",
    ]);
  });

  test("a file named like a verb is still found", () => {
    const archive = file("Archive");
    const found = ids({ named: [archive, file("Other")], query: "archive" });
    assert.deepEqual(found, ["archive:", "send:Archive"]);
    const longer = ids({
      named: [file("Archive of tea")],
      query: "archive of",
      subjects: files,
    });
    assert.equal(longer.length, 6);
    assert.equal(longer.at(-1), "send:Archive of tea");
  });

  test("a sentence without a subject takes the rest as text", () => {
    const { suggestions } = suggest({
      query: "write a note Tea",
      sentences: SENTENCES,
      subjects: [],
    });
    assert.equal(suggestions[0].sentence, WRITE);
    assert.equal(suggestions[0].text, "Tea");
  });

  test("nothing typed starts from the page, else the last one, else nothing", () => {
    const page = file("page");
    const recent = file("recent");
    assert.equal(ids({ about: page, recent })[0], "send:page");
    assert.equal(ids({ about: page }).length, 6);
    assert.ok(ids({ about: page }).includes("write:"));
    assert.equal(ids({ recent })[0], "send:recent");
    assert.equal(ids({ about: person("Ada"), recent })[0], "send:recent");
    assert.equal(ids({})[0], "send:");
  });

  test("a verb alone is about the page, and stays open", () => {
    assert.deepEqual(ids({ about: file("page"), query: "archive" }), [
      "archive:page",
      "archive:",
    ]);
  });

  test("nothing found gives the nearest sentences and says so", () => {
    const answer = suggest({
      query: "archvie",
      sentences: SENTENCES,
      subjects: [],
    });
    assert.ok(answer.isFallback);
    assert.equal(answer.suggestions[0].sentence, ARCHIVE);
    const verb = suggest({
      query: "archive zzz",
      sentences: SENTENCES,
      subjects: [],
    });
    assert.ok(verb.isFallback);
    assert.deepEqual(
      verb.suggestions.map(({ key }) => key),
      ["archive:"],
    );
  });

  test("a suggestion holds the values a sentence starts with", () => {
    const [first] = suggest({
      query: "send plan",
      sentences: SENTENCES,
      subjects: [file("Plan")],
    }).suggestions;
    assert.deepEqual(Object.keys(first.values).sort(), ["day", "file"]);
  });
});

describe("the faded completion", () => {
  const [archive] = suggest({
    query: "archive am",
    sentences: SENTENCES,
    subjects: [file("Amélie")],
  }).suggestions;

  test("goes on with the subject, with a verb before it or without", () => {
    assert.equal(completionOf("ame", archive), "lie");
    assert.equal(completionOf("archive AM", archive), "élie");
    assert.equal(completionOf("lie", archive), "");
    assert.equal(completionOf("amelie", archive), "");
  });

  test("goes on with the verb", () => {
    assert.equal(completionOf("arc", archive), "hive");
  });
});

describe("grouping by subject", () => {
  const named = (sentence: typeof SEND, short: string) => ({
    ...sentence,
    short,
  });
  const short = [named(SEND, "Send"), named(ARCHIVE, "Archive")];
  const subjects = [file("Plan"), file("Plans")];

  test("gives every subject all of its sentences, once", () => {
    const { suggestions } = suggest({
      named: [subjects[0]],
      query: "Plan",
      sentences: short,
      subjects,
    });
    const groups = groupSuggestions(suggestions);
    assert.deepEqual(
      groups.map(({ items }) => items.length),
      [2, 2],
    );
    assert.equal(new Set(groups.map(({ key }) => key)).size, groups.length);
  });

  test("puts the sentence used most first", () => {
    const [first] = suggest({
      favored: ["archive"],
      query: "Plan",
      sentences: short,
      subjects,
    }).suggestions;
    assert.equal(first.sentence.id, "archive");
  });

  test("steps over subjects keeping the sentence, and along one", () => {
    const groups = groupSuggestions(
      suggest({ query: "Plan", sentences: short, subjects }).suggestions,
    );
    assert.equal(stepGroup(groups, 1, 1), 3);
    assert.equal(stepGroup(groups, 3, 1), 1);
    assert.equal(stepItem(groups, 0, 1), 1);
    assert.equal(stepItem(groups, 1, 1), null);
  });
});
