import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";

import { setReportSink } from "../../../src/foundation/utils/index.ts";
import { createSpotlight } from "../../../src/modules/spotlight/controller.ts";
import { suggest } from "../../../src/modules/spotlight/suggestions/suggest.ts";
import type {
  Sentence,
  SentenceOutcome,
  SpotlightOptions,
} from "../../../src/modules/spotlight/types.ts";
import { ARCHIVE, file, person, SEND, WRITE } from "../../support/sentences.ts";

const DONE: SentenceOutcome = { result: { ok: true }, status: "done", undo: 7 };

let reports: string[] = [];

beforeEach(() => {
  window.sessionStorage.clear();
  reports = [];
  setReportSink((scope) => void reports.push(scope));
});
afterEach(() => setReportSink(null));

const archive = (over: Partial<Sentence> = {}): Sentence => ({
  ...ARCHIVE,
  run: async () => DONE,
  undo: async () => ({ status: "undone" }),
  ...over,
});

const open = (over: Partial<SpotlightOptions> = {}) => {
  const { actions: sentences, store } = createSpotlight();
  const options: SpotlightOptions = {
    find: async () => [],
    owner: "ada",
    sentences: [archive()],
    ...over,
  };
  sentences.configure(options);
  return {
    ...sentences,
    fill: (name = "Plan") => {
      const [first] = suggest({
        query: name,
        sentences: options.sentences,
        subjects: [file(name)],
      }).suggestions;
      sentences.send({ suggestion: first, type: "take" });
    },
    get: store.getSnapshot,
    set: (next: Partial<SpotlightOptions>) =>
      sentences.configure({ ...options, ...next }),
  };
};

type Opened = ReturnType<typeof open>;

const statuses = ({ get }: Opened) => get().entries.map(({ status }) => status);

function hold() {
  let answer: (outcome: SentenceOutcome) => void = () => {};
  const promise = new Promise<SentenceOutcome>((resolve) => {
    answer = resolve;
  });
  return { answer, promise };
}

describe("running", () => {
  test("empties the box and shows the result", async () => {
    const box = open();
    box.fill();
    const running = box.run();
    assert.deepEqual(statuses(box), ["running"]);
    assert.equal(box.get().box.sentenceId, null);
    await running;
    assert.deepEqual(statuses(box), ["done"]);
    assert.deepEqual(box.get().entries[0].result, { ok: true });
  });

  test("a second Enter does not run it again", async () => {
    let runs = 0;
    const run = async () => {
      runs += 1;
      return DONE;
    };
    const box = open({ sentences: [archive({ run })] });
    box.fill();
    await Promise.all([box.run(), box.run()]);
    assert.equal(runs, 1);
  });

  test("two at once each get their own answer", async () => {
    const held = [hold(), hold()];
    let runs = 0;
    const run = () => held[runs++].promise;
    const box = open({ sentences: [archive({ run })] });
    box.fill("One");
    const first = box.run();
    box.fill("Two");
    const second = box.run();
    held[1].answer({ result: "two", status: "done" });
    await second;
    assert.deepEqual(statuses(box), ["running", "done"]);
    held[0].answer({ reason: "No", status: "failed" });
    await first;
    assert.deepEqual(statuses(box), ["failed", "done"]);
    assert.equal(box.get().entries[0].reason, "No");
    assert.equal(box.get().entries[1].result, "two");
  });

  test("an error is reported and can be tried again with the same id", async () => {
    const ids: string[] = [];
    const run: Sentence["run"] = async ({ id }) => {
      ids.push(id);
      if (ids.length === 1) throw new Error("offline");
      return DONE;
    };
    const box = open({ sentences: [archive({ run })] });
    box.fill();
    await box.run();
    assert.deepEqual(statuses(box), ["failed"]);
    assert.equal(reports.length, 1);
    await box.retry(box.get().entries[0].id);
    assert.deepEqual(statuses(box), ["done"]);
    assert.equal(ids[0], ids[1]);
    assert.equal(box.get().entries[0].reason, undefined);
  });

  test("a sentence that leaves keeps no entry", async () => {
    const run = async () => ({ status: "left" }) as const;
    const box = open({ sentences: [archive({ run })] });
    box.fill();
    assert.equal(await box.run(), "left");
    assert.deepEqual(statuses(box), []);
  });

  test("what is missing or wrong is said, and nothing runs", async () => {
    const check = () => "Too old";
    const box = open({ sentences: [archive({ check }), SEND] });
    box.fill();
    assert.equal(await box.run(), "refused");
    assert.equal(box.get().problem, "Too old");
    assert.equal(box.get().box.sentenceId, "archive");
    box.send({ type: "reset" });
    assert.equal(box.get().problem, null);
    const [send] = suggest({
      query: "send",
      sentences: [SEND],
      subjects: [],
    }).suggestions;
    box.send({ suggestion: send, type: "take" });
    box.send({ blank: "day", sentence: SEND, type: "go" });
    assert.equal(await box.run(), "refused");
    assert.equal(box.get().box.active, "file");
  });

  test("a day is settled when it runs", async () => {
    let day = "";
    const run: Sentence["run"] = async ({ values }) => {
      day = values.day[0].key;
      return DONE;
    };
    const box = open({ sentences: [{ ...SEND, run }] });
    box.fill();
    box.send({ sentence: SEND, type: "pick", value: person("Ada") });
    await box.run();
    assert.match(day, /^\d{4}-\d{2}-\d{2}$/);
  });
});

