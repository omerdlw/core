import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { oklchToLinearSrgb } from "../../../src/modules/ambient/analysis/oklab.ts";
import { kmeans } from "../../../src/modules/ambient/analysis/quantize.ts";
import {
  AMBIENT_TONES,
  analyzeAmbientPixels,
  contrastRatio,
  findContentBounds,
  maxChroma,
  onColorFor,
  srgbToOklab,
  toneOf,
} from "../../../src/modules/ambient/index.ts";
import type { AmbientPixels } from "../../../src/modules/ambient/types.ts";
import {
  hueDistance,
  image,
  NAVY,
  ORANGE,
  type RGB,
  solid,
  TEAL,
} from "../../support/ambient.ts";

const parse = (css: string) => {
  const [l, c, h] = css.slice(6, -1).split(" ").map(Number);
  return { c, h, l };
};

const inGamut = ({ c, h, l }: { c: number; h: number; l: number }) =>
  oklchToLinearSrgb(l, c, h).every((v) => v >= -0.002 && v <= 1.002);

const RED: RGB = [210, 30, 40];

describe("ambient: colour math", () => {
  test("srgbToOklab spans black to white", () => {
    assert.ok(Math.abs(srgbToOklab(0, 0, 0)[0]) < 1e-6);
    assert.ok(Math.abs(srgbToOklab(255, 255, 255)[0] - 1) < 1e-3);
  });

  test("maxChroma follows the gamut: dark blues have room, dark yellows do not", () => {
    assert.ok(maxChroma(0.15, 264) > 2 * maxChroma(0.15, 100));
    assert.equal(maxChroma(0, 30), 0);
    assert.equal(maxChroma(1, 30), 0);
  });

  test("toneOf stays inside sRGB for every hue and lightness", () => {
    for (let h = 0; h < 360; h += 15) {
      for (const l of [0.1, 0.3, 0.5, 0.7, 0.95]) {
        assert.ok(inGamut(toneOf(h, l, 1)), `h ${h} l ${l}`);
      }
    }
  });

  test("onColorFor reaches the requested contrast on any background", () => {
    for (let h = 0; h < 360; h += 30) {
      for (const l of [0.1, 0.35, 0.55, 0.62, 0.75, 0.95]) {
        const background = toneOf(h, l, 0.8);
        const on = onColorFor(background, 4.5);
        assert.ok(contrastRatio(on, background) >= 4.5, `h ${h} l ${l}`);
      }
    }
    assert.ok(
      Math.abs(contrastRatio({ c: 0, h: 0, l: 1 }, { c: 0, h: 0, l: 0 }) - 21) <
        0.01,
    );
  });
});

describe("ambient: k-means", () => {
  test("separates distinct colours and is deterministic", () => {
    const points = new Float64Array([
      0.5, 0.2, 0, 0.51, 0.21, 0, 0.5, -0.2, 0, 0.49, -0.19, 0,
    ]);
    const weights = new Float64Array([1, 1, 1, 1]);
    const first = kmeans(points, weights, 2);
    const second = kmeans(points, weights, 2);
    assert.equal(first.k, 2);
    assert.equal(first.assignment[0], first.assignment[1]);
    assert.equal(first.assignment[2], first.assignment[3]);
    assert.notEqual(first.assignment[0], first.assignment[2]);
    assert.deepEqual([...first.assignment], [...second.assignment]);
  });

  test("never asks for more clusters than points", () => {
    const result = kmeans(
      new Float64Array([0.5, 0, 0]),
      new Float64Array([1]),
      6,
    );
    assert.equal(result.k, 1);
    assert.equal(kmeans(new Float64Array(), new Float64Array(), 3).k, 0);
  });
});

