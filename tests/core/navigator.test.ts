import "../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import {
  NAVIGATION_EVENTS,
  NAVIGATION_REASON,
} from "../../src/core/navigator/constants.ts";
import { createNavigator } from "../../src/core/navigator/navigator.ts";
import {
  configureNavigation,
  getNavigationSettings,
  mergeNavigationSettings,
} from "../../src/core/navigator/settings.ts";
import {
  isSameLocation,
  locationKeyOf,
  pathOf,
} from "../../src/core/navigator/utils.ts";
import { expectConsole } from "../support/console.ts";
import {
  createRouter,
  deferred,
  flushPromises,
} from "../support/navigation.ts";

expectConsole(
  /^\[Navigation commit\]/,
  /^\[Navigation hold\]/,
  /^\[Navigation prefetch\]/,
  /^\[Navigation\]/,
);

declare module "../../src/core/navigator/types.ts" {
  interface NavigationPayload {
    grade?: string | null;
    palette?: string;
  }
}

function setup(overrides: Record<string, unknown> = {}) {
  let clock = 1_000;
  const events: { type: string; payload: any }[] = [];
  const frames: (() => void)[] = [];
  let location: string | null = "/a";
  const settings = { ...getNavigationSettings(), ...overrides };
  const router = createRouter(overrides);
  const navigator = createNavigator({
    emit: (type, payload) => events.push({ payload, type }),
    nextFrame: (callback) => frames.push(callback),
    now: () => clock,
    readLocation: () => location,
    router,
    settings: () => settings,
  });
  return {
    events,
    frames,
    navigator,
    router,
    setLocation: (next: string | null) => (location = next),
    tick: (ms: number) => (clock += ms),
  };
}

describe("navigation utils", () => {
  test("location keys keep search and hash and drop the trailing slash", () => {
    assert.equal(locationKeyOf("/movie/1/"), "/movie/1");
    assert.equal(locationKeyOf("/movie/1/?a=1#top"), "/movie/1?a=1#top");
    assert.equal(pathOf("/movie/1?a=1"), "/movie/1");
    assert.equal(pathOf(""), "/");
    assert.ok(isSameLocation("/a/", "/a"));
    assert.ok(!isSameLocation("/a?x=1", "/a"));
  });
});

describe("navigation settings", () => {
  test("merging keeps unset values and turns intent off and on", () => {
    const base = getNavigationSettings();
    const off = mergeNavigationSettings(base, { intent: false, timeoutMs: 1 });
    assert.equal(off.intent, false);
    assert.equal(off.timeoutMs, 1);
    assert.equal(off.maxHoldMs, base.maxHoldMs);
    const on = mergeNavigationSettings(off, { intent: { delayMs: 50 } });
    assert.ok(on.intent);
    assert.equal(on.intent && on.intent.delayMs, 50);
  });

  test("configureNavigation returns a restore", () => {
    const before = getNavigationSettings();
    const restore = configureNavigation({ arrivalTtlMs: 5 });
    assert.equal(getNavigationSettings().arrivalTtlMs, 5);
    restore();
    assert.equal(getNavigationSettings(), before);
  });
});