describe("undoing", () => {
  test("gives back what the run left for it", async () => {
    const seen: unknown[] = [];
    const undo: Sentence["undo"] = async (data) => {
      seen.push(data);
      return { status: "undone" };
    };
    const box = open({ sentences: [archive({ undo })] });
    box.fill();
    await box.run();
    const [{ id }] = box.get().entries;
    await Promise.all([box.undo(id), box.undo(id)]);
    assert.deepEqual(seen, [7]);
    assert.deepEqual(statuses(box), ["undone"]);
  });

  test("what changed since stays, with the reason and no more undo", async () => {
    const undo: Sentence["undo"] = async () => ({
      reason: "Changed since",
      status: "changed",
    });
    const box = open({ sentences: [archive({ undo })] });
    box.fill();
    await box.run();
    await box.undo(box.get().entries[0].id);
    const [entry] = box.get().entries;
    assert.equal(entry.status, "done");
    assert.equal(entry.reason, "Changed since");
    assert.equal(entry.undo, undefined);
  });

  test("an error leaves it to be tried again", async () => {
    const undo = () => Promise.reject(new Error("offline"));
    const box = open({ sentences: [archive({ undo })] });
    box.fill();
    await box.run();
    await box.undo(box.get().entries[0].id);
    assert.deepEqual(statuses(box), ["done"]);
    assert.equal(box.get().entries[0].undo, 7);
    assert.equal(reports.length, 1);
  });
});

