import assert from "node:assert/strict";
import { test } from "node:test";

import { interpolate } from "../../../src/foundation/utils/interpolate.ts";

test("maps a range onto another and stops at its ends", () => {
  assert.equal(interpolate(90, [0, 180], [1, 0.55]), 0.775);
  assert.equal(interpolate(-20, [0, 180], [1, 0.55]), 1);
  assert.equal(interpolate(500, [0, 180], [1, 0.55]), 0.55);
});

test("walks through more than two stops", () => {
  assert.equal(interpolate(15, [0, 10, 20], [0, 100, 0]), 50);
});
