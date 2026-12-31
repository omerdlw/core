import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, mock, test } from "node:test";
import { act, createElement as h } from "react";

import {
  defineMotion,
  retimeModuleMotion,
} from "../../../src/foundation/utils/tempo.ts";
import { DockCardBanner } from "../../../src/modules/dock/card/banner.tsx";
import { dockTheme } from "../../../src/modules/dock/constants.ts";
import {
  DOCK_IMMEDIATE_SURFACE_TIMINGS,
  getDockCardDelay,
  getDockLayoutTransition,
  useDockSurfaceTimings,
} from "../../../src/modules/dock/motion.ts";
import {
  DockSurfaceShell,
  isSwipeDismissGesture,
} from "../../../src/modules/dock/surface/shell.tsx";
import { getDockItemCardProps } from "../../../src/modules/dock/theme.ts";
import type { DockMotion } from "../../../src/modules/dock/types/index.ts";
import { defineTheme, ThemeProvider } from "../../../src/react/theme/index.ts";
import { dockMotion } from "../../support/motion/dock.ts";
import { render, renderHook } from "../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../support/themes.ts";

function withDockMotion(motion: DockMotion, tempo = 1) {
  const slots = new Proxy({}, { get: () => "" });
  const themes = [
    defineTheme(dockTheme, { slots, motion } as never),
    primitivesThemeConfig,
    ambientThemeConfig,
  ];
  return function Themed({ children }: { children?: React.ReactNode }) {
    return h(
      ThemeProvider,
      { themes, motion: defineMotion({ tempo }) },
      children,
    );
  };
}

const tuned: DockMotion = {
  ...dockMotion,
  opacity: { banner: 0.4, description: 0.3 },
  drag: { ...dockMotion.drag, dismiss: { offset: 20, velocity: 100 } },
  deck: {
    ...dockMotion.deck,
    breadcrumbOffset: -12,
    fullscreenOpacity: 0.25,
    origin: "50% 0%",
    stacking: {
      collapsed: { offsetY: -6, scale: 0.9, opacityStep: 0.1, opacityMin: 0.5 },
      expanded: { offsetY: -50 },
      shelf: { offsetY: -30, scale: 0.8 },
      visible: { stack: 4, extensions: 3, status: 2 },
    },
  },
};

describe("dock surface timing", () => {
  test("surfaces open and close without phase timers", async () => {
    const view = await renderHook(() => useDockSurfaceTimings(), {
      wrapper: withDockMotion(tuned),
    });
    assert.deepEqual(view.result.current, DOCK_IMMEDIATE_SURFACE_TIMINGS);
  });

  test("the layout transition is scoped to layout moves", () => {
    assert.equal(getDockLayoutTransition(tuned), tuned.transitions.layout);
  });
});

describe("dock deck", () => {
  test("card positions, depth fade and shelf come from the theme's stacking", () => {
    const common = { theme: { slots: {}, styles: {} } as never };
    const props = (options: object) =>
      getDockItemCardProps({
        ...common,
        stacking: dockMotion.deck.stacking,
        ...options,
      } as never).motionValues;

    assert.deepEqual(props({ position: 2 }), {
      y: -20,
      scale: 0.88 ** 2,
      opacity: 0.6,
    });
    assert.deepEqual(props({ position: 1, expanded: true }), {
      y: -72,
      scale: 1,
      opacity: 1,
    });
    assert.deepEqual(props({ position: 1, hasExtensions: true }), {
      y: -42,
      scale: 0.94,
      opacity: 1,
    });
    assert.equal(props({ position: 3 }).opacity, 0);

    const custom = (options: object) =>
      props({ stacking: tuned.deck.stacking, ...options });
    assert.deepEqual(custom({ position: 2 }), {
      y: -12,
      scale: 0.9 ** 2,
      opacity: 0.8,
    });
    assert.equal(custom({ position: 1, expanded: true }).y, -50);
    assert.deepEqual(custom({ position: 1, hasExtensions: true }), {
      y: -30,
      scale: 0.8,
      opacity: 1,
    });
    assert.equal(custom({ position: 3 }).opacity, 0.7);
    assert.equal(custom({ position: 4 }).opacity, 0);
  });

  test("card staggers still come from the timings", () => {
    assert.equal(
      getDockCardDelay(dockMotion, 1),
      dockMotion.timings.expandStagger,
    );
  });
});

