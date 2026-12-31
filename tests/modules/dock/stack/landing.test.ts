import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { landOnPixel } from "../../../../src/modules/dock/stack/landing.ts";

const FRAME = 1 / 60;

function framesOf(
  ease: (progress: number) => number,
  duration: number,
  distance: number,
) {
  const count = Math.ceil(duration / FRAME);
  const values: number[] = [];
  for (let index = 1; index <= count; index += 1) {
    values.push(ease(Math.min(1, (index * FRAME) / duration)) * distance);
  }
  return values;
}

describe("dock shell landing", () => {
  test("keeps every frame at least one device pixel until it lands", () => {
    const duration = 0.8;
    const distance = 90;
    const ratio = 2;
    const landed = landOnPixel(
      { duration, ease: [0.22, 1, 0.36, 1] },
      distance,
      ratio,
    ) as { ease: (progress: number) => number };
    const values = framesOf(landed.ease, duration, distance);
    const landing = values.indexOf(distance);
    assert.ok(landing > 0);
    let previous = 0;
    for (const value of values.slice(0, landing)) {
      assert.ok(value - previous >= 1 / ratio - 1e-6);
      previous = value;
    }
    assert.equal(values.at(-1), distance);
  });

  test("leaves a move without distance untouched", () => {
    const duration = 0.8;
    const plain = landOnPixel({ duration, ease: "linear" }, 0, 2);
    assert.deepEqual(plain, { duration, ease: "linear" });
  });

  test("leaves springs untouched", () => {
    const spring = { duration: 0.72, bounce: 0 };
    assert.equal(landOnPixel(spring, 90, 2), spring);
  });

  test("is monotonic and starts at rest", () => {
    const landed = landOnPixel(
      { duration: 0.6, ease: [0.4, 0, 0.2, 1] },
      24,
      2,
    ) as { ease: (progress: number) => number };
    let previous = landed.ease(0);
    assert.equal(previous, 0);
    for (let index = 1; index <= 200; index += 1) {
      const value = landed.ease(index / 200);
      assert.ok(value >= previous);
      previous = value;
    }
    assert.equal(previous, 1);
  });
});
