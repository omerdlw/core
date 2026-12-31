import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";

import { publishDockHeightCssVar } from "../../../../src/modules/dock/stack/layout.ts";

describe("publishDockHeightCssVar", () => {
  afterEach(() => {
    document.documentElement.style.removeProperty("--dock-h");
    document.documentElement.style.removeProperty("--shelf");
  });

  test("writes --dock-h on <html> by default", () => {
    publishDockHeightCssVar(95.6);
    assert.equal(
      document.documentElement.style.getPropertyValue("--dock-h"),
      "96px",
    );
  });

  test("writes the theme's variable instead, or none for false", () => {
    publishDockHeightCssVar(80, "--shelf");
    assert.equal(
      document.documentElement.style.getPropertyValue("--shelf"),
      "80px",
    );
    publishDockHeightCssVar(80, false);
    assert.equal(
      document.documentElement.style.getPropertyValue("--dock-h"),
      "",
    );
  });
});