describe("dock motion under tempo and reduced motion", () => {
  const faster = { reduced: false, tempo: 2 };
  const reduced = { reduced: true, tempo: 1 };

  test("tempo stretches the shell, never where the deck rests", () => {
    const slow = retimeModuleMotion(dockMotion, faster);
    const shell = (motion: typeof dockMotion) =>
      (motion.scene.shell as { duration: number }).duration;
    assert.equal(shell(slow), shell(dockMotion) * 2);
    assert.deepEqual(slow.deck.stacking, dockMotion.deck.stacking);
    assert.equal(slow.deck.breadcrumbOffset, dockMotion.deck.breadcrumbOffset);
    assert.deepEqual(slow.drag.dismiss, dockMotion.drag.dismiss);
    assert.deepEqual(slow.opacity, dockMotion.opacity);
  });

  test("reduced motion collapses the transitions, not the geometry", () => {
    const calm = retimeModuleMotion(dockMotion, reduced);
    assert.deepEqual(calm.deck.stacking, dockMotion.deck.stacking);
    assert.deepEqual(calm.drag.dismiss, dockMotion.drag.dismiss);
    assert.deepEqual(calm.opacity, dockMotion.opacity);
    assert.notDeepEqual(calm.transitions.layout, dockMotion.transitions.layout);
  });
});

describe("dock rendering from the theme", () => {
  const banner = (props: object = {}) =>
    h(DockCardBanner, { bannerUrl: "/banner.png", ...props } as never);
  const imageOpacity = (container: HTMLElement) =>
    container.querySelector('[style*="background-image"]')!.style.opacity;

  test("the banner rests at the theme's opacity", async () => {
    const dock = await render(h(withDockMotion(dockMotion), null, banner()));
    assert.equal(imageOpacity(dock.container), "0.95");
    const other = await render(h(withDockMotion(tuned), null, banner()));
    assert.equal(imageOpacity(other.container), "0.4");
  });

  test("a page's own banner opacity still wins over the theme's", async () => {
    const view = await render(
      h(withDockMotion(tuned), null, banner({ bannerOpacity: 0.6 })),
    );
    assert.equal(imageOpacity(view.container), "0.6");
  });

  test("a swipe counts past the theme's distance or speed", () => {
    const swipe = (motion: DockMotion, y: number, vy: number) =>
      isSwipeDismissGesture(
        { offset: { x: 0, y }, velocity: { x: 0, y: vy } },
        motion.drag.dismiss,
      );
    assert.equal(swipe(dockMotion, 60, 100), false);
    assert.equal(swipe(dockMotion, 70, 100), true);
    assert.equal(swipe(dockMotion, 10, 450), true);
    assert.equal(swipe(tuned, 25, 0), true);
    assert.equal(swipe(tuned, 15, 90), false);
  });

  test("dragging a surface down past the distance dismisses it", async () => {
    const onClose = mock.fn();
    const view = await render(
      h(
        withDockMotion(dockMotion),
        null,
        h(DockSurfaceShell, { onClose }, "body"),
      ),
    );
    const surface = view.container.querySelector('[role="dialog"]')!;
    const pointer = (target: EventTarget, type: string, clientY: number) =>
      act(async () => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            button: 0,
            clientY,
            isPrimary: true,
            pointerId: 1,
          }),
        );
      });

    await pointer(surface, "pointerdown", 0);
    await pointer(window, "pointermove", 90);
    await pointer(window, "pointerup", 90);
    assert.equal(onClose.mock.callCount(), 1);
  });
});
