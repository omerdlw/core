import "../../../support/dom.ts";
import "../../../support/animations.ts";

import assert from "node:assert/strict";
import { afterEach, describe, test } from "node:test";
import { act, createElement as h, useEffect, useState } from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import { dockTheme } from "../../../../src/modules/dock/constants.ts";
import {
  useDockActions,
  useDockSelector,
} from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import { useSurfaceResident } from "../../../../src/modules/dock/residents/hooks.ts";
import type {
  DockActions,
  ResolvedSurfaceEntry,
} from "../../../../src/modules/dock/types/index.ts";
import {
  defineTheme,
  ThemeProvider,
} from "../../../../src/react/theme/index.ts";
import { dockMotion } from "../../../support/motion/dock.ts";
import { registryDefinitions } from "../../../support/registry.ts";
import { render } from "../../../support/render.ts";
import { navigationTestState } from "../../../support/router.ts";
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

const STEP = { duration: 0.02 };
const SLOW = { duration: 0.6 };
const makeThemes = (residentExit = STEP) => [
  defineTheme(dockTheme, {
    slots: new Proxy({}, { get: () => "" }),
    styles: { resident: { minWidth: 400 } },
    motion: {
      ...dockMotion,
      scene: {
        shell: STEP,
        card: STEP,
        layer: {
          enter: { opacity: 0 },
          visible: { opacity: 1, timing: STEP },
          hidden: { opacity: 0, timing: STEP },
          exit: { opacity: 0, timing: STEP },
        },
        resident: {
          hidden: { opacity: 0 },
          visible: { opacity: 1, timing: STEP },
          exit: { opacity: 0, timing: residentExit },
        },
      },
    },
  } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

interface CounterProps {
  close: (result?: unknown) => void;
  name: string;
}

const finish = new Map<string, (result?: unknown) => void>();

function Counter({ close, name }: CounterProps) {
  const [count, setCount] = useState(0);
  useSurfaceResident(`${name} at ${count}`);
  useEffect(() => {
    finish.set(name, close);
  });
  return h(
    "button",
    { "data-counter": name, onClick: () => setCount((value) => value + 1) },
    `${name}:${count}`,
  );
}

const counter = (name: string, resident: unknown = { key: name }) =>
  ({
    component: Counter,
    props: { name },
    resident,
    title: name,
  }) as never;

async function mountDock(themes = makeThemes()) {
  const dock: {
    actions: DockActions;
    open: ResolvedSurfaceEntry[];
    residents: ResolvedSurfaceEntry[];
  } = { actions: null as never, open: [], residents: [] };
  function Probe() {
    const actions = useDockActions();
    const open = useDockSelector((state) => state.surfaceStack);
    const residents = useDockSelector((state) => state.residentSurfaces);
    useEffect(() => {
      Object.assign(dock, { actions, open, residents });
    });
    return null;
  }
  const tree = () =>
    h(
      RegistryProvider,
      {
        definitions: registryDefinitions,
        initialEntries: [
          { type: "dock", items: { "/": { path: "/", title: "Home" } } },
        ],
      },
      h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
    );
  const view = await render(tree());
  await wait(60);
  const unmount = () => view.unmount();
  const goTo = async (pathname: string) => {
    navigationTestState.pathname = pathname;
    await view.rerender(tree());
    await wait(80);
  };
  return { dock, goTo, unmount };
}

const stack = () => document.getElementById("dock-card-stack")!;
const chips = () => [
  ...stack().querySelectorAll<HTMLButtonElement>(
    "[data-dock-residents] button",
  ),
];
const sides = () =>
  Object.fromEntries(
    ["left", "right", "top"].map((side) => [
      side,
      [
        ...stack().querySelectorAll(
          `[data-side="${side}"] button > span:first-child`,
        ),
      ].map(({ textContent }) => textContent),
    ]),
  );
const counterButton = (name: string) =>
  stack().querySelector<HTMLButtonElement>(`[data-counter="${name}"]`);

async function open(dock: { actions: DockActions }, input: never) {
  let result: Promise<unknown> = Promise.resolve();
  await act(async () => {
    result = dock.actions.openSurface(input);
  });
  await wait(80);
  return { result };
}

describe("dock resident surfaces", () => {
  afterEach(() => {
    navigationTestState.pathname = "/";
  });

  test("a route change puts a resident away and closes any other surface", async () => {
    const { dock, goTo } = await mountDock();
    await open(dock, counter("trip"));
    await act(async () => counterButton("trip")!.click());
    await goTo("/elsewhere");
    assert.equal(dock.residents.length, 1);
    assert.equal(counterButton("trip")!.textContent, "trip:1");
    const { result } = await open(dock, counter("page", false));
    await goTo("/");
    assert.equal(((await result) as { reason: string }).reason, "dock");
    assert.equal(dock.open.length, 0);
    assert.equal(dock.residents.length, 1);
  });

  test("a minimized surface keeps running and comes back with its state", async () => {
    const { dock } = await mountDock();
    let settled: unknown = "pending";
    const { result } = await open(dock, counter("seats"));
    void result.then((value) => {
      settled = value;
    });
    await act(async () => counterButton("seats")!.click());
    await act(async () => counterButton("seats")!.click());
    const mounted = counterButton("seats");

    await act(async () => {
      assert.equal(dock.actions.minimizeSurface(), true);
    });
    await wait(80);
    assert.equal(dock.open.length, 0);
    assert.equal(dock.residents.length, 1);
    assert.equal(settled, "pending", "the opener keeps waiting");
    assert.equal(counterButton("seats"), mounted, "the view stays mounted");
    assert.equal(chips().length, 1);
    assert.match(chips()[0].textContent, /seats at 2/);

    await act(async () => mounted!.click());
    assert.match(
      chips()[0].textContent,
      /seats at 3/,
      "the resident shows live content",
    );

    await act(async () => chips()[0].click());
    await wait(120);
    assert.equal(dock.residents.length, 0);
    assert.equal(chips().length, 0);
    assert.equal(counterButton("seats"), mounted);
    assert.equal(counterButton("seats")!.textContent, "seats:3");
    assert.equal(
      mounted!.closest("[data-dock-layer]")!.getAttribute("data-dock-layer"),
      "active",
    );

    await act(async () => finish.get("seats")!({ success: true }));
    assert.deepEqual(settled, { success: true });
    assert.equal(dock.open.length, 0);
  });

  test("Escape and a click outside put a resident away and close any other surface", async () => {
    const { dock } = await mountDock();
    await open(dock, counter("draft"));
    await act(async () => {
      document.body.dispatchEvent(
        new Event("pointerdown", { bubbles: true, cancelable: true }),
      );
      document.body.dispatchEvent(
        new Event("mousedown", { bubbles: true, cancelable: true }),
      );
    });
    await wait(80);
    assert.equal(dock.residents.length, 1);

    await act(async () => {
      dock.actions.restoreSurface(dock.residents[0].id);
    });
    await wait(80);
    await act(async () => {
      document.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }),
      );
    });
    await wait(80);
    assert.equal(dock.residents.length, 1);

    const { result } = await open(dock, counter("plain", false));
    await act(async () => {
      assert.equal(dock.actions.minimizeSurface(), false);
      dock.actions.closeAllSurfaces("closed");
    });
    assert.equal(await result, "closed");
    assert.equal(dock.residents.length, 1, "closing leaves residents alone");
  });

  test("a resident can finish on its own while another surface is open", async () => {
    const { dock } = await mountDock();
    const { result } = await open(dock, counter("hold"));
    await act(async () => {
      dock.actions.minimizeSurface();
    });
    await open(dock, counter("other", false));
    await act(async () => finish.get("hold")!("expired"));
    assert.equal(await result, "expired");
    await wait(80);
    assert.equal(dock.residents.length, 0);
    assert.equal(chips().length, 0);
    assert.equal(counterButton("hold"), null);
    assert.equal(dock.open.length, 1, "the open surface is untouched");
  });

  test("opening the same key brings the resident back instead of a copy", async () => {
    const { dock } = await mountDock();
    const first = await open(dock, counter("cart"));
    await act(async () => counterButton("cart")!.click());
    await act(async () => {
      dock.actions.minimizeSurface();
    });
    await wait(80);
    const second = await open(dock, counter("cart"));
    assert.equal(second.result, first.result);
    assert.equal(dock.residents.length, 0);
    assert.equal(counterButton("cart")!.textContent, "cart:1");
  });

  test("restoring one resident puts the open one away, and five is the limit", async () => {
    const { dock } = await mountDock();
    for (const name of ["a", "b", "c", "d", "e"]) {
      await open(dock, counter(name));
      await act(async () => {
        assert.equal(dock.actions.minimizeSurface(), true);
      });
      await wait(80);
    }
    assert.equal(chips().length, 5);
    assert.deepEqual(sides(), {
      left: ["b", "d"],
      right: ["a", "c"],
      top: ["e"],
    });
    const { result } = await open(dock, counter("f"));
    assert.deepEqual(
      sides(),
      { left: ["b", "d"], right: ["a", "c"], top: [] },
      "an open surface covers the place above the dock",
    );
    await act(async () => {
      assert.equal(dock.actions.minimizeSurface(), false);
      dock.actions.closeSurface("full");
    });
    assert.equal(await result, "full");
    await wait(80);
    assert.deepEqual(sides().top, ["e"]);

    const restore = (name: string) =>
      act(async () => {
        dock.actions.restoreSurface(
          dock.residents.find(({ title }) => title === name)!.id,
        );
      });
    await restore("a");
    await wait(80);
    await restore("b");
    await wait(120);
    assert.deepEqual(
      dock.open.map((entry) => entry.title),
      ["b"],
    );
    assert.deepEqual(
      sides(),
      { left: ["d"], right: ["a", "c"], top: [] },
      "everyone goes back to their own place",
    );
  });

  test("a surface opened over a resident closes with it when put away", async () => {
    const { dock } = await mountDock();
    await open(dock, counter("root"));
    const { result } = await open(dock, counter("picker", false));
    await act(async () => {
      assert.equal(dock.actions.minimizeSurface(), true);
    });
    await wait(80);
    assert.equal(((await result) as { cancelled: boolean }).cancelled, true);
    assert.deepEqual(
      dock.residents.map((entry) => entry.title),
      ["root"],
    );
  });

  test("a moved resident leaves no copy behind, one brought back plays its exit", async () => {
    const { dock } = await mountDock(makeThemes(SLOW));
    await open(dock, counter("draft"));
    await act(async () => {
      dock.actions.minimizeSurface();
    });
    await wait(80);
    const [start] = chips();
    assert.equal(
      start.closest("[data-side]")!.getAttribute("data-side"),
      "right",
    );

    for (const [key, side] of [
      ["ArrowLeft", "top"],
      ["ArrowRight", "right"],
      ["ArrowLeft", "top"],
    ]) {
      await act(async () => {
        chips()[0].dispatchEvent(
          new KeyboardEvent("keydown", {
            bubbles: true,
            cancelable: true,
            key,
          }),
        );
      });
      await wait(100);
      assert.deepEqual(
        chips().map((chip) =>
          chip.closest("[data-side]")!.getAttribute("data-side"),
        ),
        [side],
        "only the button in the new place is left",
      );
    }

    await act(async () => chips()[0].click());
    await wait(100);
    assert.equal(chips().length, 1, "it is still leaving");
    await wait(800);
    assert.equal(chips().length, 0);
  });

  test("a dock that goes away mid-drag stops following the pointer", async () => {
    const view = await mountDock();
    await open(view.dock, counter("held"));
    await act(async () => {
      view.dock.actions.minimizeSurface();
    });
    await wait(80);
    const [chip] = chips();
    const pointer = (target: EventTarget, type: string, clientX: number) =>
      act(async () => {
        target.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            button: 0,
            clientX,
            isPrimary: true,
            pointerId: 1,
          }),
        );
      });
    await pointer(chip, "pointerdown", 0);
    await pointer(window, "pointermove", 60);
    const frame = chip.parentElement!;
    assert.match(frame.style.translate, /^60px/);
    await view.unmount();
    await pointer(window, "pointermove", 120);
    assert.match(frame.style.translate, /^60px/);
  });
});
