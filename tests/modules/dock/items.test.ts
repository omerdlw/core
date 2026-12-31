import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createElement as h } from "react";

import {
  DOCK_ATTENTION_KIND,
  DOCK_PENDING_ROUTE_HOLD_MS,
} from "../../../src/modules/dock/constants.ts";
import {
  buildDockItems,
  isNotFoundItem,
  resolveBaseActiveItemMatch,
  selectPendingRouteItem,
} from "../../../src/modules/dock/items/build.ts";
import {
  resolveActiveItem,
  usePendingRouteHold,
} from "../../../src/modules/dock/items/display.ts";
import {
  findDockItemIndex,
  getItemKey,
  removeAncestorDuplicates,
  removeInactiveLoadingItems,
  reorderItemsWithActiveFirst,
  replaceActiveItem,
  resolveActiveIndex,
  resolveDockHeaderKey,
} from "../../../src/modules/dock/items/pipeline.ts";
import {
  getItemMeasurementKey,
  getRouteMeasurementKey,
  useDockLayout,
} from "../../../src/modules/dock/stack/layout.ts";
import { createOverlayStatus } from "../../../src/modules/dock/status/model.tsx";
import { expectConsole } from "../../support/console.ts";
import { createRoot } from "../../support/router.ts";

expectConsole(/^\[Dock item policy\]/);

describe("dock utils: item identity and keys", () => {
  test("getItemKey prefers id, then path, name and type", () => {
    assert.equal(getItemKey({ id: "a", path: "/p" }), "dock-card:a");
    assert.equal(getItemKey({ path: "/p" }), "dock-card:/p");
    assert.equal(getItemKey({ name: "n" }), "dock-card:n");
    assert.equal(getItemKey(null, 4), "dock-card:slot-4");
  });

  test("measurement keys describe the visual state", () => {
    assert.equal(
      getItemMeasurementKey({ expanded: true, link: { path: "/a" } }),
      "/a:standard:expanded",
    );
    assert.equal(
      getItemMeasurementKey({
        expanded: false,
        link: { isLoading: true, path: "/a" },
      }),
      "/a:loading:collapsed",
    );
    assert.equal(
      getItemMeasurementKey({
        expanded: false,
        link: { isSurface: true, path: "/a", surfacePhase: "closing" },
      }),
      "/a:surface-closing:collapsed",
    );
    assert.equal(
      getItemMeasurementKey({
        expanded: true,
        isHud: true,
        link: { name: "hud" },
      }),
      "hud:hud:expanded",
    );
    assert.equal(getRouteMeasurementKey("/a", "k"), "/a:k");
    assert.equal(getRouteMeasurementKey(null, "k"), ":k");
  });

  test("the header key changes with anything visible in the header", () => {
    const base = { name: "home", path: "/", title: "Home" } as any;
    const key = resolveDockHeaderKey({ link: base });

    assert.notEqual(
      key,
      resolveDockHeaderKey({ link: { ...base, title: "Start" } }),
    );
    assert.notEqual(
      key,
      resolveDockHeaderKey({ description: "d", link: base }),
    );
    assert.notEqual(
      key,
      resolveDockHeaderKey({ link: base, showVideoIcon: true }),
    );
    assert.notEqual(
      key,
      resolveDockHeaderKey({
        link: { ...base, isStatus: true, statusType: "API_ERROR" },
      }),
    );
  });

  test("the header key ignores the page behind an identical header", () => {
    const show = { name: "show", path: "/tv/1", title: "Show" } as any;
    assert.equal(
      resolveDockHeaderKey({ link: show }),
      resolveDockHeaderKey({ link: { ...show, path: "/tv/1/season/1" } }),
    );
  });
});

