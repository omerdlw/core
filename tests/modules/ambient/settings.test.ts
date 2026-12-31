import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  analyzeAmbientPixels,
  configureAmbient,
  getAmbientSettings,
  normalizeColorMap,
  resolveAmbientVarMap,
} from "../../../src/modules/ambient/index.ts";
import { resolveProxyUrl } from "../../../src/modules/ambient/settings.ts";
import { image, ORANGE, TEAL } from "../../support/ambient.ts";

describe("ambient: settings", () => {
  test("configureAmbient merges and restores", () => {
    const before = getAmbientSettings();
    const restore = configureAmbient({
      analysis: { clusters: 6, ground: "light" },
      cssVars: { page: "--bg" },
      proxy: null,
      strategy: "main",
    });
    const during = getAmbientSettings();
    assert.equal(during.analysis.clusters, 6);
    assert.equal(during.analysis.sampleSize, before.analysis.sampleSize);
    assert.equal(during.analysis.ground, "light");
    assert.equal(during.cssVars.page, "--bg");
    assert.equal(during.cssVars.role, "--ambient-{role}");
    assert.equal(during.proxy, null);
    assert.equal(during.strategy, "main");
    restore();
    assert.equal(getAmbientSettings(), before);
  });

  test("resolveProxyUrl handles prefixes, templates, functions and opt-out", () => {
    const src = "https://cdn.example/a b.jpg";
    assert.equal(
      resolveProxyUrl("/p?url=", src),
      "/p?url=https%3A%2F%2Fcdn.example%2Fa%20b.jpg",
    );
    assert.equal(
      resolveProxyUrl("/img/{url}/raw", src),
      "/img/https%3A%2F%2Fcdn.example%2Fa%20b.jpg/raw",
    );
    assert.equal(
      resolveProxyUrl((s) => `/x?u=${s.length}`, src),
      "/x?u=27",
    );
    assert.equal(resolveProxyUrl(null, src), null);
    assert.equal(resolveProxyUrl("/p?url=", "/local.jpg"), null);
  });
});

describe("ambient: CSS variables", () => {
  const palette = analyzeAmbientPixels(
    image(60, 40, (x) => (x < 34 ? TEAL : ORANGE)),
  );

  test("a palette writes page, presence, roles, on colours, ramps and regions, all under --ambient-", () => {
    const vars = resolveAmbientVarMap({ image: "/a.jpg", palette });
    assert.ok(Object.keys(vars).every((name) => name.startsWith("--ambient-")));
    assert.equal(vars["--ambient-page"], palette.page);
    assert.equal(vars["--ambient-presence"], String(palette.presence));
    assert.equal(vars["--ambient-dominant"], palette.roles.dominant.color);
    assert.equal(vars["--ambient-on-accent"], palette.roles.accent.on);
    assert.equal(vars["--ambient-vibrant-20"], palette.roles.vibrant.ramp[20]);
    assert.equal(vars["--ambient-left"], palette.regions.left.color);
  });

  test("names, tones and groups are configurable", () => {
    const vars = resolveAmbientVarMap({
      cssVars: {
        page: "--page",
        region: null,
        tone: "--{role}{tone}",
        tones: [10, 90],
      },
      image: "/a.jpg",
      palette,
    });
    assert.equal(vars["--page"], palette.page);
    assert.equal(vars["--ambient-page"], undefined);
    assert.equal(vars["--dominant10"], palette.roles.dominant.ramp[10]);
    assert.equal(vars["--dominant20"], undefined);
    assert.equal(vars["--ambient-left"], undefined);

    const none = resolveAmbientVarMap({
      cssVars: { tones: false },
      image: "/a.jpg",
      palette,
    });
    assert.equal(
      Object.keys(none).some((name) => /-\d+$/.test(name)),
      false,
    );
  });

  test("explicit colors are custom properties; a bare name gets --color-", () => {
    const mapped = normalizeColorMap({
      "--accent-main": "#f00",
      brand: "#00f",
      empty: "",
    });
    assert.deepEqual(mapped, {
      "--accent-main": "#f00",
      "--color-brand": "#00f",
    });
  });

  test("no palette writes nothing", () => {
    assert.deepEqual(
      resolveAmbientVarMap({ image: "/a.jpg", palette: null }),
      {},
    );
  });
});
