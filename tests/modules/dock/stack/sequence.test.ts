import "../../../support/dom.ts";
import "../../../support/animations.ts";

import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { act, createElement as h, useEffect } from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import { dockTheme } from "../../../../src/modules/dock/constants.ts";
import { useDockActions } from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import {
  DOCK_SEQUENCE_PHASE,
  getNextSequenceState,
  getShellProgress,
} from "../../../../src/modules/dock/stack/sequence.ts";
import type { DockActions } from "../../../../src/modules/dock/types/index.ts";
import {
  defineTheme,
  ThemeProvider,
} from "../../../../src/react/theme/index.ts";
import { dockMotion } from "../../../support/motion/dock.ts";
import { registryDefinitions } from "../../../support/registry.ts";
import { render } from "../../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../../support/themes.ts";

const wait = async (ms: number) => {
  for (let spent = 0; spent < ms; spent += 20) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
};

describe("dock scene sequence steps", () => {
  test("a change waits for a shown layer to leave, and goes straight to resizing otherwise", () => {
    const first = getNextSequenceState(null, "route");
    assert.equal(first.phase, DOCK_SEQUENCE_PHASE.IDLE);
    const opening = getNextSequenceState(first, "surface:a");
    assert.equal(opening.phase, DOCK_SEQUENCE_PHASE.LEAVING);
    assert.equal(opening.leavingKey, "route");
    assert.equal(opening.isHeaderShown, false);
    const quick = getNextSequenceState(opening, "surface:b");
    assert.equal(quick.phase, DOCK_SEQUENCE_PHASE.RESIZING);
    assert.equal(quick.leavingKey, null);
  });

  test("shell progress follows the larger move in either direction", () => {
    const from = { height: 100, width: 520 };
    assert.equal(
      getShellProgress(
        from,
        { height: 300, width: 520 },
        { height: 200, width: 520 },
      ),
      0.5,
    );
    assert.equal(
      getShellProgress(
        { height: 300, width: 560 },
        { height: 100, width: 520 },
        { height: 150, width: 530 },
      ),
      0.75,
    );
    assert.equal(getShellProgress(from, from, from), 1);
  });
});

describe("dock scene sequence renders", () => {
  const offsetHeight = Object.getOwnPropertyDescriptor(
    HTMLElement.prototype,
    "offsetHeight",
  );
  const resizeObserver = Object.getOwnPropertyDescriptor(
    globalThis,
    "ResizeObserver",
  );

  before(() => {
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
  });

  after(() => {
    if (offsetHeight)
      Object.defineProperty(
        HTMLElement.prototype,
        "offsetHeight",
        offsetHeight,
      );
    if (resizeObserver)
      Object.defineProperty(globalThis, "ResizeObserver", resizeObserver);
  });

  test("the old view leaves, the dock resizes, then the new view enters", async () => {
    const leave = { duration: 0.4, ease: [0, 0, 1, 1] };
    const themes = [
      defineTheme(dockTheme, {
        slots: new Proxy({}, { get: () => "" }),
        motion: {
          ...dockMotion,
          scene: {
            shell: { duration: 0.06, bounce: 0 },
            card: { duration: 0 },
            sequence: { enterAt: 0.5 },
            layer: {
              enter: { opacity: 0 },
              visible: { opacity: 1, timing: { duration: 0.04 } },
              hidden: { opacity: 0, timing: leave },
              exit: { opacity: 0, timing: leave },
            },
          },
        },
      } as never),
      primitivesThemeConfig,
      ambientThemeConfig,
    ];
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
        {
          definitions: registryDefinitions,
          initialEntries: [
            {
              type: "dock",
              items: { "/": { path: "/", title: "Home" } },
            },
          ],
        },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
      ),
    );
    await wait(150);
    const stack = () => document.getElementById("dock-card-stack")!;
    const height = () => Number.parseFloat(stack().style.height);
    const active = () =>
      stack().querySelector<HTMLElement>('[data-dock-layer="active"]');
    const renders = { list: 0 };
    const header = () =>
      stack().querySelector<HTMLElement>("[data-dock-controls] > *");
    const startHeight = height();

    await act(async () => {
      void actions.current!.openSurface({
        component: () => {
          renders.list += 1;
          return h("div", { "data-height": 300 }, "list");
        },
        id: "list",
        title: "List",
      });
    });
    assert.equal(
      height(),
      startHeight,
      "the dock waits while the old view leaves",
    );
    assert.ok(
      Number(active()?.style.opacity) < 0.01,
      "the new view waits unseen",
    );
    assert.ok(
      Number(header()?.style.opacity) < 0.01,
      "the surface header waits too",
    );

    await wait(1500);
    assert.equal(height(), 320, "the dock reaches the surface size");
    assert.equal(active()?.style.opacity, "1", "the new view is shown");
    assert.equal(header()?.style.opacity, "1", "the header follows the view");
    assert.ok(
      renders.list <= 6,
      `the steps do not redraw the surface each time (${renders.list} renders)`,
    );
  });
  test("a view that steps aside keeps its own width while the next one is wider", async () => {
    const themes = [
      defineTheme(dockTheme, {
        slots: new Proxy({}, { get: () => "" }),
        motion: {
          ...dockMotion,
          scene: {
            shell: { duration: 0.05, ease: [0, 0, 1, 1] },
            card: { duration: 0 },
            layer: {
              enter: { opacity: 0 },
              visible: { opacity: 1, timing: { duration: 0.02 } },
              hidden: { opacity: 0, timing: { duration: 0.3 } },
              exit: { opacity: 0, timing: { duration: 0.3 } },
            },
          },
        },
      } as never),
      primitivesThemeConfig,
      ambientThemeConfig,
    ];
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
        {
          definitions: registryDefinitions,
          initialEntries: [
            {
              type: "dock",
              items: { "/": { path: "/", title: "Home" } },
            },
          ],
        },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
      ),
    );
    await wait(100);
    const stack = () => document.getElementById("dock-card-stack")!;
    const layerOf = (text: string) =>
      [...stack().querySelectorAll<HTMLElement>("[data-dock-layer]")].find(
        (layer) => layer.textContent?.includes(text),
      );

    await act(async () => {
      void actions.current!.openSurface({
        component: () => h("div", { "data-height": 200 }, "narrow"),
        id: "narrow",
        title: "Narrow",
        width: 360,
      });
    });
    await wait(200);
    const narrowWidth = layerOf("narrow")!.style.width;

    await act(async () => {
      void actions.current!.openSurface({
        component: () => h("div", { "data-height": 240 }, "wide"),
        id: "wide",
        title: "Wide",
        width: 600,
      });
    });
    await wait(60);
    const leaving = layerOf("narrow");
    if (leaving) {
      assert.equal(
        leaving.style.width,
        narrowWidth,
        "the view stepping aside does not reflow to the new width",
      );
    }
    assert.notEqual(layerOf("wide")?.style.width, narrowWidth);
  });
});
