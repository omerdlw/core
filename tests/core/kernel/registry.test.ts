import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createElement as h, useState } from "react";

import { createModulePayload } from "../../../src/core/kernel/host/installed.ts";
import { applyRegistryConfig as applyPayload } from "../../../src/core/kernel/registry/apply.ts";
import { createRegistryApplyContext } from "../../../src/core/kernel/registry/hooks.ts";
import {
  createRegisterOperation,
  createUnregisterOperation,
} from "../../../src/core/kernel/registry/operations.ts";
import {
  RegistryProvider,
  useRegistryActions,
} from "../../../src/core/kernel/registry/provider.tsx";
import { createRecordKey } from "../../../src/core/kernel/registry/records.ts";
import { expectConsole } from "../../support/console.ts";
import {
  builtInModules,
  createRegistryStore,
  registryOperations,
} from "../../support/registry.ts";
import { createRoot } from "../../support/router.ts";

expectConsole(
  /^\[Registry listener\]/,
  /^\[Registry dock "[^"]+" is invalid\]/,
);

describe("registry cleanup", () => {
  function applyRegistryConfig(config, context) {
    return applyPayload(
      { ...config, ...createModulePayload(builtInModules as any, config) },
      context,
    );
  }

  function createApplyContext(
    store,
    { instanceId = "page-1", pathname = "/page" } = {},
  ) {
    return createRegistryApplyContext(store, {
      instanceId,
      modules: builtInModules as any,
      pathname,
    });
  }

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  describe("registry cleanup lifecycles", () => {
    test("route lifecycle (dock default) keeps the value for 600ms after unmount", () => {
      const store = createRegistryStore();
      const cleanup = applyRegistryConfig(
        { dock: { title: "Page" } },
        createApplyContext(store),
      );
      assert.equal(store.getSnapshot<any>("dock", "/page").title, "Page");

      cleanup();
      mock.timers.tick(599);
      assert.equal(store.getSnapshot<any>("dock", "/page").title, "Page");
      mock.timers.tick(1);
      assert.equal(store.getSnapshot("dock", "/page"), undefined);
    });

    test("re-applying before the delay cancels the pending cleanup", () => {
      const store = createRegistryStore();
      const context = createApplyContext(store);
      const cleanup = applyRegistryConfig({ dock: { title: "Page" } }, context);

      cleanup();
      mock.timers.tick(300);
      applyRegistryConfig({ dock: { title: "Page again" } }, context);
      mock.timers.tick(1_000);
      assert.equal(store.getSnapshot<any>("dock", "/page").title, "Page again");
    });

    test("immediate lifecycle (background default) removes synchronously", () => {
      const store = createRegistryStore();
      const cleanup = applyRegistryConfig(
        { background: { color: "#000" } },
        createApplyContext(store),
      );
      assert.deepEqual(store.getSnapshot("background", "page-background"), {
        color: "#000",
      });
      cleanup();
      assert.equal(
        store.getSnapshot("background", "page-background"),
        undefined,
      );
    });

    test("immediate lifecycle ignores the definition's 600ms default delay", () => {
      const store = createRegistryStore();
      const cleanup = applyRegistryConfig(
        { modal: { confirm: () => null } },
        createApplyContext(store),
      );
      cleanup();
      assert.equal(store.getSnapshot("modal", "confirm"), undefined);
    });

    test("an explicit cleanupDelayMs is honored", () => {
      const store = createRegistryStore();
      const cleanup = applyRegistryConfig(
        { dock: { title: "Page", registry: { cleanupDelayMs: 50 } } },
        createApplyContext(store),
      );
      cleanup();
      mock.timers.tick(49);
      assert.ok(store.getSnapshot("dock", "/page"));
      mock.timers.tick(1);
      assert.equal(store.getSnapshot("dock", "/page"), undefined);
    });

    test("persistent lifecycle survives cleanup", () => {
      const store = createRegistryStore();
      const cleanup = applyRegistryConfig(
        {
          background: { color: "#111", registry: { lifecycle: "persistent" } },
        },
        createApplyContext(store),
      );
      cleanup();
      mock.timers.tick(10_000);
      assert.deepEqual(store.getSnapshot("background", "page-background"), {
        color: "#111",
      });
    });

    test("cleanup of one page instance does not remove another instance's value", () => {
      const store = createRegistryStore();
      const cleanupA = applyRegistryConfig(
        { modal: { shared: () => "a" } },
        createApplyContext(store, { instanceId: "a" }),
      );
      applyRegistryConfig(
        { modal: { shared: () => "b" } },
        createApplyContext(store, { instanceId: "b" }),
      );
      cleanupA();
      assert.equal(store.getSnapshot<any>("modal", "shared")(), "b");
    });
  });

  describe("registry handlers: page config mapping", () => {
    test("dock registers under config.path, falling back to the current pathname", () => {
      const store = createRegistryStore();
      applyRegistryConfig(
        { dock: { title: "A" } },
        createApplyContext(store, { pathname: "/a" }),
      );
      applyRegistryConfig(
        { dock: { title: "B", path: "/explicit" } },
        createApplyContext(store, { instanceId: "p2", pathname: "/b" }),
      );
      assert.equal(store.getSnapshot<any>("dock", "/a").title, "A");
      assert.equal(store.getSnapshot<any>("dock", "/explicit").title, "B");
      assert.equal(store.getSnapshot("dock", "/b"), undefined);
    });

    test("invalid dock config is not registered", (t) => {
      t.mock.method(console, "warn", () => {});
      const store = createRegistryStore();
      applyRegistryConfig(
        { dock: { width: "wide" } },
        createApplyContext(store),
      );
      assert.equal(store.getSnapshot("dock", "/page"), undefined);
      assert.equal((console.warn as any).mock.callCount(), 1);
    });

    test("strict registry metadata that is invalid blocks the registration", () => {
      const store = createRegistryStore();
      applyRegistryConfig(
        {
          background: {
            color: "#000",
            registry: { validation: "strict", bogus: 1 },
          },
        },
        createApplyContext(store),
      );
      assert.equal(
        store.getSnapshot("background", "page-background"),
        undefined,
      );
    });

    test("left/right controls expand into two entries keyed by path and side", () => {
      const store = createRegistryStore();
      applyRegistryConfig(
        { controls: { left: "L", right: "R" } },
        createApplyContext(store),
      );
      const entries = store.getEntriesSnapshot("controls");
      assert.deepEqual(Object.keys(entries).sort(), [
        "/page::controls-left",
        "/page::controls-right",
      ]);
      assert.equal((entries["/page::controls-left"] as any).side, "left");
      assert.equal((entries["/page::controls-right"] as any).content, "R");
    });

    test("multiple modals register in one batch and clean up together", () => {
      const store = createRegistryStore();
      let notifications = 0;
      store.subscribe("modal", null, () => (notifications += 1));
      const cleanup = applyRegistryConfig(
        { modal: { a: () => null, b: () => null } },
        createApplyContext(store),
      );
      assert.equal(notifications, 1);
      cleanup();
      assert.deepEqual(store.getEntriesSnapshot("modal"), {});
    });
  });
});