describe("createNavigator", () => {
  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  test("the scroll setting is the default; an explicit option wins", async () => {
    const off = setup({ scroll: false });
    await off.navigator.navigate("/b");
    assert.deepEqual(off.router.calls, [["push", "/b", { scroll: false }]]);

    const wins = setup({ scroll: false });
    await wins.navigator.navigate("/b", { scroll: true });
    assert.deepEqual(wins.router.calls, [["push", "/b", { scroll: true }]]);

    const none = setup();
    await none.navigator.navigate("/b");
    assert.deepEqual(none.router.calls, [["push", "/b", undefined]]);
  });

  test("a trip leaves, routes and completes on arrival", async () => {
    const { events, navigator, router } = setup();
    const result = await navigator.navigate("/b", { scroll: false });

    assert.equal(result.ok, true);
    assert.deepEqual(router.calls, [["push", "/b", { scroll: false }]]);
    const { active } = navigator.store.getSnapshot();
    assert.equal(active?.phase, "routing");
    assert.equal(active?.from, "/a");
    assert.equal(active?.to, "/b");

    navigator.arrive("/b");
    const { active: after, last, location } = navigator.store.getSnapshot();
    assert.equal(after, null);
    assert.equal(last?.status, "completed");
    assert.equal(location, "/b");
    assert.deepEqual(
      events.map((event) => event.type),
      [
        NAVIGATION_EVENTS.START,
        NAVIGATION_EVENTS.COMMIT,
        NAVIGATION_EVENTS.END,
      ],
    );
    assert.equal(events[2].payload.trip.status, "completed");
  });

  test("unsafe hrefs and the current location start nothing", async () => {
    const { navigator, router } = setup();
    assert.equal((await navigator.navigate("https://x.test")).ok, false);
    assert.equal((await navigator.navigate("//x.test")).ok, false);
    assert.equal((await navigator.navigate("/a/")).ok, false);
    assert.equal(navigator.store.getSnapshot().active, null);
    assert.deepEqual(router.calls, []);
  });

  test("replace uses the router's replace", async () => {
    const { navigator, router } = setup();
    await navigator.navigate("/b", { replace: true });
    assert.equal(router.calls[0][0], "replace");
  });

  test("a blocking guard cancels the trip and returns the block", async () => {
    const { navigator, router } = setup();
    const result = await navigator.navigate("/b", {
      guard: () => ({ blocked: true, message: "Unsaved" }),
    });
    assert.equal(result.ok, false);
    assert.equal(result.blocked?.message, "Unsaved");
    assert.equal(result.trip?.status, "cancelled");
    assert.equal(result.trip?.reason, NAVIGATION_REASON.GUARD);
    assert.equal(result.trip?.signal.aborted, true);
    assert.deepEqual(router.calls, []);

    const forced = await navigator.navigate("/b", {
      force: true,
      guard: () => true,
    });
    assert.equal(forced.ok, true);
  });

  test("holds delay the commit and the payload is read at departure", async () => {
    const { navigator, router } = setup();
    let grade = "dark";
    const gate = deferred();
    const seen: unknown[] = [];
    navigator.provide("grade", () => grade);
    navigator.provide("palette", "warm");
    navigator.hold((trip) => {
      seen.push(trip.payload);
      return gate.promise;
    });

    const pending = navigator.navigate("/b", { payload: { palette: "cold" } });
    grade = "light";
    await flushPromises();
    assert.deepEqual(router.calls, [], "held");
    assert.equal(navigator.store.getSnapshot().active?.phase, "leaving");
    assert.deepEqual(seen, [{ grade: "dark", palette: "cold" }]);

    gate.resolve();
    assert.equal((await pending).ok, true);
    assert.equal(router.calls.length, 1);
  });

  test("onCommit runs right before the router call", async () => {
    const { navigator, router } = setup();
    const order: string[] = [];
    navigator.hold(async () => {
      order.push("hold");
    });
    await navigator.navigate("/b", {
      onCommit: (trip) => {
        order.push(`commit:${trip.phase}:${router.calls.length}`);
      },
    });
    assert.deepEqual(order, ["hold", "commit:routing:0"]);
  });

  test("a hold that never settles is capped by maxHoldMs", async () => {
    const { navigator, router } = setup({ maxHoldMs: 300 });
    navigator.hold(() => new Promise(() => {}));
    const pending = navigator.navigate("/b");
    await flushPromises();
    mock.timers.tick(299);
    await flushPromises();
    assert.deepEqual(router.calls, []);
    mock.timers.tick(1);
    assert.equal((await pending).ok, true);
  });

  test("a hold that throws does not stop the trip", async () => {
    const { navigator } = setup();
    navigator.hold(() => {
      throw new Error("bad hold");
    });
    assert.equal((await navigator.navigate("/b")).ok, true);
  });

  test("a new trip supersedes the active one and aborts its signal", async () => {
    const { navigator, router } = setup();
    const gate = deferred();
    const release = navigator.hold(() => gate.promise);
    const first = navigator.navigate("/b");
    await flushPromises();
    const firstTrip = navigator.store.getSnapshot().active!;
    release();

    const second = await navigator.navigate("/c");
    assert.equal(firstTrip.signal.aborted, true);
    const firstResult = await first;
    assert.equal(firstResult.ok, false);
    assert.equal(second.ok, true);
    assert.deepEqual(
      router.calls.map((call) => call[1]),
      ["/c"],
    );
    assert.equal(navigator.store.getSnapshot().active?.to, "/c");
  });

  test("a trip that never arrives times out and aborts", async () => {
    const { navigator } = setup({ timeoutMs: 1_000 });
    const { trip } = await navigator.navigate("/b");
    mock.timers.tick(1_000);
    const { last } = navigator.store.getSnapshot();
    assert.equal(last?.status, "timed-out");
    assert.equal(last?.reason, NAVIGATION_REASON.TIME_OUT);
    assert.equal(trip?.signal.aborted, true);
  });

  test("a router that throws fails the trip", async () => {
    const { navigator } = setup({ fail: true });
    const result = await navigator.navigate("/b");
    assert.equal(result.ok, false);
    assert.equal(navigator.store.getSnapshot().last?.status, "failed");
  });

  test("no router: nothing starts", async () => {
    const navigator = createNavigator({ readLocation: () => "/a" });
    assert.equal((await navigator.navigate("/b")).trip, null);
  });

  test("an arrival elsewhere is a redirect; the origin is not an arrival", async () => {
    const { navigator } = setup();
    await navigator.navigate("/b");
    navigator.arrive("/a");
    assert.ok(navigator.store.getSnapshot().active, "origin seen again");
    navigator.arrive("/login");
    const { last } = navigator.store.getSnapshot();
    assert.equal(last?.status, "completed");
    assert.equal(last?.arrivedAt, "/login");
    assert.equal(navigator.arrival("/login")?.id, last?.id);
  });

  test("a move while leaving cancels the trip", async () => {
    const { navigator } = setup();
    navigator.hold(() => new Promise(() => {}));
    void navigator.navigate("/b");
    await flushPromises();
    navigator.arrive("/elsewhere");
    const { last } = navigator.store.getSnapshot();
    assert.equal(last?.status, "cancelled");
    assert.equal(last?.reason, NAVIGATION_REASON.SUPERSEDED);
  });

  test("the origin rewriting its own query while leaving keeps the trip", async () => {
    const { navigator } = setup();
    navigator.hold(() => new Promise(() => {}));
    void navigator.navigate("/b");
    await flushPromises();
    navigator.arrive("/a?director=488");
    assert.equal(navigator.store.getSnapshot().active?.to, "/b");
  });

  test("the origin rewriting its own query while routing is not an arrival", async () => {
    const { navigator } = setup();
    await navigator.navigate("/b");
    navigator.arrive("/a?director=488");
    assert.equal(navigator.store.getSnapshot().active?.to, "/b");
  });

  test("a push that keeps the pathname completes on the next frame", async () => {
    const { frames, navigator, setLocation } = setup();
    await navigator.navigate("/a?tab=2");
    setLocation("/a?tab=2");
    assert.equal(frames.length, 1);
    frames[0]();
    assert.equal(navigator.store.getSnapshot().last?.status, "completed");
  });

  test("arrival is the routing trip, then the landed one until the page is left", async () => {
    const { navigator, tick } = setup({ arrivalTtlMs: 1_000 });
    await navigator.navigate("/b", { payload: { palette: "p" } });
    assert.equal(navigator.arrival("/b")?.payload.palette, "p");
    assert.equal(navigator.arrival("/a"), null);

    navigator.arrive("/b");
    assert.equal(navigator.arrival("/b")?.status, "completed");
    tick(1_000);
    assert.equal(navigator.arrival("/b"), null, "stale");

    tick(-1_000);
    navigator.arrive("/c");
    navigator.arrive("/b");
    assert.equal(navigator.arrival("/b"), null, "left and came back");
  });

  test("cancelled trips are no arrival", async () => {
    const { navigator } = setup();
    await navigator.navigate("/b");
    navigator.cancel("user");
    assert.equal(navigator.arrival("/b"), null);
    assert.equal(navigator.store.getSnapshot().last?.reason, "user");
  });

  test("prefetch keeps a warm cache and tells intent listeners", () => {
    const { navigator, router, tick } = setup({ prefetchTtlMs: 1_000 });
    const seen: string[] = [];
    navigator.onIntent((path, href) => seen.push(`${path} ${href}`));

    assert.equal(navigator.prefetch("/b?x=1#h"), true);
    assert.equal(navigator.prefetch("/b?x=1"), false, "warm");
    assert.equal(navigator.prefetch("/b?x=1", { force: true }), true);
    tick(1_000);
    assert.equal(navigator.prefetch("/b?x=1"), true, "cooled");
    assert.equal(navigator.prefetch("https://x.test"), false);

    assert.equal(seen[0], "/b /b?x=1#h");
    const [, href, options] = router.calls[0] as [string, string, any];
    assert.equal(href, "/b?x=1#h");
    assert.equal(options.kind, "full");

    options.onInvalidate();
    assert.equal(navigator.prefetch("/b?x=1"), true, "invalidated");
  });

  test("a prefetch that throws is not cached", () => {
    const { navigator } = setup({ fail: true });
    assert.equal(navigator.prefetch("/b"), false);
    assert.equal(navigator.prefetch("/b"), false);
  });

  test("depart without replay commits at once; with replay it waits for history holds", async () => {
    const { navigator } = setup();
    navigator.depart("/b");
    assert.equal(navigator.store.getSnapshot().active?.phase, "routing");
    assert.equal(navigator.store.getSnapshot().active?.source, "history");

    const gate = deferred();
    const ran: string[] = [];
    navigator.hold(() => {
      ran.push("history");
      return gate.promise;
    });
    navigator.hold(
      () => {
        ran.push("links only");
      },
      { history: false },
    );
    assert.equal(navigator.holdsHistory(), true);

    let replayed = 0;
    navigator.depart("/c", { replay: () => (replayed += 1) });
    await flushPromises();
    assert.deepEqual(ran, ["history"]);
    assert.equal(replayed, 0);
    gate.resolve();
    await flushPromises();
    assert.equal(replayed, 1);
    assert.equal(navigator.store.getSnapshot().active?.phase, "routing");
  });

  test("dispose replays a held step", async () => {
    const { navigator } = setup();
    navigator.hold(() => new Promise(() => {}));
    let replayed = 0;
    navigator.depart("/b", { replay: () => (replayed += 1) });
    navigator.dispose();
    assert.equal(replayed, 1);
  });
});
