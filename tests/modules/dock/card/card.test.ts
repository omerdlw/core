import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

describe("surface card facing the page", () => {
  const Panel = () => null;

  test("the card shows the surface only between the page's leaving and return", async () => {
    const { isSurfaceLayerShown } =
      await import("../../../../src/modules/dock/card/model.ts");
    const { DOCK_SURFACE_PHASE } =
      await import("../../../../src/modules/dock/constants.ts");
    const shows = (surfacePhase: string) =>
      isSurfaceLayerShown({ isSurface: true, surfacePhase });

    assert.equal(shows(DOCK_SURFACE_PHASE.DISMISSING_ACTION), false);
    assert.equal(shows(DOCK_SURFACE_PHASE.EXPANDING_BODY), true);
    assert.equal(shows(DOCK_SURFACE_PHASE.OPEN), true);
    assert.equal(shows(DOCK_SURFACE_PHASE.CLOSING_ANTICIPATION), true);
    assert.equal(shows(DOCK_SURFACE_PHASE.COLLAPSING_BODY), false);
    assert.equal(shows(DOCK_SURFACE_PHASE.RESTORING_HEADER), false);
    assert.equal(isSurfaceLayerShown({ isSurface: false }), false);
    assert.equal(isSurfaceLayerShown(null), false);
  });

  test("a surface keeps the page's action for the phases it faces the page", async () => {
    const { applySurfaceToDockItem } =
      await import("../../../../src/modules/dock/surface/view-model.ts");
    const action = { label: "Where to watch?" };
    const item: any = applySurfaceToDockItem(
      { action, name: "movie", path: "/movie/1" } as any,
      { component: Panel, id: "providers", showAction: false } as any,
    );

    assert.equal(item.isSurface, true);
    assert.equal(item.action, null);
    assert.equal(item.restingAction, action);
  });
});

describe("dock cards: front card", () => {
  test("the front card keeps one key across pages", async () => {
    const { createDockCardProps } =
      await import("../../../../src/modules/dock/stack/cards.ts");
    const noop = () => {};
    const keysFor = (front: string) =>
      createDockCardProps({
        activeItem: null,
        clearHoverState: noop,
        clearHud: null,
        contextActions: [],
        dockItems: [{ path: front }, { path: "/" }],
        expanded: false,
        handleContentHeightChange: noop,
        hud: null,
        isExtensionsVisible: false,
        isHudActive: false,
        isStackHovered: false,
        isStatusActive: false,
        navigate: noop,
        setExpanded: noop,
        setFocusedIndex: noop,
        setIsHovered: noop,
        setIsStackHovered: noop,
        statusStyle: null,
      })
        .filter((card) => card.isTop)
        .map((card) => card.key);
    assert.deepEqual(keysFor("/movie/1"), keysFor("/person/2"));
  });
});
