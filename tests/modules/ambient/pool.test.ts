import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  analyzeAmbientPixels,
  pickAmbientPalette,
} from "../../../src/modules/ambient/index.ts";
import {
  hueDistance,
  image,
  ORANGE,
  type RGB,
  solid,
  TEAL,
} from "../../support/ambient.ts";

const BROWN: RGB = [110, 70, 45];
const VIOLET: RGB = [130, 70, 200];

/** Columns of colour, each as wide as its share of a hundred. */
const stripes = (...parts: [RGB, number][]) =>
  image(100, 60, (x) => {
    let edge = 0;
    for (const [rgb, width] of parts) {
      edge += width;
      if (x < edge) return rgb;
    }
    return parts[0][0];
  });

const hueOf = (rgb: RGB) =>
  analyzeAmbientPixels(solid(rgb), { letterbox: false }).pool[0].h;

const parse = (css: string) => {
  const [l, c, h] = css.slice(6, -1).split(" ").map(Number);
  return { c, h, l };
};

const picks = (palette: ReturnType<typeof analyzeAmbientPixels>) =>
  Array.from({ length: 200 }, (_, i) => pickAmbientPalette(palette, i / 200));

describe("ambient: colour pool", () => {
  const mixed = stripes([BROWN, 88], [TEAL, 6], [VIOLET, 6]);

  test("holds every family of the picture, small patches too", () => {
    const { pool } = analyzeAmbientPixels(mixed, { letterbox: false });
    for (const rgb of [BROWN, TEAL, VIOLET]) {
      assert.ok(
        pool.some((entry) => hueDistance(entry.h, hueOf(rgb)) < 15),
        `missing ${rgb.join()}`,
      );
    }
    assert.equal(pool.length, 3);
  });

  test("never picks brown while the picture has another colour", () => {
    const palette = analyzeAmbientPixels(mixed, { letterbox: false });
    for (const picked of picks(palette)) {
      const { h } = parse(picked.roles.vibrant.color);
      assert.ok(hueDistance(h, hueOf(BROWN)) > 30, `picked ${h}`);
    }
  });

  test("keeps brown for a picture that is nothing else", () => {
    const palette = analyzeAmbientPixels(solid(BROWN), { letterbox: false });
    const { h } = parse(pickAmbientPalette(palette, 0.5).roles.vibrant.color);
    assert.ok(hueDistance(h, hueOf(BROWN)) < 15);
  });

  test("every seed reaches a colour of the picture, page and all", () => {
    const palette = analyzeAmbientPixels(
      stripes([ORANGE, 70], [TEAL, 15], [VIOLET, 15]),
      { letterbox: false },
    );
    const seen = new Set<number>();
    for (const picked of picks(palette)) {
      const vibrant = parse(picked.roles.vibrant.color);
      assert.ok(hueDistance(parse(picked.page).h, vibrant.h) < 2);
      seen.add(Math.round(vibrant.h));
    }
    assert.equal(seen.size, 3);
    assert.deepEqual(
      pickAmbientPalette(palette, 0.4),
      pickAmbientPalette(palette, 0.4),
    );
  });

  test("opens with a cool colour ahead of a wider warm one", () => {
    const palette = analyzeAmbientPixels(stripes([ORANGE, 80], [TEAL, 20]), {
      letterbox: false,
    });
    assert.ok(
      hueDistance(parse(palette.roles.vibrant.color).h, hueOf(TEAL)) < 15,
    );
  });

  test("a grey picture has no pool and picking changes nothing", () => {
    const palette = analyzeAmbientPixels(solid([120, 120, 120]));
    assert.deepEqual(palette.pool, []);
    assert.equal(pickAmbientPalette(palette, 0.7), palette);
  });
});

describe("ambient: pale colours", () => {
  const SAND: RGB = [222, 212, 188];
  const SILVER: RGB = [158, 158, 158];
  const beach = stripes([SAND, 45], [SILVER, 30], [BROWN, 25]);

  test("takes the pale sand and the grey of a picture, not only its brown", () => {
    const palette = analyzeAmbientPixels(beach, { letterbox: false });
    const chromas = new Set<number>();
    const hues: number[] = [];
    for (const picked of picks(palette)) {
      const { c, h } = parse(picked.roles.vibrant.color);
      chromas.add(c === 0 ? 0 : 1);
      if (c > 0) hues.push(h);
    }
    assert.equal(chromas.size, 2, "both sand and silver come up");
    assert.ok(
      hues.every((h) => h > 70 && h < 110),
      `brown picked: ${hues.join()}`,
    );
  });

  test("leaves a pale colour as pale as it was", () => {
    const palette = analyzeAmbientPixels(solid(SAND), { letterbox: false });
    const { c } = parse(palette.roles.vibrant.color);
    assert.ok(c > 0.02 && c <= 0.08, `chroma ${c}`);
  });
});

describe("ambient: picking", () => {
  test("gives a small patch the same chance as the colour that fills", () => {
    const palette = analyzeAmbientPixels(
      stripes([VIOLET, 90], [ORANGE, 5], [TEAL, 5]),
      { letterbox: false },
    );
    const seen = new Map<number, number>();
    for (const picked of picks(palette)) {
      const hue = Math.round(parse(picked.roles.vibrant.color).h);
      seen.set(hue, (seen.get(hue) ?? 0) + 1);
    }
    assert.equal(seen.size, 3);
    for (const count of seen.values()) assert.ok(count >= 66, `${count}`);
  });
});