describe("registry operations", () => {
  const {
    applyOperation,
    createInitialRegistries,
    createResolverCache,
    hasOperationEffect,
    resolveEffectiveOperations,
    resolveEntryValue,
  } = registryOperations;

  let sequence = 0;

  function register(state, type, key, value, sourceOrOptions, options) {
    sequence += 1;
    return applyOperation(
      state,
      createRegisterOperation(
        type,
        key,
        value,
        sourceOrOptions,
        options,
        1_000 + sequence,
        sequence,
      ),
    );
  }

  function unregister(state, type, key, sourceOrOptions) {
    return applyOperation(
      state,
      createUnregisterOperation(type, key, sourceOrOptions),
    );
  }

  function resolve(state, type, key, scope = null) {
    return resolveEntryValue(type, state[type]?.[key], scope);
  }

  describe("registry operations: record identity", () => {
    test("record keys separate source, instance and scope", () => {
      const keys = new Set([
        createRecordKey("dynamic"),
        createRecordKey("static"),
        createRecordKey("dynamic", "a"),
        createRecordKey("dynamic", "b"),
        createRecordKey("dynamic", "a", "workspace"),
        createRecordKey("dynamic", null, "workspace"),
      ]);
      assert.equal(keys.size, 6);
    });

    test("register operation defaults: dynamic source, app scope, trimmed key", () => {
      const op = createRegisterOperation(
        "dock",
        "  /home ",
        { a: 1 },
        undefined,
        undefined,
        1,
        1,
      );
      assert.equal(op.source, "dynamic");
      assert.equal(op.scope, "app");
      assert.equal(op.key, "/home");
      assert.equal(op.instanceId, null);
      assert.equal(op.record.priority, 200);
    });

    test("source priority defaults are static < dynamic < user; explicit priority wins", () => {
      const priorityOf = (sourceOrOptions, options) =>
        createRegisterOperation("dock", "/", {}, sourceOrOptions, options, 1, 1)
          .record.priority;
      assert.equal((priorityOf as any)("static"), 100);
      assert.equal((priorityOf as any)("dynamic"), 200);
      assert.equal((priorityOf as any)("user"), 300);
      assert.equal(priorityOf("static", { priority: 999 }), 999);
      assert.equal((priorityOf as any)({ source: "user", priority: 5 }), 5);
      assert.equal((priorityOf as any)("custom-source"), 0);
    });
  });

  describe("registry operations: priority resolver", () => {
    test("higher source priority wins regardless of registration order", () => {
      let state = createInitialRegistries();
      state = (register as any)(
        state,
        "modal",
        "confirm",
        { v: "user" },
        "user",
      );
      state = (register as any)(
        state,
        "modal",
        "confirm",
        { v: "static" },
        "static",
      );
      state = (register as any)(
        state,
        "modal",
        "confirm",
        { v: "dynamic" },
        "dynamic",
      );
      assert.deepEqual(resolve(state, "modal", "confirm"), { v: "user" });
    });

    test("explicit priority overrides source ordering", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "modal", "m", { v: "user" }, "user");
      state = register(state, "modal", "m", { v: "static" }, "static", {
        priority: 1_000,
      });
      assert.deepEqual(resolve(state, "modal", "m"), { v: "static" });
    });

    test("equal priority falls back to source rank, then to the latest registration", () => {
      let state = createInitialRegistries();
      state = register(state, "modal", "m", { v: "user" }, "user", {
        priority: 50,
      });
      state = register(state, "modal", "m", { v: "static" }, "static", {
        priority: 50,
      });
      assert.deepEqual(
        resolve(state, "modal", "m"),
        { v: "user" },
        "rank breaks the tie",
      );

      state = register(state, "modal", "m", { v: "first" }, "dynamic", {
        instanceId: "a",
        priority: 70,
      });
      state = register(state, "modal", "m", { v: "second" }, "dynamic", {
        instanceId: "b",
        priority: 70,
      });
      assert.deepEqual(
        resolve(state, "modal", "m"),
        { v: "second" },
        "sequence breaks the tie",
      );
    });

    test("removing the winner falls back to the next record", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "modal", "m", { v: "static" }, "static");
      state = (register as any)(state, "modal", "m", { v: "user" }, "user");
      state = unregister(state, "modal", "m", "user");
      assert.deepEqual(resolve(state, "modal", "m"), { v: "static" });
    });
  });

  describe("registry operations: merge resolver (DOCK)", () => {
    test("merges records lowest priority first so higher priority fields win", () => {
      let state = createInitialRegistries();
      state = (register as any)(
        state,
        "dock",
        "/p",
        { title: "Static", icon: "a", path: "/p" },
        "static",
      );
      state = (register as any)(
        state,
        "dock",
        "/p",
        { title: "Dynamic", path: "/p" },
        "dynamic",
      );
      assert.deepEqual(resolve(state, "dock", "/p"), {
        icon: "a",
        path: "/p",
        title: "Dynamic",
      });
    });

    test("style sections are merged one level deep instead of replaced", () => {
      let state = createInitialRegistries();
      state = (register as any)(
        state,
        "dock",
        "/p",
        {
          style: { card: { className: "base", opacity: 1 }, icon: { size: 4 } },
        },
        "static",
      );
      state = (register as any)(
        state,
        "dock",
        "/p",
        {
          style: { card: { className: "override" } },
        },
        "dynamic",
      );
      assert.deepEqual((resolve(state, "dock", "/p") as any).style, {
        card: { className: "override", opacity: 1 },
        icon: { size: 4 },
      });
    });
  });

  describe("registry operations: instances and scopes", () => {
    test("instances of the same source coexist; unregister by instance removes only that one", () => {
      let state = createInitialRegistries();
      state = register(state, "modal", "m", { v: "a" }, "dynamic", {
        instanceId: "a",
      });
      state = register(state, "modal", "m", { v: "b" }, "dynamic", {
        instanceId: "b",
      });
      assert.equal(Object.keys(state.modal.m).length, 2);

      state = unregister(state, "modal", "m", {
        source: "dynamic",
        instanceId: "b",
      });
      assert.deepEqual(resolve(state, "modal", "m"), { v: "a" });
    });

    test("unregister by source alone removes every instance of that source", () => {
      let state = createInitialRegistries();
      state = register(state, "modal", "m", { v: "a" }, "dynamic", {
        instanceId: "a",
      });
      state = register(state, "modal", "m", { v: "b" }, "dynamic", {
        instanceId: "b",
      });
      state = (register as any)(state, "modal", "m", { v: "s" }, "static");
      state = unregister(state, "modal", "m", "dynamic");
      assert.deepEqual(resolve(state, "modal", "m"), { v: "s" });
    });

    test("removing the last record deletes the key", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "modal", "m", { v: 1 }, "dynamic");
      state = unregister(state, "modal", "m", "dynamic");
      assert.equal(Object.hasOwn(state.modal, "m"), false);
    });

    test("scoped resolution only sees records of that scope", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "modal", "m", { v: "app" }, "user");
      state = register(state, "modal", "m", { v: "ws" }, "static", {
        scope: "workspace",
      });
      assert.deepEqual(resolve(state, "modal", "m"), { v: "app" });
      assert.deepEqual(resolve(state, "modal", "m", "workspace" as any), {
        v: "ws",
      });
      assert.equal(resolve(state, "modal", "m", "session" as any), undefined);
    });
  });

  describe("registry operations: no-op detection and targets", () => {
    test("re-registering a shallow-equal value is not an effect and keeps state identity", () => {
      let state = createInitialRegistries();
      state = (register as any)(
        state,
        "modal",
        "m",
        { a: 1, b: "x" },
        "dynamic",
      );
      const op = createRegisterOperation(
        "modal",
        "m",
        { a: 1, b: "x" },
        "dynamic",
        {},
        9,
        9_999,
      );
      assert.equal(hasOperationEffect(state, op), false);
      assert.equal(applyOperation(state, op), state);
    });

    test("changed value or priority is an effect", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "modal", "m", { a: 1 }, "dynamic");
      const changedValue = createRegisterOperation(
        "modal",
        "m",
        { a: 2 },
        "dynamic",
        {},
        9,
        9_999,
      );
      const changedPriority = createRegisterOperation(
        "modal",
        "m",
        { a: 1 },
        "dynamic",
        { priority: 1 },
        9,
        9_999,
      );
      assert.equal(hasOperationEffect(state, changedValue), true);
      assert.equal(hasOperationEffect(state, changedPriority), true);
    });

    test("unregistering something absent is not an effect", () => {
      const state = createInitialRegistries();
      const op = createUnregisterOperation("modal", "missing", "dynamic");
      assert.equal(hasOperationEffect(state, op), false);
      assert.equal(applyOperation(state, op), state);
    });

    test("invalid targets are ignored: unknown type, empty key, key policy violations", () => {
      const state = createInitialRegistries();
      for (const [type, key] of [
        ["NOT_A_TYPE", "x"],
        ["modal", "   "],
        ["dock", "relative/path"],
        ["background", "not-the-singleton-key"],
        ["contextMenu", "not-a-route"],
      ]) {
        const op = createRegisterOperation(type, key, {}, "dynamic", {}, 1, 1);
        assert.equal(applyOperation(state, op), state, `${type}:${key}`);
      }
    });

    test("valid key policies: path, singleton, route and reserved route keys", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "dock", "/a", {}, "dynamic");
      state = (register as any)(
        state,
        "background",
        "page-background",
        {},
        "dynamic",
      );
      state = (register as any)(state, "contextMenu", "/a", {}, "dynamic");
      state = (register as any)(
        state,
        "contextMenu",
        "current-page",
        {},
        "dynamic",
      );
      assert.ok(state.dock["/a"]);
      assert.ok(state.background["page-background"]);
      assert.ok(state.contextMenu["/a"]);
      assert.ok(state.contextMenu["current-page"]);
    });
  });

  describe("registry operations: batches and caching", () => {
    test("resolveEffectiveOperations applies in order and drops no-ops", () => {
      const state = createInitialRegistries();
      const ops = [
        createRegisterOperation("modal", "a", { v: 1 }, "dynamic", {}, 1, 1),
        createRegisterOperation("modal", "a", { v: 1 }, "dynamic", {}, 2, 2),
        createRegisterOperation("modal", "b", { v: 2 }, "dynamic", {}, 3, 3),
        createUnregisterOperation("modal", "b", "dynamic"),
        createUnregisterOperation("modal", "never", "dynamic"),
      ];
      const { effectiveOperations, nextState } = resolveEffectiveOperations(
        state,
        ops,
      );
      assert.deepEqual(effectiveOperations, [ops[0], ops[2], ops[3]]);
      assert.deepEqual(Object.keys(nextState.modal), ["a"]);
      assert.deepEqual(
        Object.keys(state.modal),
        [],
        "input state is not mutated",
      );
    });

    test("resolver cache returns the same value object for the same entry", () => {
      let state = createInitialRegistries();
      state = (register as any)(state, "dock", "/p", { title: "a" }, "static");
      state = (register as any)(state, "dock", "/p", { icon: "b" }, "dynamic");
      const resolveCached = createResolverCache();

      const first = resolveCached("dock", state.dock["/p"]);
      assert.equal(resolveCached("dock", state.dock["/p"]), first);

      state = (register as any)(state, "dock", "/p", { icon: "c" }, "dynamic");
      const next = resolveCached("dock", state.dock["/p"]);
      assert.notEqual(next, first);
      assert.deepEqual(next, { icon: "c", title: "a" });
    });
  });
});

