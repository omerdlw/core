import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  describeSentence,
  missingBlank,
  parseSentence,
  restOf,
} from "../../../src/modules/spotlight/sentence/text.ts";
import { ARCHIVE, file, person, SEND } from "../../support/sentences.ts";

describe("the text of a sentence", () => {
  test("is read into words and blanks", () => {
    assert.deepEqual(
      parseSentence(SEND).map((part) =>
        part.type === "text" ? part.text : `[${part.name}]`,
      ),
      ["Send ", "[file]", " to ", "[person]", " on ", "[day]", " ", "[urgent]"],
    );
  });

  test("fails on a blank that is unknown, unused or repeated", () => {
    const { blanks } = ARCHIVE;
    for (const broken of [
      { ...ARCHIVE, text: "Archive {folder}" },
      { ...ARCHIVE, text: "Archive" },
      { ...ARCHIVE, text: "Archive {file} {file}" },
      { ...ARCHIVE, blanks: { file: { ...blanks.file, after: "x" } } },
      { ...ARCHIVE, text: "Archive {toString}" },
    ])
      assert.throws(() => parseSentence(broken));
  });

  test("names the first required blank that is empty", () => {
    assert.equal(missingBlank(SEND, {}), "file");
    assert.equal(missingBlank(SEND, { file: [file("a")] }), "person");
    const filled = {
      day: [file("d")],
      file: [file("a")],
      person: [person("Ada")],
    };
    assert.equal(missingBlank(SEND, filled), null);
  });

  test("can be said, leaving out what is optional and empty", () => {
    assert.equal(
      describeSentence(SEND, { file: [file("Plan"), file("Notes")] }),
      "Send Plan, Notes to someone on a day",
    );
  });

  test("the rest of a label ignores case and accents", () => {
    assert.equal(restOf("AME", "Amélie"), "lie");
    assert.equal(restOf("la la ", "La La Land"), "Land");
    assert.equal(restOf("ist", "İstanbul"), "anbul");
    assert.equal(restOf("land", "La La Land"), "");
    assert.equal(restOf("", "La La Land"), "");
  });
});
