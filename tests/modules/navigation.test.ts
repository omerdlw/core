import "../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createElement as h, useState } from "react";

import { ModuleHost } from "../../src/core/kernel/index.ts";
import { NAVIGATION_REASON } from "../../src/core/navigator/constants.ts";
import { createNavigator } from "../../src/core/navigator/navigator.ts";
import { getNavigationSettings } from "../../src/core/navigator/settings.ts";
import { DockProvider } from "../../src/modules/dock/provider.tsx";
import { useDockNavigation } from "../../src/modules/dock/routing/use-navigation.ts";
import { createDockScheduler } from "../../src/modules/dock/utils.ts";
import { INERT_NAVIGATION_ACTIONS } from "../../src/modules/navigation/context.tsx";
import {
  useArrival,
  useDeparture,
  useNavigation,
  useNavigationHold,
  useNavigationPayload,
  useNavigationState,
  useOptionalNavigation,
} from "../../src/modules/navigation/hooks.ts";
import {
  watchHistory,
  watchIntent,
} from "../../src/modules/navigation/listeners.ts";
import { navigationModule } from "../../src/modules/navigation/module.tsx";
import {
  createRouter,
  deferred,
  flushPromises,
} from "../support/navigation.ts";
import { render } from "../support/render.ts";
import { navigationTestState } from "../support/router.ts";

declare module "../../src/core/navigator/types.ts" {
  interface NavigationPayload {
    grade?: string | null;
    palette?: string;
  }
}

test("navigation public surface is unchanged", async () => {
  const surface = await import("../../src/modules/navigation/index.ts");
  assert.deepEqual(Object.keys(surface).sort(), [
    "INERT_NAVIGATION_ACTIONS",
    "NAVIGATION_EVENTS",
    "NAVIGATION_PHASE",
    "NAVIGATION_REASON",
    "NAVIGATION_SOURCE",
    "NAVIGATION_STATUS",
    "NavigationContext",
    "NavigationProvider",
    "configureNavigation",
    "createNavigator",
    "getNavigationSettings",
    "isSafeInternalHref",
    "locationKeyOf",
    "navigationModule",
    "pathOf",
    "useArrival",
    "useDeparture",
    "useNavigation",
    "useNavigationHold",
    "useNavigationIntent",
    "useNavigationPayload",
    "useNavigationState",
    "useOptionalNavigation",
    "watchHistory",
    "watchIntent",
  ]);
});

