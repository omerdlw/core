import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { act, createElement as h, useEffect, useState } from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import { dockTheme } from "../../../../src/modules/dock/constants.ts";
import { useDockActions } from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { defineHud } from "../../../../src/modules/dock/hud/hud.ts";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import { useDockShell } from "../../../../src/modules/dock/stack/use-shell.ts";
import type { DockActions } from "../../../../src/modules/dock/types/index.ts";
import {
  defineTheme,
  ThemeProvider,
} from "../../../../src/react/theme/index.ts";
import { dockMotion } from "../../../support/motion/dock.ts";
import { registryDefinitions } from "../../../support/registry.ts";
import { render, renderHook } from "../../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../../support/themes.ts";

Reflect.deleteProperty(Element.prototype, "animate");

const slots = new Proxy({}, { get: () => "" });
const instant = { duration: 0 };
const sceneMotion = {
  ...dockMotion,
  scene: {
    shell: { duration: 0.06, bounce: 0 },
    card: instant,
    layer: {
      enter: { opacity: 0 },
      visible: { opacity: 1, timing: instant },
      hidden: { opacity: 0, timing: instant },
      exit: { opacity: 0, timing: instant },
    },
  },
};
const themes = [
  defineTheme(dockTheme, { slots, motion: sceneMotion } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

const dockEntries = [
  {
    type: "dock",
    items: {
      "/": { path: "/", title: "Home" },
      "/about": { path: "/about", title: "About" },
    },
  },
];

const settle = () =>
  act(async () => {
    await new Promise((resolve) => setTimeout(resolve, 120));
  });

const probe = (name: string) => () => h("div", { "data-probe": name }, name);
const find = (name: string) => document.querySelector(`[data-probe="${name}"]`);

describe("dock scene engine renders", () => {
  test("opens, pushes, pops and closes surfaces, with a HUD inside", async () => {
    const actions: { current: DockActions | null } = { current: null };
    function Probe() {
      const dock = useDockActions();
      useEffect(() => {
        actions.current = dock;
      });
      return null;
    }
    const hud = defineHud({ component: probe("hud"), id: "probe-hud" });

    await render(
      h(
        RegistryProvider,
        { definitions: registryDefinitions, initialEntries: dockEntries },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
      ),
    );
    await settle();
    const stack = () => document.getElementById("dock-card-stack");
    assert.match(stack()?.style.height ?? "", /px$/);

    await act(async () => {
      void actions.current!.openSurface({
        component: probe("first"),
        id: "first",
        title: "First",
      });
    });
    await settle();
    assert.ok(find("first"), "the first surface is shown");

    await act(async () => {
      void actions.current!.openSurface({
        component: probe("second"),
        id: "second",
        title: "Second",
        width: 560,
      });
    });
    await settle();
    assert.ok(find("second"), "the pushed surface is shown");
    assert.ok(find("first"), "the surface underneath stays mounted");
    assert.equal(
      document.querySelectorAll('[data-dock-layer="active"]').length,
      1,
    );

    await act(async () => {
      hud.show(actions.current!.setHud);
    });
    await settle();
    assert.ok(find("hud"), "a HUD shows inside the open surface");
    assert.ok(find("second"), "the surface stays under the HUD");

    await act(async () => {
      hud.hide(actions.current!.clearHud);
      actions.current!.closeSurface();
    });
    await settle();
    assert.equal(find("second"), null, "the popped surface leaves");
    assert.ok(find("first"));

    await act(async () => actions.current!.closeAllSurfaces());
    await settle();
    await settle();
    assert.equal(find("first"), null, "closing all leaves the route card");
    assert.equal(stack()?.hasAttribute("data-dock-resizing"), false);

    await act(async () => actions.current!.setExpanded(true));
    await settle();
    assert.match(
      stack()?.textContent ?? "",
      /About/,
      "the expanded stack shows the other card",
    );
    await act(async () => actions.current!.setExpanded(false));
    await settle();
    await settle();
    assert.doesNotMatch(stack()?.textContent ?? "", /About/);
  });
});

describe("dock scene engine, turned back halfway", () => {
  test("a view switched back at once leaves one active layer", async () => {
    const actions: { current: DockActions | null } = { current: null };
    function Probe() {
      const dock = useDockActions();
      useEffect(() => {
        actions.current = dock;
      });
      return null;
    }
    await render(
      h(
        RegistryProvider,
        { definitions: registryDefinitions, initialEntries: dockEntries },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
      ),
    );
    await settle();
    await act(async () => {
      void actions.current!.openSurface({
        component: probe("brief"),
        id: "brief",
        title: "Brief",
      });
    });
    await act(async () => actions.current!.closeSurface());
    await settle();
    const active = document.querySelectorAll('[data-dock-layer="active"]');
    assert.equal(active.length, 1);
    assert.ok(!find("brief"), "the view that was turned away is gone");
  });
});

describe("dock scene engine centres its layers", () => {
  /* A look moves a layer with `translate`, so centring may not use it. */
  test("without the property a look writes to", async () => {
    await render(
      h(
        RegistryProvider,
        { definitions: registryDefinitions, initialEntries: dockEntries },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Dock))),
      ),
    );
    await settle();
    const layer = document.querySelector<HTMLElement>("[data-dock-layer]")!;
    assert.equal(layer.style.translate, "");
    assert.equal(layer.style.marginInline, "auto");
    assert.equal(layer.style.left, "-100vw");
    assert.equal(layer.style.right, "-100vw");
  });
});

