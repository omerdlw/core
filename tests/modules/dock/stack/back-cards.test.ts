import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  getBackCardPose,
  getTargetItemWidth,
} from "../../../../src/modules/dock/stack/layout.ts";
import type { DockItem } from "../../../../src/modules/dock/types/index.ts";
import { dockMotion } from "../../../support/motion/dock.ts";

const stacking = dockMotion.deck.stacking;
const top = (position: number, expanded: boolean) =>
  getBackCardPose({ expanded, position, stacking }).y;

describe("dock back cards", () => {
  test("stand at even steps from the dock's top edge", () => {
    const { offsetY } = stacking.expanded;
    assert.deepEqual(
      [1, 2, 3].map((position) => top(position, true)),
      [offsetY, 2 * offsetY, 3 * offsetY],
    );
    assert.equal(top(2, false), 2 * stacking.collapsed.offsetY);
  });

  test("fade and shrink with depth only while the stack is closed", () => {
    const closed = getBackCardPose({ expanded: false, position: 2, stacking });
    assert.equal(closed.scale, stacking.collapsed.scale ** 2);
    assert.ok(closed.opacity < 1);
    const open = getBackCardPose({ expanded: true, position: 2, stacking });
    assert.deepEqual([open.opacity, open.scale], [1, 1]);
  });
});

describe("dock width while a surface closes", () => {
  test("a closing surface keeps its own width until it leaves", () => {
    const closing = {
      isSurface: true,
      restingWidth: 520,
      surfacePhase: "collapsing_body",
      width: 560,
    } as DockItem;
    assert.equal(getTargetItemWidth(closing), 560);
    assert.equal(
      getTargetItemWidth({ ...closing, surfacePhase: "restoring_header" }),
      560,
    );
  });
});
