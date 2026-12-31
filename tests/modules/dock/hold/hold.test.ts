import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";

import { createDockHold } from "../../../../src/modules/dock/hold/controller.ts";
import {
  addThing,
  clampToFloor,
  findTarget,
  fitScale,
  ownerKeeps,
  putBack,
} from "../../../../src/modules/dock/hold/model.ts";
import type { DockHoldThing } from "../../../../src/modules/dock/types/index.ts";

const thing = (key: string): DockHoldThing => ({
  data: { id: key },
  key,
  kind: "note",
  title: `Note ${key}`,
});
const keys = (things: readonly DockHoldThing[]) => things.map(({ key }) => key);
const rect = (x: number, y: number, width: number, height: number) =>
  new DOMRect(x, y, width, height);

const STORAGE_KEY = "dock_hold";
const actions = [] as const;
const makeHold = () => createDockHold({ isBlocked: () => false });

describe("dock hold model", () => {
  test("a hand has a limit and holds a thing once", () => {
    const full = ["a", "b", "c"].map(thing);
    assert.equal(addThing(full, thing("d"), 3).outcome, "full");
    assert.equal(addThing(full, thing("d"), 3).things, full);
    assert.equal(addThing(full, thing("b"), 3).outcome, "already");
    const added = addThing(full, thing("d"), 4);
    assert.equal(added.outcome, "held");
    assert.deepEqual(keys(added.things), ["a", "b", "c", "d"]);
    assert.equal(addThing([], thing("a"), 0).outcome, "full");
  });

  test("a thing goes back to the place it had", () => {
    const things = ["a", "c"].map(thing);
    assert.deepEqual(keys(putBack(things, thing("b"), 1)), ["a", "b", "c"]);
    assert.deepEqual(keys(putBack(things, thing("a"), 1)), ["a", "c"]);
  });

  test("a hand follows signing in and no other change of owner", () => {
    assert.equal(ownerKeeps(null, "a"), true);
    assert.equal(ownerKeeps("a", "a"), true);
    assert.equal(ownerKeeps(null, null), true);
    assert.equal(ownerKeeps("a", null), false);
    assert.equal(ownerKeeps("a", "b"), false);
  });

  test("a carried piece stays above the floor", () => {
    assert.deepEqual(clampToFloor({ x: 5, y: 900 }, 80, 600), { x: 5, y: 560 });
    assert.deepEqual(clampToFloor({ x: 5, y: 300 }, 80, 600), { x: 5, y: 300 });
  });

  test("the nearest target within reach wins", () => {
    const targets = [
      { id: "left", rect: rect(0, 0, 100, 50) },
      { id: "right", rect: rect(110, 0, 100, 50) },
    ];
    assert.equal(findTarget({ x: 104, y: 20 }, targets, 30), "left");
    assert.equal(findTarget({ x: 108, y: 20 }, targets, 30), "right");
    assert.equal(findTarget({ x: 50, y: 90 }, targets, 30), null);
  });

  test("a piece is fitted into its box and never enlarged", () => {
    assert.equal(
      fitScale({ height: 40, width: 400 }, { height: 160, width: 200 }),
      0.5,
    );
    assert.equal(
      fitScale({ height: 40, width: 80 }, { height: 160, width: 200 }),
      1,
    );
  });
});

describe("dock hold storage", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("the hand survives a new page of the same owner", () => {
    const first = makeHold();
    first.configure({ actions, owner: "a" });
    assert.equal(first.hold(thing("x")), "held");
    const second = makeHold();
    second.configure({ actions, owner: "a" });
    assert.deepEqual(keys(second.store.getSnapshot().things), ["x"]);
  });

  test("the hand waits while the owner is not known", () => {
    const first = makeHold();
    first.configure({ actions, owner: "a" });
    first.hold(thing("x"));
    const second = makeHold();
    second.configure({ actions, owner: undefined });
    assert.deepEqual(second.store.getSnapshot().things, []);
    assert.match(window.sessionStorage.getItem(STORAGE_KEY)!, /"x"/);
    second.configure({ actions, owner: "a" });
    assert.deepEqual(keys(second.store.getSnapshot().things), ["x"]);
  });

  test("another owner never sees it", () => {
    const hold = makeHold();
    hold.configure({ actions, owner: null });
    hold.hold(thing("x"));
    hold.configure({ actions, owner: "a" });
    assert.deepEqual(keys(hold.store.getSnapshot().things), ["x"]);
    hold.configure({ actions, owner: undefined });
    hold.configure({ actions, owner: "b" });
    assert.deepEqual(hold.store.getSnapshot().things, []);
    assert.equal(window.sessionStorage.getItem(STORAGE_KEY), null);
  });

  test("broken and unsafe entries are dropped", () => {
    window.sessionStorage.setItem(STORAGE_KEY, "{");
    const broken = makeHold();
    broken.configure({ actions, owner: null });
    assert.deepEqual(broken.store.getSnapshot().things, []);
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ owner: null, things: [{ key: 1 }, thing("ok")] }),
    );
    const partly = makeHold();
    partly.configure({ actions, owner: null });
    assert.deepEqual(keys(partly.store.getSnapshot().things), ["ok"]);
    assert.equal(
      partly.hold({ ...thing("bad"), data: { run: () => {} } }),
      "unsafe",
    );
  });

  test("nothing is read or held until an app asks for it", () => {
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ owner: null, things: [thing("x")] }),
    );
    const hold = makeHold();
    assert.equal(hold.hold(thing("y")), "off");
    assert.deepEqual(hold.store.getSnapshot().things, []);
  });
});