describe("watchHistory", () => {
  afterEach(() => window.history.replaceState(null, "", "/"));

  function mountHistory() {
    window.history.replaceState(null, "", "/a");
    const navigator = createNavigator({ router: createRouter() });
    navigator.arrive("/a");
    const stop = watchHistory(navigator);
    const routerSaw: unknown[] = [];
    const routerListener = (event: Event) =>
      routerSaw.push((event as PopStateEvent).state);
    window.addEventListener("popstate", routerListener);
    return {
      navigator,
      routerSaw,
      stop: () => {
        stop();
        window.removeEventListener("popstate", routerListener);
      },
    };
  }

  const step = (path: string, state: unknown) => {
    window.history.replaceState(state, "", path);
    window.dispatchEvent(new PopStateEvent("popstate", { state }));
  };

  test("without holds a step is only recorded", () => {
    const { navigator, routerSaw, stop } = mountHistory();
    step("/b", { n: 1 });
    assert.deepEqual(routerSaw, [{ n: 1 }]);
    assert.equal(navigator.store.getSnapshot().active?.to, "/b");
    stop();
  });

  test("a held step reaches the router only after the hold", async () => {
    const { navigator, routerSaw, stop } = mountHistory();
    const gate = deferred();
    navigator.hold(() => gate.promise);
    step("/b", { n: 1 });
    assert.deepEqual(routerSaw, [], "swallowed");
    assert.equal(navigator.store.getSnapshot().active?.phase, "leaving");

    gate.resolve();
    await flushPromises();
    assert.deepEqual(routerSaw, [{ n: 1 }], "replayed once");
    assert.equal(navigator.store.getSnapshot().active?.phase, "routing");
    stop();
  });

  test("a step the router has heard already is held, but not sent to it again", async () => {
    /* Chrome's window: listeners are called in the order they were added. */
    const listeners: ((event: Event) => void)[] = [];
    const win = {
      addEventListener: (_: string, run: (event: Event) => void) =>
        listeners.push(run),
      dispatchEvent: (event: Event) => {
        let stopped = false;
        event.stopImmediatePropagation = () => (stopped = true);
        for (const run of listeners) if (!stopped) run(event);
        return true;
      },
      removeEventListener: (_: string, run: (event: Event) => void) =>
        listeners.splice(listeners.indexOf(run), 1),
    } as unknown as Window;
    window.history.replaceState(null, "", "/a");
    const navigator = createNavigator({ router: createRouter() });
    navigator.arrive("/a");
    const [before, after]: [unknown[], unknown[]] = [[], []];
    win.addEventListener("popstate", (event) => before.push(event.state));
    const stop = watchHistory(navigator, win);
    win.addEventListener("popstate", (event) => after.push(event.state));
    const gate = deferred();
    navigator.hold(() => gate.promise);

    window.history.replaceState({ n: 1 }, "", "/b");
    win.dispatchEvent(new PopStateEvent("popstate", { state: { n: 1 } }));
    assert.equal(navigator.store.getSnapshot().active?.phase, "leaving");
    gate.resolve();
    await flushPromises();
    assert.equal(navigator.store.getSnapshot().active?.phase, "routing");
    assert.deepEqual(before, [{ n: 1 }]);
    assert.deepEqual(after, [{ n: 1 }]);
    stop();
    assert.equal(listeners.length, 2);
  });

  test("stepping back to the origin while the route is on its way cancels the trip", () => {
    const { navigator, routerSaw, stop } = mountHistory();
    step("/b", { n: 1 });
    assert.equal(navigator.store.getSnapshot().active?.phase, "routing");

    step("/a", { n: 0 });
    assert.deepEqual(routerSaw, [{ n: 1 }, { n: 0 }], "the router turns, too");
    const { active, last } = navigator.store.getSnapshot();
    assert.equal(active, null);
    assert.equal(last?.status, "cancelled");
    assert.equal(last?.reason, "returned");
    stop();
  });

  test("stepping back to the origin during the hold cancels the trip", async () => {
    const { navigator, routerSaw, stop } = mountHistory();
    navigator.hold(() => new Promise(() => {}));
    step("/b", { n: 1 });
    const trip = navigator.store.getSnapshot().active!;
    step("/a", { n: 0 });
    assert.equal(trip.signal.aborted, true);
    assert.equal(
      navigator.store.getSnapshot().last?.reason,
      NAVIGATION_REASON.RETURNED,
    );
    assert.deepEqual(routerSaw, [{ n: 0 }]);
    stop();
  });

  test("a step that keeps the pathname is left alone", () => {
    const { navigator, routerSaw, stop } = mountHistory();
    navigator.hold(() => new Promise(() => {}));
    step("/a#section", null);
    assert.deepEqual(routerSaw, [null]);
    assert.equal(navigator.store.getSnapshot().active, null);
    stop();
  });
});