describe("dock utils: item lists", () => {
  const items: any[] = [
    { name: "home", path: "/" },
    { name: "account", path: "/account" },
    { name: "settings", path: "/account/settings", targetPath: "/s" },
  ];

  test("findDockItemIndex prefers a selected data source, then the active item, then the path", () => {
    assert.equal(
      findDockItemIndex(
        [...items, { isDataSource: true, isSelected: true }],
        null,
        "/",
      ),
      3,
    );
    assert.equal(findDockItemIndex(items, items[1], "/"), 1);
    assert.equal(findDockItemIndex(items, null, "/account/settings/"), 2);
    assert.equal(findDockItemIndex(items, null, "/s"), 2);
    assert.equal(findDockItemIndex(items, null, "/missing"), -1);
  });

  test("resolveActiveIndex never goes negative", () => {
    assert.equal(
      resolveActiveIndex({
        activeItem: null,
        dockItems: items,
        pathname: "/missing",
      }),
      0,
    );
    assert.equal(
      resolveActiveIndex({
        activeItem: null,
        dockItems: items,
        pathname: "/account",
      }),
      1,
    );
  });

  test("ancestors of the active page are removed unless they ask to stay", () => {
    const stack: any[] = [
      { path: "/account/settings" },
      { path: "/account" },
      { path: "/" },
      { keepWhenDescendant: true, path: "/account" },
      {
        keepWhenDescendant: (active: string) => active.endsWith("settings"),
        path: "/account",
      },
      { path: "/other" },
    ];

    const kept = removeAncestorDuplicates(stack).map((item) => item.path);

    assert.deepEqual(kept, [
      "/account/settings",
      "/",
      "/account",
      "/account",
      "/other",
    ]);
    assert.equal(removeAncestorDuplicates([{ path: "/a" }]).length, 1);
  });

  test("a throwing keepWhenDescendant policy removes the ancestor", () => {
    const kept = removeAncestorDuplicates([
      { path: "/a/b" },
      {
        keepWhenDescendant: () => {
          throw new Error("x");
        },
        path: "/a",
      },
    ]);

    assert.equal(kept.length, 1);
  });

  test("replaceActiveItem swaps one entry without mutating the list", () => {
    const next = replaceActiveItem(items, 1, { name: "new" });

    assert.equal(next[1].name, "new");
    assert.equal(items[1].name, "account");
    assert.equal(replaceActiveItem(items, -1, { name: "x" }), items);
    assert.equal(replaceActiveItem(items, 1, null), items);
  });

  test("loading items other than the active one are dropped", () => {
    const list: any[] = [
      { isLoading: true, name: "a" },
      { isLoading: true, name: "b" },
      { name: "c" },
    ];

    assert.deepEqual(
      removeInactiveLoadingItems(list, list[1]).map((i) => i.name),
      ["b", "c"],
    );
  });

  test("the active item moves first and the home item sinks to the end", () => {
    const ordered = reorderItemsWithActiveFirst(items, 2).map((i) => i.name);

    assert.deepEqual(ordered, ["settings", "account", "home"]);
    assert.equal(reorderItemsWithActiveFirst(items, -1), items);
  });

  test("stackOrder places a card relative to the rest, below the default", () => {
    const list: any[] = [
      { name: "active", path: "/active" },
      { name: "other", path: "/other" },
      { name: "account", path: "/account", stackOrder: -1 },
      { name: "home", path: "/", stackOrder: -2 },
      { name: "last", path: "/last", stackOrder: 1 },
    ];

    assert.deepEqual(
      reorderItemsWithActiveFirst(list, 0).map((i) => i.name),
      ["active", "home", "account", "other", "last"],
    );
  });
});

