import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { resolveDockActionClass } from "../../../src/modules/dock/theme.ts";

describe("dock utils: action classes", () => {
  const slots: any = {
    action: "act",
    actionActive: "on",
    actionMuted: "off",
    actionSurface: "surf",
  };
  const join = (...parts: any[]) => parts.filter(Boolean).join(" ");

  test("a bare button takes the active or muted tone", () => {
    assert.equal(
      resolveDockActionClass(slots, { button: "btn", cn: join }),
      "btn off",
    );
    assert.equal(
      resolveDockActionClass(slots, {
        button: "btn",
        cn: join,
        isActive: true,
      }),
      "btn on",
    );
  });

  test("a named tone wins, unknown tones fall back to the surface", () => {
    assert.equal(
      resolveDockActionClass(slots, {
        button: "btn",
        cn: join,
        tone: "active",
      }),
      "btn on",
    );
    assert.equal(
      resolveDockActionClass(slots, { button: "btn", cn: join, tone: "weird" }),
      "btn surf",
    );
  });

  test("with a class name the state class, base and element class are combined", () => {
    assert.equal(
      resolveDockActionClass(slots, {
        className: "mine",
        cn: join,
        isActive: true,
      }),
      "on act mine",
    );
    assert.equal(
      resolveDockActionClass(slots, {
        base: "",
        className: "mine",
        cn: join,
        variant: "v",
      }),
      "v mine",
    );
  });
});
