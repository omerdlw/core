import assert from "node:assert/strict";
import { describe, test } from "node:test";

import { resolveSurfaceHud } from "../../../../src/modules/dock/card/model.ts";
import { DOCK_SURFACE_PHASE } from "../../../../src/modules/dock/constants.ts";
import type { DockHudDescriptor } from "../../../../src/modules/dock/types/index.ts";

const hud = { id: "confirm:1", isActive: true } as DockHudDescriptor;
const openSurface = { isSurface: true, surfacePhase: DOCK_SURFACE_PHASE.OPEN };

describe("resolveSurfaceHud", () => {
  test("an open surface on the front card shows the active HUD", () => {
    assert.equal(
      resolveSurfaceHud({ hud, isTop: true, item: openSurface }),
      hud,
    );
  });

  test("a surface that is opening or closing waits for the HUD", () => {
    for (const surfacePhase of [
      DOCK_SURFACE_PHASE.DISMISSING_ACTION,
      DOCK_SURFACE_PHASE.EXPANDING_BODY,
      DOCK_SURFACE_PHASE.CLOSING_ANTICIPATION,
      DOCK_SURFACE_PHASE.COLLAPSING_BODY,
    ]) {
      assert.equal(
        resolveSurfaceHud({
          hud,
          isTop: true,
          item: { isSurface: true, surfacePhase },
        }),
        null,
      );
    }
  });

  test("back cards, route cards and inactive HUDs show nothing", () => {
    assert.equal(
      resolveSurfaceHud({ hud, isTop: false, item: openSurface }),
      null,
    );
    assert.equal(
      resolveSurfaceHud({ hud, isTop: true, item: { isSurface: false } }),
      null,
    );
    assert.equal(
      resolveSurfaceHud({
        hud: { ...hud, isActive: false },
        isTop: true,
        item: openSurface,
      }),
      null,
    );
    assert.equal(
      resolveSurfaceHud({ hud: null, isTop: true, item: openSurface }),
      null,
    );
  });
});