describe("watchIntent", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => {
    mock.timers.reset();
    document.body.innerHTML = "";
  });

  function mountIntent(intent: Record<string, unknown> | false = {}) {
    const warmed: string[] = [];
    const settings = {
      ...getNavigationSettings(),
      intent:
        intent === false
          ? (false as const)
          : { delayMs: 180, match: () => true, ...intent },
    };
    const stop = watchIntent(
      { prefetch: (href: string) => (warmed.push(href), true) },
      () => settings,
    );
    return { stop, warmed };
  }

  function link(href: string, attributes: Record<string, string> = {}) {
    const anchor = document.createElement("a");
    anchor.setAttribute("href", href);
    for (const [name, value] of Object.entries(attributes))
      anchor.setAttribute(name, value);
    const inner = document.createElement("span");
    anchor.appendChild(inner);
    document.body.appendChild(anchor);
    return inner;
  }

  const over = (target: Element, pointerType = "mouse") =>
    target.dispatchEvent(
      new PointerEvent("pointerover", { bubbles: true, pointerType }),
    );

  test("a mouse resting on a link warms it after the dwell", () => {
    const { stop, warmed } = mountIntent();
    over(link("/movie/1"));
    mock.timers.tick(179);
    assert.deepEqual(warmed, []);
    mock.timers.tick(1);
    assert.deepEqual(warmed, ["/movie/1"]);
    stop();
  });

  test("leaving before the dwell warms nothing", () => {
    const { stop, warmed } = mountIntent();
    over(link("/movie/1"));
    over(document.body);
    mock.timers.tick(500);
    assert.deepEqual(warmed, []);
    stop();
  });

  test("pointerdown and focus warm at once; touch hover does not", () => {
    const { stop, warmed } = mountIntent();
    const target = link("/movie/2");
    over(target, "touch");
    mock.timers.tick(500);
    target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    target.dispatchEvent(new FocusEvent("focusin", { bubbles: true }));
    assert.deepEqual(warmed, ["/movie/2", "/movie/2"]);
    stop();
  });

  test("external, opted-out, unmatched links and intent off are skipped", () => {
    const { stop, warmed } = mountIntent({
      match: (href: string) => href.startsWith("/movie/"),
    });
    for (const target of [
      link("https://x.test/movie/1"),
      link("/movie/3", { "data-prefetch": "false" }),
      link("/about"),
    ])
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    stop();

    const off = mountIntent(false);
    link("/movie/4").dispatchEvent(
      new PointerEvent("pointerdown", { bubbles: true }),
    );
    off.stop();
    assert.deepEqual([...warmed, ...off.warmed], []);
  });
});

