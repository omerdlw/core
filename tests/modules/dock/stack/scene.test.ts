import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  deriveDockScene,
  DOCK_SCENE_KIND,
  getSceneDirection,
} from "../../../../src/modules/dock/stack/scene.ts";
import { isSameShellSize } from "../../../../src/modules/dock/stack/use-shell.ts";
import type {
  DockHudDescriptor,
  DockItem,
} from "../../../../src/modules/dock/types/index.ts";

const home = { name: "home", path: "/" } as DockItem;
const films = { name: "films", path: "/films" } as DockItem;
const hud = { id: "confirm", isActive: true } as DockHudDescriptor;

const base = {
  activeItem: home,
  dockItems: [home, films],
  expanded: false,
  hud: null,
  isCompact: false,
  isHudActive: false,
};

function surfaceItem(ids: string[], active = ids.at(-1)): DockItem {
  return {
    ...home,
    isSurface: true,
    surfaceId: active,
    surfaceStackEntries: ids.map((surfaceId) => ({ surfaceId })),
  } as DockItem;
}

describe("deriveDockScene", () => {
  test("a route shows one route layer keyed by its path", () => {
    const scene = deriveDockScene(base);
    assert.equal(scene.activeKind, DOCK_SCENE_KIND.ROUTE);
    assert.equal(scene.activeKey, "route:/");
    assert.equal(scene.layers.length, 1);
    assert.equal(scene.fitsContent, false);
    assert.deepEqual(scene.backCards, []);
  });

  test("stacked surfaces keep every entry mounted and mark the top one", () => {
    const scene = deriveDockScene({
      ...base,
      activeItem: surfaceItem(["notifications", "review"]),
    });
    assert.equal(scene.activeKind, DOCK_SCENE_KIND.SURFACE);
    assert.equal(scene.activeKey, "surface:review");
    assert.deepEqual(
      scene.layers.map((layer) => [layer.key, layer.isActive]),
      [
        ["surface:notifications", false],
        ["surface:review", true],
      ],
    );
    assert.equal(scene.surfaceDepth, 2);
    assert.equal(scene.fitsContent, true);
  });

  test("a HUD shows inside an open surface instead of replacing it", () => {
    const scene = deriveDockScene({
      ...base,
      activeItem: surfaceItem(["form"]),
      hud,
      isHudActive: false,
    });
    assert.equal(scene.activeKind, DOCK_SCENE_KIND.SURFACE);
    assert.equal(scene.surfaceHud, hud);
  });

  test("a HUD without a surface takes the card", () => {
    const scene = deriveDockScene({ ...base, hud, isHudActive: true });
    assert.equal(scene.activeKind, DOCK_SCENE_KIND.HUD);
    assert.equal(scene.activeKey, "hud:confirm");
    assert.equal(scene.surfaceHud, null);
  });

  test("status, loading and compact get their own layer kinds", () => {
    assert.equal(
      deriveDockScene({
        ...base,
        activeItem: { ...home, isStatus: true, title: "Offline" },
      }).activeKind,
      DOCK_SCENE_KIND.STATUS,
    );
    assert.equal(
      deriveDockScene({
        ...base,
        activeItem: { ...home, isLoading: true },
      }).activeKind,
      DOCK_SCENE_KIND.LOADING,
    );
    const compact = deriveDockScene({ ...base, isCompact: true });
    assert.equal(compact.activeKind, DOCK_SCENE_KIND.COMPACT);
    assert.equal(compact.fitsContent, true);
  });

  test("the expanded stack lists the other cards", () => {
    const expanded = deriveDockScene({ ...base, expanded: true });
    assert.deepEqual(
      expanded.backCards.map((card) => [card.item.path, card.position]),
      [["/films", 1]],
    );
  });

  test("a collapsed stack peeks up to the depth it is given", () => {
    const dockItems = [
      home,
      films,
      { ...films, path: "/a" },
      { ...films, path: "/b" },
    ];
    const positions = (input: Partial<typeof base>) =>
      deriveDockScene({
        ...base,
        dockItems,
        stackDepth: 3,
        ...input,
      }).backCards.map((card) => card.position);
    assert.deepEqual(positions({}), [1, 2]);
    assert.deepEqual(positions({ expanded: true }), [1, 2, 3]);
    assert.deepEqual(positions({ isCompact: true }), []);
    const surface = surfaceItem(["form"]);
    assert.deepEqual(positions({ activeItem: surface }), [1, 2]);
    assert.deepEqual(
      positions({ activeItem: surface, expanded: true }),
      [1, 2],
    );
  });
});

describe("getSceneDirection", () => {
  test("push is forward, pop is back, everything else is a crossfade", () => {
    assert.equal(getSceneDirection(null, { surfaceDepth: 1 }), 0);
    assert.equal(
      getSceneDirection({ surfaceDepth: 1 }, { surfaceDepth: 2 }),
      1,
    );
    assert.equal(
      getSceneDirection({ surfaceDepth: 2 }, { surfaceDepth: 1 }),
      -1,
    );
    assert.equal(
      getSceneDirection({ surfaceDepth: 0 }, { surfaceDepth: 0 }),
      0,
    );
  });
});

describe("isSameShellSize", () => {
  test("ignores sub-pixel noise and treats no size as different", () => {
    assert.equal(
      isSameShellSize(
        { height: 100, width: 520 },
        { height: 100.3, width: 520 },
      ),
      true,
    );
    assert.equal(
      isSameShellSize({ height: 100, width: 520 }, { height: 102, width: 520 }),
      false,
    );
    assert.equal(isSameShellSize(null, { height: 100, width: 520 }), false);
  });
});
