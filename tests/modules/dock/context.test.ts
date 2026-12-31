import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createElement as h } from "react";

import {
  PageControllerProvider,
  RegistryProvider,
  usePage,
} from "../../../src/core/kernel/index.ts";
import { useDockConfig } from "../../../src/modules/dock/hooks.ts";
import {
  useDockActions,
  useDockContextActions,
  useDockGuard,
  useDockHud,
  useDockSelector,
  useDockState,
} from "../../../src/modules/dock/index.ts";
import { DockProvider } from "../../../src/modules/dock/provider.tsx";
import { createDockScheduler } from "../../../src/modules/dock/utils.ts";
import { createRoot } from "../../support/router.ts";

describe("dock context", () => {
  function createTestScheduler() {
    return createDockScheduler({
      cancelFrame: (id) => clearTimeout(id),
      requestFrame: (callback) => setTimeout(() => callback(Date.now()), 16),
    });
  }

  async function render(element) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(element));
    return {
      unmount: () => act(async () => root.unmount()),
    };
  }

  async function advance(ms, step = 50) {
    for (let elapsed = 0; elapsed < ms; elapsed += step) {
      await act(async () => mock.timers.tick(step));
    }
  }

  function createProbes() {
    const log = {
      actionIdentities: new Set(),
      actionsRenders: 0,
      latestState: null,
      selectorRenders: 0,
      stateRenders: 0,
    };
    let actions = null;

    function ActionsProbe() {
      const value = useDockActions();
      log.actionsRenders += 1;
      log.actionIdentities.add(value);
      actions = value as any;
      return null;
    }
    function StateProbe() {
      log.latestState = useDockState() as any;
      log.stateRenders += 1;
      return null;
    }
    function ExpandedSelectorProbe() {
      useDockSelector((state) => state.expanded);
      log.selectorRenders += 1;
      return null;
    }

    return {
      actions: () => actions,
      log,
      probes: [h(ActionsProbe), h(StateProbe), h(ExpandedSelectorProbe)],
    };
  }

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  describe("DockContext: actions are isolated from dock state", () => {
    test("useDockActions consumers do not re-render on dock state changes", async () => {
      const { actions, log, probes } = createProbes();
      const view = await render(
        h(DockProvider, { scheduler: createTestScheduler() }, ...probes),
      );
      assert.equal(log.actionsRenders, 1);

      await act(async () => (actions()! as any).setSearchQuery("query"));
      await act(async () => (actions()! as any).setDockHeight(48));
      await act(async () => (actions()! as any).expand());

      assert.equal(
        log.actionsRenders,
        1,
        "no re-render for search, height, expand",
      );
      assert.equal(
        log.actionIdentities.size,
        1,
        "the actions object is stable",
      );
      assert.equal(
        log.stateRenders,
        4,
        "state consumers re-render once per change",
      );
      assert.equal((log.latestState! as any).searchQuery, "query");
      assert.equal((log.latestState! as any).dockHeight, 48);
      assert.equal((log.latestState! as any).expanded, true);
      await view.unmount();
    });

    test("actions stay stable through a full surface open/close choreography", async () => {
      const { actions, log, probes } = createProbes();
      const view = await render(
        h(DockProvider, { scheduler: createTestScheduler() }, ...probes),
      );
      function Panel() {
        return null;
      }

      await act(async () => {
        (actions()! as any).openSurface(Panel, { title: "Panel" });
      });
      await advance(3_000);
      assert.equal((log.latestState! as any).surfacePhase, "open");
      assert.equal((log.latestState! as any).isSurfaceOpen, true);

      await act(async () => (actions()! as any).closeAllSurfaces());
      await advance(3_000);
      assert.equal((log.latestState! as any).surfacePhase, "idle");
      assert.equal((log.latestState! as any).isSurfaceOpen, false);

      assert.ok(log.stateRenders > 4, "state consumers followed every phase");
      assert.equal(log.actionsRenders, 1);
      assert.equal(log.actionIdentities.size, 1);
      await view.unmount();
    });

    test("selector consumers re-render only when their slice changes", async () => {
      const { actions, log, probes } = createProbes();
      const view = await render(
        h(DockProvider, { scheduler: createTestScheduler() }, ...probes),
      );
      await act(async () => (actions()! as any).setSearchQuery("x"));
      await act(async () => (actions()! as any).setDockHeight(10));
      assert.equal(log.selectorRenders, 1, "unrelated changes are skipped");

      await act(async () => (actions()! as any).expand());
      assert.equal(log.selectorRenders, 2);
      await view.unmount();
    });
  });

  describe("DockContext: consumers built on it", () => {
    test("usePage does not re-render its page on dock state changes", async () => {
      const bridge = {
        useDockActions,
        useDockContextActions,
        useDockGuard,
        useDockHud,
      };
      let pageRenders = 0;
      let dockActions = null;
      function Page() {
        usePage({ title: "Probe" });
        pageRenders += 1;
        return null;
      }
      function ActionsHandle() {
        dockActions = useDockActions() as any;
        return null;
      }

      const view = await render(
        h(
          RegistryProvider,
          null,
          (h as any)(
            PageControllerProvider,
            { runtimeBridge: bridge },
            h(
              DockProvider,
              { scheduler: createTestScheduler() },
              h(Page),
              h(ActionsHandle),
            ),
          ),
        ),
      );
      const rendersAfterMount = pageRenders;

      await act(async () => (dockActions! as any).setSearchQuery("typing"));
      await act(async () => (dockActions! as any).setDockHeight(64));
      await act(async () => (dockActions! as any).expand());
      assert.equal(pageRenders, rendersAfterMount);
      await view.unmount();
    });

    test("useDockConfig reads dock state from the store inside a provider", async () => {
      let config = null;
      let actions = null;
      function Probe() {
        config = useDockConfig() as any;
        actions = useDockActions() as any;
        return null;
      }
      const view = await render(
        h(
          RegistryProvider,
          null,
          h(DockProvider, { scheduler: createTestScheduler() }, h(Probe)),
        ),
      );
      assert.deepEqual(
        [(config! as any).expanded, (config! as any).dockHeight],
        [false, 0],
      );

      await act(async () => (actions! as any).expand());
      await act(async () => (actions! as any).setDockHeight(32));
      assert.deepEqual(
        [(config! as any).expanded, (config! as any).dockHeight],
        [true, 32],
      );
      await view.unmount();
    });

    test("useDockConfig falls back to inert values outside a provider", async () => {
      let config = null;
      function Probe() {
        config = useDockConfig() as any;
        return null;
      }
      const view = await render(h(RegistryProvider, null, h(Probe)));
      assert.equal((config! as any).expanded, false);
      assert.equal((config! as any).dockHeight, 0);
      assert.equal(await (config! as any).navigate("/x"), false);
      await view.unmount();
    });
  });
});