describe("navigation module", () => {
  beforeEach(() => {
    navigationTestState.pathname = "/a";
    navigationTestState.routerCalls.length = 0;
    window.history.replaceState(null, "", "/a");
  });
  afterEach(() => window.history.replaceState(null, "", "/"));

  test("readers get inert actions without the module", async () => {
    let actions: unknown = null;
    let arrival: unknown = "unset";
    function Probe() {
      actions = useOptionalNavigation();
      arrival = useArrival();
      return null;
    }
    await render(h(Probe));
    assert.equal(actions, INERT_NAVIGATION_ACTIONS);
    assert.equal(arrival, null);
  });

  test("the provider binds the router, holds, payloads and arrivals", async () => {
    const seen: Record<string, any> = {};
    const gate = deferred();
    function Page() {
      seen.actions = useNavigation();
      seen.departure = useDeparture();
      seen.active = useNavigationState((state) => state.active);
      useNavigationPayload("palette", "warm");
      useNavigationHold(() => gate.promise);
      return null;
    }
    function Destination() {
      seen.arrival = useArrival("/b");
      return null;
    }
    const tree = () =>
      h(ModuleHost, { modules: [navigationModule] }, h(Page), h(Destination));
    const view = await render(tree());

    let pending!: Promise<unknown>;
    await act(async () => {
      pending = seen.actions.navigate("/b");
    });
    assert.equal(seen.departure?.to, "/b");
    assert.equal(seen.active?.phase, "leaving");
    assert.deepEqual(navigationTestState.routerCalls, []);

    await act(async () => {
      gate.resolve();
      await pending;
    });
    assert.deepEqual(navigationTestState.routerCalls, [
      ["push", "/b", undefined],
    ]);
    assert.equal(
      seen.arrival?.payload.palette,
      "warm",
      "loading.tsx can read it",
    );

    navigationTestState.pathname = "/b";
    window.history.replaceState(null, "", "/b");
    await view.rerender(tree());
    assert.equal(seen.active, null);
    assert.equal(seen.departure, null);
    assert.equal(seen.arrival?.status, "completed");
  });

  test("the dock's trips are the shared navigator's", async () => {
    const seen: Record<string, any> = {};
    function DockProbe() {
      seen.dock = useDockNavigation();
      return null;
    }
    function Reader() {
      seen.active = useNavigationState((state) => state.active);
      return null;
    }
    const scheduler = createDockScheduler({
      cancelFrame: (id) => clearTimeout(id),
      requestFrame: (callback) => setTimeout(() => callback(Date.now()), 16),
    });
    await render(
      h(
        ModuleHost,
        { modules: [navigationModule] },
        h(DockProvider, { scheduler }, h(DockProbe), h(Reader)),
      ),
    );

    await act(async () => {
      assert.equal(await seen.dock.navigate("/b"), true);
    });
    assert.deepEqual(navigationTestState.routerCalls, [
      ["push", "/b", undefined],
    ]);
    assert.equal(seen.active?.source, "dock");
    assert.equal(seen.dock.activeTransaction?.id, seen.active?.id);
  });

  test("with the module installed, the dock's navigate keeps its identity across re-renders", async () => {
    const identities = new Set<unknown>();
    let bump: () => void = () => {};
    function DockProbe() {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      identities.add(useDockNavigation().navigate);
      return null;
    }
    const scheduler = createDockScheduler({
      cancelFrame: (id) => clearTimeout(id),
      requestFrame: (callback) => setTimeout(() => callback(Date.now()), 16),
    });
    await render(
      h(
        ModuleHost,
        { modules: [navigationModule] },
        h(DockProvider, { scheduler }, h(DockProbe)),
      ),
    );
    identities.clear();
    await act(async () => bump());
    await act(async () => bump());
    assert.equal(identities.size, 1);
  });

  test("without the module the dock runs its own navigator", async () => {
    const seen: Record<string, any> = {};
    function DockProbe() {
      seen.dock = useDockNavigation();
      return null;
    }
    const scheduler = createDockScheduler({
      cancelFrame: (id) => clearTimeout(id),
      requestFrame: (callback) => setTimeout(() => callback(Date.now()), 16),
    });
    const tree = () => h(DockProvider, { scheduler }, h(DockProbe));
    const view = await render(tree());

    await act(async () => {
      assert.equal(await seen.dock.navigate("/b"), true);
    });
    assert.deepEqual(navigationTestState.routerCalls, [
      ["push", "/b", undefined],
    ]);
    assert.equal(seen.dock.activeTransaction?.to, "/b");
    assert.equal(seen.dock.activeTransaction?.status, "pending");

    navigationTestState.pathname = "/b";
    window.history.replaceState(null, "", "/b");
    await view.rerender(tree());
    assert.equal(seen.dock.activeTransaction, null);
    assert.equal(seen.dock.lastTransaction?.status, "completed");
  });

  test("a dock guard blocks inside the trip", async () => {
    const seen: Record<string, any> = {};
    let guardSeen: unknown = null;
    function DockProbe() {
      seen.dock = useDockNavigation();
      return null;
    }
    const { useDockGuard } =
      await import("../../src/modules/dock/routing/guards.ts");
    function Guard() {
      useDockGuard({ when: true, message: "Unsaved" });
      return null;
    }
    const { globalEvents } =
      await import("../../src/foundation/events/index.ts");
    const off = globalEvents.subscribe("DOCK_GUARD", (payload: any) => {
      if (!payload?.clear) guardSeen = payload;
    });
    const scheduler = createDockScheduler({
      cancelFrame: (id) => clearTimeout(id),
      requestFrame: (callback) => setTimeout(() => callback(Date.now()), 16),
    });
    await render(
      h(
        ModuleHost,
        { modules: [navigationModule] },
        h(DockProvider, { scheduler }, h(Guard), h(DockProbe)),
      ),
    );

    await act(async () => {
      assert.equal(await seen.dock.navigate("/b"), false);
    });
    assert.deepEqual(navigationTestState.routerCalls, []);
    assert.equal(seen.dock.lastTransaction?.reason, "guard");
    assert.equal((guardSeen as any)?.message, "Unsaved");

    await act(async () => {
      (guardSeen as any).onConfirm();
    });
    assert.deepEqual(navigationTestState.routerCalls, [
      ["push", "/b", undefined],
    ]);
    off();
  });
});