describe("remembering", () => {
  test("the history and the draft survive a reload", async () => {
    const box = open();
    box.fill();
    await box.run();
    box.fill("Draft");
    const next = open();
    assert.deepEqual(statuses(next), ["done"]);
    assert.equal(next.get().box.values.file[0].key, "Draft");
  });

  test("stars start at five again after a reload and after clearing", () => {
    const over = { sentences: [archive(WRITE)] };
    const box = open(over);
    const [sentence] = over.sentences;
    const three = { key: "3", label: "3 stars" };
    box.send({
      suggestion: { sentence, values: {} },
      type: "take",
    } as never);
    box.send({ blank: "stars", sentence, type: "go" });
    assert.equal(box.get().box.highlighted, 9);
    assert.equal(open(over).get().box.highlighted, 9);
    box.send({ sentence, type: "pick", value: three });
    box.send({ blank: "stars", sentence, type: "go" });
    assert.equal(open(over).get().box.highlighted, 5);
    box.send({ sentence, type: "clear" });
    assert.equal(box.get().box.highlighted, 9);
  });

  test("what was running when the page closed can be tried again", () => {
    const run = () => new Promise<SentenceOutcome>(() => {});
    const box = open({ sentences: [archive({ run })] });
    box.fill();
    void box.run();
    const next = open();
    assert.deepEqual(statuses(next), ["failed"]);
    assert.ok(next.get().entries[0].reason);
    assert.equal(next.get().entries[0].id, box.get().entries[0].id);
  });

  test("at most 30 are kept", async () => {
    const box = open();
    for (let at = 0; at < 32; at += 1) {
      box.fill(`File ${at}`);
      await box.run();
    }
    assert.equal(box.get().entries.length, 30);
    assert.equal(box.get().entries[29].values.file[0].key, "File 31");
  });

  test("an entry whose sentence is gone or changed is dropped", async () => {
    const box = open();
    box.fill();
    await box.run();
    box.fill("Draft");
    const next = open({ sentences: [SEND] });
    assert.deepEqual(statuses(next), []);
    assert.equal(next.get().box.sentenceId, null);
  });

  test("a result that is not plain is reported and not stored", async () => {
    const run = async () =>
      ({ result: { when: new Date() }, status: "done" }) as const;
    const box = open({ sentences: [archive({ run })] });
    box.fill();
    await box.run();
    assert.deepEqual(statuses(box), ["done"]);
    assert.equal(reports.length, 1);
    assert.deepEqual(statuses(open()), []);
  });

  test("broken storage is an empty one", () => {
    for (const broken of ["{", '{"entries":3}', '{"entries":[{"id":1}]}']) {
      window.sessionStorage.setItem("spotlight", broken);
      assert.deepEqual(statuses(open()), []);
    }
  });
});

describe("the owner", () => {
  const used = async (owner: string | null) => {
    const box = open({ owner });
    box.fill();
    await box.run();
    box.fill("Draft");
    return box;
  };

  test("signing in keeps everything", async () => {
    const box = await used(null);
    box.set({ owner: "ada" });
    assert.deepEqual(statuses(box), ["done"]);
    assert.equal(box.get().box.sentenceId, "archive");
  });

  test("another account or signing out empties it, here and in storage", async () => {
    for (const owner of ["grace", null]) {
      const box = await used("ada");
      box.set({ owner });
      assert.deepEqual(statuses(box), []);
      assert.equal(box.get().box.sentenceId, null);
      assert.equal(window.sessionStorage.getItem("spotlight"), null);
    }
  });

  test("another account after a reload sees nothing", async () => {
    await used("ada");
    assert.deepEqual(statuses(open({ owner: "grace" })), []);
  });

  test("nothing is shown or emptied while it is unknown", async () => {
    await used("ada");
    const box = open({ owner: undefined });
    assert.equal(box.get().isReady, false);
    assert.deepEqual(statuses(box), []);
    box.set({ owner: "ada" });
    assert.ok(box.get().isReady);
    assert.deepEqual(statuses(box), ["done"]);
  });

  test("an answer for the account before is dropped", async () => {
    const { answer, promise } = hold();
    const box = open({ sentences: [archive({ run: () => promise })] });
    box.fill();
    const running = box.run();
    box.set({ owner: "grace" });
    answer(DONE);
    await running;
    assert.deepEqual(statuses(box), []);
  });

  test("a sentence that needs an account asks for it and waits", async () => {
    let asked = 0;
    const onSignIn = () => {
      asked += 1;
    };
    const box = open({
      onSignIn,
      owner: null,
      sentences: [archive({ needsAccount: true })],
    });
    box.fill();
    assert.equal(await box.run(), "refused");
    assert.equal(asked, 1);
    assert.equal(box.get().box.sentenceId, "archive");
    assert.deepEqual(statuses(box), []);
  });
});