describe("ambient: analyzeAmbientPixels", () => {
  test("gives a page tone, presence, roles with ramps and regions", () => {
    const palette = analyzeAmbientPixels(solid(ORANGE));
    assert.match(palette.page, /^oklch\(/);
    assert.deepEqual(Object.keys(palette).sort(), [
      "ground",
      "neutral",
      "page",
      "pool",
      "presence",
      "regions",
      "roles",
    ]);
    assert.equal(palette.ground, "dark");
    assert.ok(palette.presence > 0.5, `presence ${palette.presence}`);
    assert.equal(palette.neutral, false);
    for (const role of ["dominant", "vibrant", "muted", "accent"] as const) {
      const swatch = palette.roles[role];
      assert.deepEqual(Object.keys(swatch.ramp).map(Number), [
        ...AMBIENT_TONES,
      ]);
      for (const tone of AMBIENT_TONES)
        assert.ok(inGamut(parse(swatch.ramp[tone])), `${role} ${tone}`);
      assert.ok(
        contrastRatio(parse(swatch.on), parse(swatch.color)) >= 4.5,
        role,
      );
    }
    for (const region of [
      "top",
      "bottom",
      "left",
      "right",
      "center",
    ] as const) {
      assert.ok(palette.regions[region].strength > 0.5, region);
    }
  });

  test("the same pixels always give the same palette", () => {
    const pixels = image(48, 32, (x, y) =>
      x < 24 ? ORANGE : y < 16 ? TEAL : NAVY,
    );
    assert.deepEqual(
      analyzeAmbientPixels(pixels),
      analyzeAmbientPixels(pixels),
    );
  });

  test("a dark page is a deep tone of the image, not near-black grey", () => {
    const palette = analyzeAmbientPixels(solid(NAVY));
    const shadow = parse(palette.page);
    assert.ok(shadow.l >= 0.13 && shadow.l <= 0.19, `L ${shadow.l}`);
    assert.ok(shadow.c >= 0.05, `C ${shadow.c}`);
    assert.ok(hueDistance(shadow.h, 264) < 15, `h ${shadow.h}`);
  });

  test("a dark page keeps a share of its shadow's own chroma", () => {
    const muted = parse(analyzeAmbientPixels(solid([60, 70, 100])).page);
    const vivid = parse(analyzeAmbientPixels(solid(NAVY)).page);
    assert.ok(hueDistance(muted.h, vivid.h) < 20, `h ${muted.h} ${vivid.h}`);
    assert.ok(muted.c < vivid.c * 0.6, `C ${muted.c} vs ${vivid.c}`);
  });

  test("a frame that is mostly one colour lights the page in that colour", () => {
    const pixels = image(60, 40, (_x, y) =>
      y > 30 ? [70, 30, 8] : [235, 200, 40],
    );
    const palette = analyzeAmbientPixels(pixels);
    const page = parse(palette.page);
    assert.ok(
      hueDistance(page.h, palette.roles.dominant.h) <= 30,
      `page ${page.h} dominant ${palette.roles.dominant.h}`,
    );
  });

  test("shadows of another hue do not take the page from the picture", () => {
    // Gold under a third of the frame, red-brown shadows, the rest black.
    const palette = analyzeAmbientPixels(
      image(100, 100, (x) =>
        x < 30 ? [230, 180, 70] : x < 55 ? [80, 22, 14] : [6, 6, 6],
      ),
    );
    const page = parse(palette.page);
    assert.ok(
      hueDistance(page.h, palette.roles.dominant.h) <= 30,
      `page ${page.h} dominant ${palette.roles.dominant.h}`,
    );
  });

  test("on a dark page the accent is a second colour, apart from the page", () => {
    const pixels = image(60, 40, (x, y) =>
      y > 28 ? [12, 20, 60] : x < 44 ? NAVY : ORANGE,
    );
    const palette = analyzeAmbientPixels(pixels);
    const page = parse(palette.page);
    assert.ok(palette.roles.accent.fromImage);
    assert.ok(
      hueDistance(palette.roles.accent.h, page.h) >= 40,
      `accent ${palette.roles.accent.h} page ${page.h}`,
    );
  });

  describe("on a light ground", () => {
    const light = (pixels: AmbientPixels) =>
      analyzeAmbientPixels(pixels, { ground: "light" });

    test("the page is paper in the image's mood, not its shadows", () => {
      const pixels = image(60, 40, (x, y) =>
        y > 30 ? [10, 45, 50] : x < 50 ? ORANGE : TEAL,
      );
      const palette = light(pixels);
      const page = parse(palette.page);
      assert.equal(palette.ground, "light");
      assert.ok(page.l >= 0.9 && page.l <= 0.965, `L ${page.l}`);
      assert.ok(page.c > 0.008 && page.c <= 0.05, `C ${page.c}`);
      assert.ok(
        hueDistance(page.h, palette.roles.dominant.h) < 15,
        `h ${page.h}`,
      );
      assert.ok(inGamut(page));
    });

    test("a violet image turns the paper lilac; a yellow one stays near white", () => {
      const violet = parse(light(solid([110, 70, 200])).page);
      const yellow = parse(light(solid([235, 210, 60])).page);
      assert.ok(violet.c >= 0.035, `violet C ${violet.c}`);
      assert.ok(violet.l >= 0.9 && violet.l < 0.95, `violet L ${violet.l}`);
      assert.ok(yellow.l >= 0.945, `yellow L ${yellow.l}`);
      assert.ok(inGamut(violet) && inGamut(yellow));
    });

    test("a grey image gives a grey page", () => {
      const palette = light(solid([128, 128, 128]));
      assert.equal(parse(palette.page).c, 0);
      assert.equal(palette.presence, 0);
    });

    test("every role reads on the page", () => {
      for (const rgb of [ORANGE, TEAL, NAVY, RED, [240, 220, 60] as RGB]) {
        const palette = light(image(60, 40, (x) => (x < 34 ? rgb : TEAL)));
        const page = parse(palette.page);
        for (const [role, swatch] of Object.entries(palette.roles)) {
          assert.ok(
            contrastRatio(swatch, page) >= 4.5,
            `${rgb.join(",")} ${role} ${contrastRatio(swatch, page).toFixed(2)}`,
          );
        }
      }
    });

    test("region glows are pale, the same hue as on a dark ground", () => {
      const pixels = image(60, 40, (x) => (x < 30 ? TEAL : ORANGE));
      const palette = light(pixels);
      const dark = analyzeAmbientPixels(pixels);
      for (const region of ["left", "right"] as const) {
        const glow = palette.regions[region];
        assert.ok(glow.l >= 0.8 && glow.l <= 0.9, `${region} L ${glow.l}`);
        assert.ok(glow.c > 0.03, `${region} C ${glow.c}`);
        assert.ok(hueDistance(glow.h, dark.regions[region].h) < 1);
        assert.ok(inGamut(glow), region);
      }
    });

    test("ramps are the same on both grounds' scales", () => {
      const palette = light(solid(TEAL));
      for (const tone of AMBIENT_TONES)
        assert.ok(inGamut(parse(palette.roles.accent.ramp[tone])), `${tone}`);
    });
  });

  test("a two-tone image keeps both hues: dominant and a distinct accent", () => {
    const palette = analyzeAmbientPixels(
      image(60, 40, (x) => (x < 34 ? TEAL : ORANGE)),
    );
    const { accent, dominant } = palette.roles;
    assert.ok(hueDistance(accent.h, dominant.h) >= 40);
    assert.equal(accent.fromImage, true);
  });

  test("a one-hue image marks its accent as derived", () => {
    const palette = analyzeAmbientPixels(solid(ORANGE));
    assert.equal(palette.roles.accent.fromImage, false);
  });

  test("a grey image stays grey: no hue is invented", () => {
    const palette = analyzeAmbientPixels(
      image(30, 30, (x) =>
        x < 10 ? [20, 20, 20] : x < 20 ? [128, 128, 128] : [235, 235, 235],
      ),
    );
    assert.equal(palette.neutral, true);
    assert.equal(parse(palette.page).c, 0);
    assert.equal(palette.presence, 0);
    for (const swatch of Object.values(palette.roles))
      assert.equal(swatch.c, 0);
    for (const region of Object.values(palette.regions))
      assert.equal(region.strength, 0);
  });

  test("a vivid detail on a grey image becomes the accent, vibrant stays grey", () => {
    const palette = analyzeAmbientPixels(
      image(50, 50, (x, y) =>
        x >= 22 && x < 27 && y >= 40 && y < 45 ? RED : [70, 70, 70],
      ),
    );
    assert.equal(palette.neutral, true);
    assert.equal(palette.roles.vibrant.c, 0);
    assert.equal(palette.roles.accent.fromImage, true);
    assert.ok(hueDistance(palette.roles.accent.h, 25) < 25);
    assert.ok(palette.roles.accent.c > 0.04);
  });

  test("a fully transparent image is neutral and does not throw", () => {
    const palette = analyzeAmbientPixels({
      data: new Uint8ClampedArray(64),
      height: 4,
      width: 4,
    });
    assert.equal(palette.neutral, true);
  });

  test("regions follow the layout", () => {
    const palette = analyzeAmbientPixels(
      image(60, 40, (x) => (x < 30 ? RED : NAVY)),
    );
    assert.ok(
      hueDistance(palette.regions.left.h, 25) < 25,
      `left ${palette.regions.left.h}`,
    );
    assert.ok(
      hueDistance(palette.regions.right.h, 264) < 25,
      `right ${palette.regions.right.h}`,
    );
  });

  test("letterbox bars are cut before sampling", () => {
    const pixels = image(64, 48, (_, y) =>
      y < 8 || y >= 40 ? [2, 2, 2] : TEAL,
    );
    assert.deepEqual(findContentBounds(pixels), {
      bottom: 40,
      left: 0,
      right: 64,
      top: 8,
    });
    const palette = analyzeAmbientPixels(pixels);
    assert.ok(palette.regions.top.strength > 0.5);
    assert.ok(palette.regions.bottom.strength > 0.5);
    const off = analyzeAmbientPixels(pixels, { letterbox: false });
    assert.equal(off.regions.top.strength < palette.regions.top.strength, true);
  });

  test("a dark image with a black area is not mistaken for letterbox in the middle", () => {
    const pixels = image(40, 40, (_, y) =>
      y >= 15 && y < 25 ? [2, 2, 2] : ORANGE,
    );
    assert.deepEqual(findContentBounds(pixels), {
      bottom: 40,
      left: 0,
      right: 40,
      top: 0,
    });
  });

  test("a pale face stays a pale warm tone, not a loud orange", () => {
    const palette = analyzeAmbientPixels(solid([224, 172, 140]));
    const source = 0.075;
    assert.ok(
      palette.roles.dominant.c <= source * 1.15,
      `dominant C ${palette.roles.dominant.c}`,
    );
    for (const region of Object.values(palette.regions)) {
      assert.ok(region.c <= source * 1.15, `region C ${region.c}`);
    }
  });

  test("pale tones, warm or cool, keep about their own chroma", () => {
    for (const rgb of [
      [200, 160, 130],
      [220, 180, 150],
      [130, 170, 190],
      [140, 170, 150],
    ] as RGB[]) {
      const [, a, b] = srgbToOklab(...rgb);
      const source = Math.hypot(a, b);
      const { c } = analyzeAmbientPixels(solid(rgb)).regions.center;
      assert.ok(
        c <= source * 1.25,
        `${String(rgb)}: C ${source.toFixed(3)} became ${c}`,
      );
    }
  });

  test("a vivid colour keeps its chroma", () => {
    const red = parse(analyzeAmbientPixels(solid(RED)).roles.vibrant.color);
    assert.ok(red.c >= 0.14, `vibrant C ${red.c}`);
    assert.ok(hueDistance(red.h, 27) < 15);
  });

  test("a region shows its own pixels, not the colour of a cluster it shares", () => {
    const pixels = image(90, 30, (x) =>
      x < 30 ? RED : x < 60 ? NAVY : ORANGE,
    );
    const { regions } = analyzeAmbientPixels(pixels, { clusters: 2 });
    assert.ok(
      regions.right.h - regions.left.h > 15,
      `left ${regions.left.h} right ${regions.right.h}`,
    );
    assert.ok(hueDistance(regions.left.h, 27) < 12, `left ${regions.left.h}`);
  });
});