describe("dock display", () => {
  const raw = (): any[] => [
    { description: "Start page", name: "home", path: "/", title: "Home" },
    { name: "account", path: "/account", title: "Account Settings" },
    { name: "settings", path: "/account/settings", title: "Settings" },
    {
      isNotFound: true,
      name: "missing",
      path: "not-found",
      title: "Not found",
    },
  ];
  const baseArgs = (over: any = {}) => ({
    actionStackClass: "",
    attention: { kind: DOCK_ATTENTION_KIND.ROUTE },
    dockItems: raw(),
    isNotFoundPage: false,
    hasMedia: false,
    mediaAction: null,
    pathname: "/",
    rawItems: raw(),
    statusState: null,
    surfaceActions: {},
    surfaceState: {},
    toggleMedia: () => {},
    ...over,
  });

  test("isNotFoundItem recognises the flag, the path and the type", () => {
    assert.equal(isNotFoundItem({ isNotFound: true }), true);
    assert.equal(isNotFoundItem({ path: "not-found" }), true);
    assert.equal(isNotFoundItem({ type: "NOT_FOUND" }), true);
    assert.equal(isNotFoundItem({ path: "/a" }), false);
    assert.equal(isNotFoundItem(null), false);
  });

  test("buildDockItems flattens hierarchy fields", () => {
    const [item] = buildDockItems({
      isNotFoundPage: false,
      rawItems: [
        {
          children: [{}],
          hasActiveChild: true,
          isParent: true,
          name: "a",
        },
      ],
      searchQuery: "",
    });

    assert.equal(item.children, null);
    assert.equal(item.isParent, false);
    assert.equal(item.hasActiveChild, false);
  });

  test("on a not-found page only home and the not-found card remain", () => {
    const items = buildDockItems({
      isNotFoundPage: true,
      rawItems: raw(),
      searchQuery: "",
    });

    assert.deepEqual(
      items.map((i) => i.name),
      ["home", "missing"],
    );
  });

  test("searching filters by name, title and description, only while expanded", () => {
    const names = (searchQuery: string, expanded: boolean) =>
      buildDockItems({
        expanded,
        isNotFoundPage: false,
        rawItems: raw(),
        searchQuery,
      }).map((i) => i.name);

    assert.deepEqual(names("settings", true), ["account", "settings"]);
    assert.deepEqual(names("START", true), ["home"]);
    assert.deepEqual(names("zzz", true), []);
    assert.equal(names("settings", false).length, 4);
    assert.equal(names("  ", true).length, 4);
  });

  test("the active item is the one matching the pathname", () => {
    assert.equal(
      resolveActiveItem(baseArgs({ pathname: "/account" }))!.name,
      "account",
    );
    assert.equal(
      resolveActiveItem(baseArgs({ pathname: "/account/" }))!.name,
      "account",
    );
  });

  test("a deeper path falls back to the longest matching ancestor", () => {
    assert.equal(
      resolveActiveItem(baseArgs({ pathname: "/account/settings/billing" }))!
        .name,
      "settings",
    );
    assert.equal(
      resolveActiveItem(baseArgs({ pathname: "/account/other" }))!.name,
      "account",
    );
  });

  test("an unknown path falls back to the home item or the first one", () => {
    assert.equal(
      resolveActiveItem(baseArgs({ pathname: "/elsewhere" }))!.name,
      "home",
    );
    assert.equal(
      resolveActiveItem(
        baseArgs({ dockItems: [], pathname: "/x", rawItems: [] }),
      ),
      null,
    );
  });

  test("a selected data source wins, and so does a targetPath match", () => {
    const withSource = [
      ...raw(),
      { isDataSource: true, isSelected: true, name: "source", path: "/s" },
    ];
    const withTarget = [
      { name: "t", path: "/t", targetPath: "/real" },
      ...raw(),
    ];

    assert.equal(
      resolveActiveItem(
        baseArgs({
          dockItems: withSource,
          pathname: "/account",
          rawItems: withSource,
        }),
      )!.name,
      "source",
    );
    assert.equal(
      resolveActiveItem(
        baseArgs({
          dockItems: withTarget,
          pathname: "/real",
          rawItems: withTarget,
        }),
      )!.name,
      "t",
    );
  });

  test("on a not-found page the not-found card is active", () => {
    assert.equal(
      resolveActiveItem(baseArgs({ isNotFoundPage: true, pathname: "/nope" }))!
        .name,
      "missing",
    );
  });

  test("a status that needs attention overlays the active item", () => {
    const statusState = createOverlayStatus({
      description: "d",
      title: "Offline",
      type: "OFFLINE",
    });

    const item: any = resolveActiveItem(
      baseArgs({
        attention: { kind: DOCK_ATTENTION_KIND.STATUS },
        statusState,
      }),
    );

    assert.equal(item.isStatus, true);
    assert.equal(item.title, "Offline");
    assert.equal(item.path, "/");
  });

  test("HUD and operation attention leave the item untouched", () => {
    for (const kind of [
      DOCK_ATTENTION_KIND.HUD,
      DOCK_ATTENTION_KIND.OPERATION,
    ]) {
      const item: any = resolveActiveItem(
        baseArgs({
          attention: { kind },
          statusState: createOverlayStatus({
            description: "d",
            title: "x",
            type: "OFFLINE",
          }),
        }),
      );

      assert.equal(item.isStatus, undefined);
    }
  });
});

