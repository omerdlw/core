import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  isEditableDockTarget,
  isInteractiveTarget,
  shouldRestoreDockFocus,
} from "../../../../src/modules/dock/stack/focus.ts";

describe("dock utils: focus and targets", () => {
  test("interactive and editable targets are recognised through closest()", () => {
    const button = document.createElement("button");
    const inner = document.createElement("span");
    button.appendChild(inner);
    const input = document.createElement("input");
    const div = document.createElement("div");

    assert.equal(isInteractiveTarget(inner), true);
    assert.equal(isInteractiveTarget(div), false);
    assert.equal(isEditableDockTarget(input), true);
    assert.equal(isEditableDockTarget(button), false);
    assert.equal(isInteractiveTarget(null), false);
  });

  test("focus is restored unless the navigation was blocked for a known reason", () => {
    assert.equal(shouldRestoreDockFocus(null), true);
    assert.equal(shouldRestoreDockFocus({}), true);
    assert.equal(
      shouldRestoreDockFocus({ blockedReason: "something-else" }),
      true,
    );
  });
});