describe("registry store", () => {
  function countNotifications(store, type, key) {
    const calls = { count: 0 };
    store.subscribe(type, key, () => {
      calls.count += 1;
    });
    return calls;
  }

  describe("registry store: registration handles", () => {
    test("register exposes the value and returns an active handle", () => {
      const store = createRegistryStore();
      const handle = store.register("modal", "confirm", { title: "Sure?" });
      assert.equal(handle.status, "active");
      assert.equal(handle.active, true);
      assert.equal(handle.source, "dynamic");
      assert.deepEqual(store.getSnapshot("modal", "confirm"), {
        title: "Sure?",
      });
    });

    test("dispose removes the value once; later calls are no-ops", () => {
      const store = createRegistryStore();
      const handle = store.register("modal", "confirm", { title: "Sure?" });
      assert.equal(handle.dispose(), true);
      assert.equal(handle.status, "disposed");
      assert.equal(store.getSnapshot("modal", "confirm"), undefined);
      assert.equal(handle.dispose(), false);
      assert.equal(handle(), false, "the handle is callable as dispose");
    });

    test("a newer registration from the same owner supersedes the old handle", () => {
      const store = createRegistryStore();
      const first = store.register(
        "modal",
        "m",
        { v: 1 },
        { instanceId: "page" },
      );
      const second = store.register(
        "modal",
        "m",
        { v: 2 },
        { instanceId: "page" },
      );
      assert.equal(first.status, "superseded");
      assert.equal(second.status, "active");

      assert.equal(
        first.dispose(),
        false,
        "disposing a superseded handle reports that nothing was removed",
      );
      assert.deepEqual(
        store.getSnapshot("modal", "m"),
        { v: 2 },
        "a stale handle cannot remove the newer value",
      );
      assert.equal(second.status, "active");
    });

    test("update re-registers under the same owner and returns the new handle", () => {
      const store = createRegistryStore();
      const handle = store.register("modal", "m", { v: 1 }, "user", {
        priority: 7,
      });
      const next = handle.update({ v: 2 });
      assert.notEqual(next, handle);
      assert.equal(next.priority, 7);
      assert.equal(next.source, "user");
      assert.deepEqual(store.getSnapshot("modal", "m"), { v: 2 });
      assert.equal(
        handle.update({ v: 3 }).status,
        "rejected",
        "a used handle cannot update again",
      );
    });

    test("registering an unchanged value is ignored", () => {
      const store = createRegistryStore();
      store.register("modal", "m", { v: 1 });
      const calls = countNotifications(store, "modal", "m");
      const handle = store.register("modal", "m", { v: 1 });
      assert.equal(handle.status, "ignored");
      assert.equal(calls.count, 0);
    });

    test("stored values are copies: mutating the input later does not leak in", () => {
      const store = createRegistryStore();
      const input = { nested: { title: "a" }, list: [1] };
      store.register("modal", "m", input);
      input.nested.title = "mutated";
      input.list.push(2);
      assert.deepEqual(store.getSnapshot("modal", "m"), {
        nested: { title: "a" },
        list: [1],
      });
    });
  });

  describe("registry store: validation", () => {
    test("invalid targets are rejected", () => {
      const store = createRegistryStore();
      assert.equal(store.register("NOPE", "x", {}).status, "rejected");
      assert.equal(store.register("dock", "no-slash", {}).status, "rejected");
      assert.equal(store.getSnapshot("dock", "no-slash"), undefined);
    });

    test("strict validation rejects invalid values", () => {
      const store = createRegistryStore();
      const handle = store.register(
        "dock",
        "/p",
        { width: "wide" },
        { validation: "strict" },
      );
      assert.equal(handle.status, "rejected");
      assert.equal(handle.reason, "invalid-value");
      assert.equal(store.getSnapshot("dock", "/p"), undefined);
    });

    test("CURRENT BEHAVIOR: default (warn) validation stores invalid values silently", () => {
      const store = createRegistryStore();
      const handle = store.register("dock", "/p", { width: "wide" });
      assert.equal(handle.status, "active");
      assert.deepEqual(store.getSnapshot("dock", "/p"), { width: "wide" });
    });
  });

  describe("registry store: subscriptions and snapshots", () => {
    test("key listeners only fire for their key; type listeners fire for any key", () => {
      const store = createRegistryStore();
      const a = countNotifications(store, "modal", "a");
      const b = countNotifications(store, "modal", "b");
      const type = countNotifications(store, "modal", null);
      const other = countNotifications(store, "dock", null);

      store.register("modal", "a", { v: 1 });
      assert.deepEqual(
        [a.count, b.count, type.count, other.count],
        [1, 0, 1, 0],
      );

      store.unregister("modal", "a");
      assert.deepEqual(
        [a.count, b.count, type.count, other.count],
        [2, 0, 2, 0],
      );
    });

    test("unsubscribe stops notifications", () => {
      const store = createRegistryStore();
      let count = 0;
      const unsubscribe = store.subscribe("modal", "a", () => (count += 1));
      unsubscribe();
      store.register("modal", "a", { v: 1 });
      assert.equal(count, 0);
    });

    test("a throwing listener does not block other listeners", () => {
      const store = createRegistryStore();
      let reached = false;
      store.subscribe("modal", "a", () => {
        throw new Error("boom");
      });
      store.subscribe("modal", "a", () => (reached = true));
      store.register("modal", "a", { v: 1 });
      assert.equal(reached, true);
    });

    test("value snapshots keep identity until their own key changes", () => {
      const store = createRegistryStore();
      store.register("modal", "a", { v: 1 });
      const snapshot = store.getSnapshot("modal", "a");
      assert.equal(store.getSnapshot("modal", "a"), snapshot);

      store.register("modal", "b", { v: 2 });
      assert.equal(
        store.getSnapshot("modal", "a"),
        snapshot,
        "unrelated key keeps identity",
      );

      store.register("modal", "a", { v: 3 });
      assert.notEqual(store.getSnapshot("modal", "a"), snapshot);
    });

    test("entries snapshot is frozen and stable until the type changes", () => {
      const store = createRegistryStore();
      store.register("modal", "a", { v: 1 });
      const entries = store.getEntriesSnapshot("modal");
      assert.ok(Object.isFrozen(entries));
      assert.deepEqual(entries, { a: { v: 1 } });
      assert.equal(store.getEntriesSnapshot("modal"), entries);

      store.register("dock", "/p", {});
      assert.equal(
        store.getEntriesSnapshot("modal"),
        entries,
        "other types do not invalidate",
      );

      store.register("modal", "b", { v: 2 });
      assert.deepEqual(store.getEntriesSnapshot("modal"), {
        a: { v: 1 },
        b: { v: 2 },
      });
    });
  });

  describe("registry store: batches, initial entries, transactions", () => {
    test("batch commits once and notifies each changed key once", () => {
      const store = createRegistryStore();
      const a = countNotifications(store, "modal", "a");
      const type = countNotifications(store, "modal", null);

      const applied = store.batch((queue) => {
        queue.register("modal", "a", { v: 1 });
        queue.register("modal", "a", { v: 2 });
        queue.register("modal", "b", { v: 1 });
        queue.unregister("modal", "missing");
      });

      assert.equal(applied, 3);
      assert.equal(a.count, 1);
      assert.equal(type.count, 1);
      assert.deepEqual(store.getSnapshot("modal", "a"), { v: 2 });
    });

    test("a batch whose net effect on a key is nothing does not notify that key", () => {
      const store = createRegistryStore();
      const a = countNotifications(store, "modal", "a");
      const type = countNotifications(store, "modal", null);
      store.batch((queue) => {
        queue.register("modal", "a", { v: 1 });
        queue.unregister("modal", "a");
      });
      assert.equal(a.count, 0);
      assert.equal(type.count, 0);
    });

    test("initial entries register as static and are overridden by dynamic ones", () => {
      const store = createRegistryStore([
        { type: "modal", items: { m: { v: "static" } } } as any,
      ]);
      assert.deepEqual(store.getSnapshot("modal", "m"), { v: "static" });

      const handle = store.register("modal", "m", { v: "dynamic" });
      assert.deepEqual(store.getSnapshot("modal", "m"), { v: "dynamic" });

      handle.dispose();
      assert.deepEqual(
        store.getSnapshot("modal", "m"),
        { v: "static" },
        "falls back to static",
      );
    });

    test("initial entries that fail validation are skipped", () => {
      const store = createRegistryStore([
        { type: "dock", items: { "no-slash": {}, "/ok": {} } } as any,
      ]);
      assert.equal(store.getSnapshot("dock", "no-slash"), undefined);
      assert.deepEqual(store.getSnapshot("dock", "/ok"), {});
    });

    test("transaction applies all operations together", () => {
      const store = createRegistryStore();
      const type = countNotifications(store, "modal", null);
      const result = store.transaction((tx) => {
        tx.register("modal", "a", { v: 1 });
        tx.register("modal", "b", { v: 2 });
      });
      assert.equal(result.status, "committed");
      assert.equal(result.applied, 2);
      assert.equal(type.count, 1);
    });

    test("a throwing transaction applies nothing and rethrows", () => {
      const store = createRegistryStore();
      assert.throws(
        () =>
          store.transaction((tx) => {
            tx.register("modal", "a", { v: 1 });
            throw new Error("abort");
          }),
        /abort/,
      );
      assert.equal(store.getSnapshot("modal", "a"), undefined);
    });
  });
});

describe("registry provider identity", () => {
  test("registry provider does not re-render consumers when the parent re-renders", async () => {
    let renders = 0;
    let bump: () => void = () => {};

    function Consumer() {
      useRegistryActions();
      renders += 1;
      return null;
    }
    const child = h(Consumer);

    function Parent() {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      return h(RegistryProvider, null, child);
    }

    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(h(Parent)));
    for (let i = 0; i < 3; i += 1) await act(async () => bump());
    await act(async () => root.unmount());
    container.remove();

    assert.equal(renders, 1);
  });
});