describe("dock pending route hold", () => {
  const home = { name: "home", path: "/", title: "Home" };
  const directors = {
    name: "directors",
    path: "/directors",
    title: "Directors",
  };
  const account = { name: "account", path: "/account", title: "Account" };
  const movie = { name: "movie-1", path: "/movie/1", title: "Movie" };
  const match = (items: any[], pathname: string) =>
    resolveBaseActiveItemMatch({
      dockItems: items,
      isNotFoundPage: false,
      pathname,
      rawItems: items,
    });

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  async function mountHold() {
    const seen: { current: any } = { current: null };
    function Probe({
      isNavigating = false,
      items,
      pathname,
    }: {
      isNavigating?: boolean;
      items: any[];
      pathname: string;
    }) {
      seen.current = usePendingRouteHold(pathname, match(items, pathname), {
        isNavigating,
      });
      return null;
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    const show = (items: any[], pathname: string, isNavigating = false) =>
      act(async () => root.render(h(Probe, { isNavigating, items, pathname })));
    return { seen, show, unmount: () => act(async () => root.unmount()) };
  }

  test("only the root prefix and the first-card fallback count as no match", () => {
    const items = [home, directors, account];
    assert.deepEqual(match(items, "/movie/1"), {
      isFallback: true,
      item: home,
    });
    assert.equal(match(items, "/directors").isFallback, false);
    assert.equal(match(items, "/account/other").isFallback, false);
    assert.equal(match(items, "/account/other").item, account);
    assert.deepEqual(match([directors], "/movie/1"), {
      isFallback: true,
      item: directors,
    });
  });

  test("the held card stands in only for a fallback while the hold is open", () => {
    const fallback = { isFallback: true, item: home } as any;
    const args = { heldItem: directors as any, pathname: "/movie/1" };
    assert.equal(
      selectPendingRouteItem({ ...args, isHolding: true, match: fallback }),
      directors,
    );
    assert.equal(
      selectPendingRouteItem({ ...args, isHolding: false, match: fallback }),
      home,
    );
    assert.equal(
      selectPendingRouteItem({
        ...args,
        isHolding: true,
        match: { isFallback: false, item: movie },
      }),
      movie,
    );
    assert.equal(
      selectPendingRouteItem({
        ...args,
        heldItem: home,
        isHolding: true,
        match: fallback,
        pathname: "/",
      }),
      home,
    );
  });

  test("a static card stays on top until the new page registers its card", async () => {
    const view = await mountHold();
    await view.show([home, directors], "/directors");
    assert.equal(view.seen.current, directors);

    await view.show([home, directors], "/movie/1");
    assert.equal(view.seen.current.name, "directors");
    assert.equal(view.seen.current.isRoutePending, true);

    await view.show([home, directors, movie], "/movie/1");
    assert.equal(view.seen.current, movie);
    await view.unmount();
  });

  test("a path that never registers falls back once the hold runs out", async () => {
    const view = await mountHold();
    await view.show([home, directors], "/directors");
    await view.show([home, directors], "/movie/1");
    assert.equal(view.seen.current.name, "directors");

    await act(async () => mock.timers.tick(DOCK_PENDING_ROUTE_HOLD_MS));
    assert.equal(view.seen.current, home);
    await view.unmount();
  });

  test("the hold does not run down while the navigation is in flight", async () => {
    const view = await mountHold();
    await view.show([home, directors], "/directors");
    await view.show([home, directors], "/movie/1", true);
    await act(async () => mock.timers.tick(DOCK_PENDING_ROUTE_HOLD_MS * 2));
    assert.equal(view.seen.current.name, "directors");

    await view.show([home, directors], "/movie/1", false);
    await act(async () => mock.timers.tick(DOCK_PENDING_ROUTE_HOLD_MS - 1));
    assert.equal(view.seen.current.name, "directors");
    await act(async () => mock.timers.tick(1));
    assert.equal(view.seen.current, home);
    await view.unmount();
  });

  test("the first page has nothing to hold", async () => {
    const view = await mountHold();
    await view.show([home, directors], "/movie/1");
    assert.equal(view.seen.current, home);
    await view.unmount();
  });

  test("a held card whose registration is gone still leads the stack", async () => {
    const seen: { current: any } = { current: null };
    function Probe() {
      seen.current = useDockLayout({
        activeItem: { ...account, isRoutePending: true },
        dockItems: [home, directors],
        pathname: "/movie/1",
      });
      return null;
    }
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(h(Probe)));
    assert.equal(seen.current.activeIndex, 0);
    assert.deepEqual(
      seen.current.displayItems.map((item: any) => item.name),
      ["account", "directors", "home"],
    );
    await act(async () => root.unmount());
  });
});