describe("dock scene engine measures the active surface", () => {
  test("a surface shown again after a pop sizes the dock to itself", async () => {
    const descriptor = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetHeight",
    );
    const observerDescriptor = Object.getOwnPropertyDescriptor(
      globalThis,
      "ResizeObserver",
    );
    class SizeWatcher {
      private readonly watchers: MutationObserver[] = [];
      constructor(private readonly callback: () => void) {}
      observe(element: Element) {
        const watcher = new MutationObserver(() => this.callback());
        watcher.observe(element, {
          attributeFilter: ["data-height"],
          subtree: true,
        });
        this.watchers.push(watcher);
      }
      unobserve() {}
      disconnect() {
        for (const watcher of this.watchers) watcher.disconnect();
      }
    }
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: SizeWatcher,
      writable: true,
    });
    Object.defineProperty(HTMLElement.prototype, "offsetHeight", {
      configurable: true,
      get(this: HTMLElement) {
        if (!this.isConnected || this.closest("[hidden]")) return 0;
        const sized = this.querySelector<HTMLElement>("[data-height]");
        return Number(sized?.dataset.height ?? 0);
      },
    });
    try {
      const actions: { current: DockActions | null } = { current: null };
      function Probe() {
        const dock = useDockActions();
        useEffect(() => {
          actions.current = dock;
        });
        return null;
      }
      const sized = (name: string, height: number) => () =>
        h("div", { "data-probe": name, "data-height": height }, name);
      await render(
        h(
          RegistryProvider,
          { definitions: registryDefinitions, initialEntries: dockEntries },
          h(
            ThemeProvider,
            { themes },
            h(DockProvider, null, h(Probe), h(Dock)),
          ),
        ),
      );
      await settle();
      const height = () =>
        document.getElementById("dock-card-stack")?.style.height ?? "";

      await act(async () => {
        void actions.current!.openSurface({
          component: sized("list", 300),
          id: "list",
          title: "List",
        });
      });
      await settle();
      await settle();
      const listHeight = height();
      assert.match(listHeight, /px$/);

      await act(async () => {
        void actions.current!.openSurface({
          component: sized("detail", 450),
          id: "detail",
          title: "Detail",
        });
      });
      await settle();
      await settle();
      assert.notEqual(
        height(),
        listHeight,
        "the pushed surface resizes the dock",
      );

      await act(async () => actions.current!.closeSurface());
      await settle();
      await settle();
      assert.equal(height(), listHeight, "the list gets its own size back");

      function Loading() {
        const [ready, setReady] = useState(false);
        useEffect(() => {
          const timer = setTimeout(() => setReady(true), 60);
          return () => clearTimeout(timer);
        }, []);
        return h("div", {
          "data-probe": "loading",
          "data-height": ready ? 450 : 100,
        });
      }
      const heights: number[] = [];
      const watch = setInterval(() => {
        heights.push(Number.parseFloat(height()));
      }, 5);
      await act(async () => {
        void actions.current!.openSurface({
          component: Loading,
          id: "loading",
          title: "Loading",
        });
      });
      await settle();
      await settle();
      clearInterval(watch);
      assert.ok(
        Math.min(...heights) >= Number.parseFloat(listHeight),
        "the dock does not dip to a pushed surface's loader",
      );
      assert.equal(height(), "470px");
    } finally {
      if (observerDescriptor)
        Object.defineProperty(globalThis, "ResizeObserver", observerDescriptor);
      if (descriptor)
        Object.defineProperty(
          HTMLElement.prototype,
          "offsetHeight",
          descriptor,
        );
    }
  });
});

describe("dock shell motion", () => {
  test("the shell moves through fractional sizes and rests on whole pixels", async () => {
    const view = await renderHook(() =>
      useDockShell({
        elementRef: { current: null },
        onSettle: () => {},
        transition: instant,
      }),
    );
    const shell = view.result.current;
    act(() => shell.moveTo({ height: 180.6, width: 519.2 }));
    assert.deepEqual([shell.width.get(), shell.height.get()], [520, 181]);
    shell.height.set(301.37);
    assert.equal(shell.height.get(), 301.37);
  });
  test("a held shrink waits, a grow goes at once, and the hold runs out", async () => {
    const view = await renderHook(() =>
      useDockShell({
        elementRef: { current: null },
        onSettle: () => {},
        transition: instant,
      }),
    );
    const shell = view.result.current;
    act(() => shell.moveTo({ height: 408, width: 520 }));
    const hold = performance.now() + 80;
    act(() => shell.moveTo({ height: 136, width: 560 }, hold));
    assert.equal(shell.height.get(), 408, "the loader size is held back");
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    assert.equal(shell.width.get(), 560, "a new width is not held with it");
    assert.equal(shell.height.get(), 408);
    await act(async () => {
      shell.moveTo({ height: 424, width: 560 }, hold);
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
    assert.equal(shell.height.get(), 424, "the content size goes at once");
    act(() => shell.moveTo({ height: 200, width: 560 }, hold));
    assert.equal(shell.height.get(), 424);
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 140));
    });
    assert.equal(shell.height.get(), 200, "a real shrink lands after the hold");
  });
});
