import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { createGlide } from "../../../../src/modules/dock/stack/glide.ts";

const FRAME = 1 / 60;

describe("the dock's way to a new size", () => {
  test("is the move itself when it starts from rest", () => {
    const glide = createGlide({ from: 122, speed: 0, to: 298 });
    assert.equal(glide(-176, 0), 122);
    assert.equal(glide(-50, 0.3), 248);
    assert.equal(glide(0, 1), 298);
  });

  test("keeps its speed when it turns back halfway", () => {
    const speed = 720;
    const glide = createGlide({ from: 210, speed, to: 122 });
    assert.equal(glide(88, 0), 210);
    const step = glide(88, FRAME) - glide(88, 0);
    assert.ok(Math.abs(step - speed * FRAME) < 1.2);
    assert.equal(glide(0, 0.8), 122);
  });

  test("does not pass an end that came nearer", () => {
    const glide = createGlide({ from: 170, speed: 600, to: 178 });
    for (let time = 0; time < 1; time += FRAME) {
      assert.ok(glide(-8 * Math.max(0, 1 - time), time) <= 178);
    }
  });

  test("a wrong size taken back at once hardly shows", () => {
    // One frame after setting out the dock has no speed worth keeping.
    const glide = createGlide({ from: 121.9, speed: -6, to: 122 });
    for (let time = 0; time < 1; time += FRAME) {
      assert.ok(Math.abs(glide(0, time) - 122) < 0.5);
    }
  });
});
