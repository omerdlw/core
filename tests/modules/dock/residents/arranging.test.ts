import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { act, createElement as h, useEffect } from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import {
  DOCK_RESIDENT_PLACES,
  dockTheme,
} from "../../../../src/modules/dock/constants.ts";
import {
  useDockActions,
  useDockSelector,
} from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import { useSurfaceResident } from "../../../../src/modules/dock/residents/hooks.ts";
import { resolveDrop } from "../../../../src/modules/dock/residents/places.ts";
import { arrangeResidents } from "../../../../src/modules/dock/residents/runtime/arrange.ts";
import type {
  DockActions,
  DockOperation,
  ResolvedSurfaceEntry,
} from "../../../../src/modules/dock/types/index.ts";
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

Reflect.deleteProperty(Element.prototype, "animate");

const wait = async (ms: number) => {
  for (let spent = 0; spent < ms; spent += 20) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
};

const STEP = { duration: 0.02 };
const fade = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, timing: STEP },
  exit: { opacity: 0, timing: STEP },
};
const themesFor = (minWidth: number) => [
  defineTheme(dockTheme, {
    slots: new Proxy({}, { get: () => "" }),
    styles: { resident: { minWidth } },
    motion: {
      ...dockMotion,
      scene: {
        shell: STEP,
        card: STEP,
        layer: { enter: { opacity: 0 }, ...fade },
        resident: { ...fade, flung: fade.exit },
      },
    },
  } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

const SIZE = 40;
const GAP = 10;
const DOCK_LEFT = 400;
const DOCK_WIDTH = 200;
const DOCK_TOP = 500;
const getRect = Element.prototype.getBoundingClientRect;
const getRects = Element.prototype.getClientRects;

const toRect = (left: number, top: number, width: number, height: number) =>
  ({
    bottom: top + height,
    height,
    left,
    right: left + width,
    top,
    width,
    x: left,
    y: top,
  }) as DOMRect;

function measure(element: Element): DOMRect {
  if (element.id === "dock-card-stack")
    return toRect(DOCK_LEFT, DOCK_TOP, DOCK_WIDTH, SIZE);
  const side = element.getAttribute("data-side");
  if (side === "left") return toRect(DOCK_LEFT - GAP, DOCK_TOP, 0, SIZE);
  if (side === "right")
    return toRect(DOCK_LEFT + DOCK_WIDTH + GAP, DOCK_TOP, 0, SIZE);
  if (side === "top")
    return toRect(DOCK_LEFT, DOCK_TOP - GAP - SIZE, DOCK_WIDTH, SIZE);
  if (!element.hasAttribute("data-dock-resident")) return toRect(0, 0, 0, 0);
  const parent = element.parentElement!;
  const index = [...parent.querySelectorAll("[data-dock-resident]")].indexOf(
    element,
  );
  const area = measure(parent);
  if (parent.dataset.side === "top")
    return toRect(
      area.left + area.width / 2 - SIZE / 2 + index * (SIZE + 8),
      area.top,
      SIZE,
      SIZE,
    );
  const step = index * (SIZE + 8);
  const left =
    parent.dataset.side === "left"
      ? area.right - SIZE - step
      : area.left + step;
  return toRect(left, area.top, SIZE, SIZE);
}

beforeEach(() => {
  Element.prototype.getBoundingClientRect = function () {
    return measure(this);
  };
  Element.prototype.getClientRects = function () {
    return [measure(this)] as never;
  };
});
afterEach(() => {
  Element.prototype.getBoundingClientRect = getRect;
  Element.prototype.getClientRects = getRects;
  sessionStorage.clear();
});

interface ChipProps {
  discard?: boolean | (() => void);
  name: string;
}

function Chip({ discard, name }: ChipProps) {
  useSurfaceResident(name, { discard });
  return h("p", { "data-chip": name }, name);
}

async function mountDock({ minWidth = 400 } = {}) {
  const dock: {
    actions: DockActions;
    operations: readonly DockOperation[];
    residents: ResolvedSurfaceEntry[];
  } = { actions: null as never, operations: [], residents: [] };
  function Probe() {
    const actions = useDockActions();
    const operations = useDockSelector((state) => state.operations);
    const residents = useDockSelector((state) => state.residentSurfaces);
    useEffect(() => {
      Object.assign(dock, { actions, operations, residents });
    });
    return null;
  }
  const themes = themesFor(minWidth);
  const view = await render(
    h(
      RegistryProvider,
      {
        definitions: registryDefinitions,
        initialEntries: [
          { type: "dock", items: { "/": { path: "/", title: "Home" } } },
        ],
      },
      h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
    ),
  );
  await wait(60);

  const results = new Map<string, unknown>();
  const add = async (
    name: string,
    discard?: ChipProps["discard"],
    undoLabel?: string,
  ) => {
    await act(async () => {
      void dock.actions
        .openSurface({
          component: Chip,
          minimized: true,
          props: { discard, name },
          resident: { key: name, undoLabel },
          title: name,
        } as never)
        .then((result) => results.set(name, result));
    });
    await wait(60);
  };
  const where = () =>
    Object.fromEntries(
      dock.residents.map(({ residentPlace, title }) => [
        title,
        DOCK_RESIDENT_PLACES[residentPlace!] +
          (residentPlace! > 1 && residentPlace! < 4 ? " outer" : ""),
      ]),
    );
  return { add, dock, results, view, where };
}

const present = () => [
  ...document.querySelectorAll<HTMLElement>("[data-dock-resident]"),
];
const chip = (name: string) =>
  present()
    .flatMap((element) => [...element.querySelectorAll("button")])
    .find((button) => button.textContent?.includes(name))!;

const point = (
  target: EventTarget,
  type: string,
  x: number,
  y: number,
  timeStamp = performance.now(),
) => {
  const event = new PointerEvent(type, {
    bubbles: true,
    button: 0,
    cancelable: true,
    clientX: x,
    clientY: y,
    isPrimary: true,
    pointerId: 1,
  });
  Object.defineProperty(event, "timeStamp", { value: timeStamp });
  return act(async () => {
    target.dispatchEvent(event);
  });
};

async function drag(
  name: string,
  by: [number, number],
  { release = true, speed = 0 }: { release?: boolean; speed?: number } = {},
) {
  const button = chip(name);
  await point(button, "pointerdown", 0, 0, 1000);
  await point(window, "pointermove", by[0] / 2, by[1] / 2, 1500);
  const seconds = speed > 0 ? Math.hypot(...by) / 2 / speed : 0.4;
  const end = 1500 + seconds * 1000;
  await point(window, "pointermove", by[0], by[1], end);
  if (!release) return button;
  await point(window, "pointerup", by[0], by[1], end + (speed > 0 ? 1 : 300));
  await act(async () => {
    button.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
  });
  await wait(80);
  return button;
}

const press = async (name: string, key: string) => {
  const button = chip(name);
  await act(async () => {
    button.focus();
    button.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
    );
  });
  await wait(80);
};

describe("arranging residents", () => {
  const none = new Set<number>();
  const at = (...entries: [number, number][]) => new Map(entries);

  test("takes a free place, pushes outward and swaps when a side is full", () => {
    assert.deepEqual(
      [
        ...arrangeResidents(at([1, 0]), none, {
          id: 1,
          index: 0,
          limit: 5,
          side: "left",
        })!,
      ],
      [[1, 1]],
    );
    assert.deepEqual(
      [
        ...arrangeResidents(at([1, 0], [2, 1]), none, {
          id: 1,
          index: 0,
          limit: 5,
          side: "left",
        })!,
      ],
      [
        [1, 1],
        [2, 3],
      ],
    );
    assert.deepEqual(
      [
        ...arrangeResidents(at([1, 0], [2, 1], [3, 3]), none, {
          id: 1,
          index: 1,
          limit: 5,
          side: "left",
        })!,
      ],
      [
        [1, 3],
        [2, 1],
        [3, 0],
      ],
    );
  });

  test("leaves the place of an open surface alone", () => {
    const held = new Set([3]);
    const places = at([1, 0], [2, 1]);
    assert.equal(
      arrangeResidents(places, held, {
        id: 1,
        index: 1,
        limit: 5,
        side: "left",
      }),
      null,
    );
    assert.deepEqual(
      [
        ...arrangeResidents(places, held, {
          id: 1,
          index: 0,
          limit: 5,
          side: "left",
        })!,
      ],
      [
        [1, 1],
        [2, 0],
      ],
    );
  });

  test("reports nothing when nothing changes", () => {
    assert.equal(
      arrangeResidents(at([1, 1]), none, {
        id: 1,
        index: 0,
        limit: 5,
        side: "left",
      }),
      null,
    );
    assert.equal(
      arrangeResidents(at([1, 1]), none, {
        id: 9,
        index: 0,
        limit: 5,
        side: "left",
      }),
      null,
    );
  });
});

describe("letting a resident go", () => {
  const dock = toRect(400, 500, 200, 40);
  const start = { x: 630, y: 520 };
  const left = { center: { x: 370, y: 520 }, id: null, index: 0, side: "left" };
  const home = { center: start, id: 1, index: 0, side: "right" };
  const drop = (
    point: { x: number; y: number },
    velocity = { x: 0, y: 0 },
  ): string =>
    resolveDrop({
      dock,
      id: 1,
      point,
      start,
      targets: [home, left] as never,
      velocity,
    }).type;

  test("a fling away from the dock discards, one across it moves", () => {
    assert.equal(drop({ x: 640, y: 480 }, { x: 0, y: -900 }), "discard");
    assert.equal(drop({ x: 560, y: 520 }, { x: -1000, y: 0 }), "move");
    assert.equal(drop({ x: 640, y: 480 }, { x: 0, y: -300 }), "home");
  });

  test("a slow drop only discards far away", () => {
    assert.equal(drop({ x: 660, y: 420 }), "home");
    assert.equal(drop({ x: 660, y: 200 }), "discard");
    assert.equal(drop({ x: 390, y: 515 }), "move");
  });
});

describe("handling residents", () => {
  test("drags to a free place, shows it on the way and does not open", async () => {
    const { add, dock, where } = await mountDock();
    await add("one");
    assert.deepEqual(where(), { one: "right" });

    const held = await drag("one", [-260, 0], { release: false });
    const left = document.querySelector('[data-side="left"]')!;
    assert.equal(left.children.length, 1);
    assert.ok(chip("one").hasAttribute("data-dragging"));
    await point(window, "pointerup", -260, 0, 3000);
    await act(async () => {
      held.dispatchEvent(new MouseEvent("click", { bubbles: true, detail: 1 }));
    });
    await wait(600);
    assert.deepEqual(where(), { one: "left" });
    assert.equal(dock.residents.length, 1);
    assert.equal(left.children.length, 1);
    assert.equal(document.querySelectorAll("[data-dock-resident]").length, 1);

    await act(async () => chip("one").click());
    await wait(60);
    assert.equal(dock.residents.length, 0);
  });

  test("dropped on another it takes that place", async () => {
    const { add, where } = await mountDock();
    for (const name of ["a", "b", "c", "d", "e"]) await add(name);
    assert.deepEqual(where(), {
      a: "right",
      b: "left",
      c: "right outer",
      d: "left outer",
      e: "top",
    });
    await drag("a", [-262, 0], { release: false });
    assert.ok(chip("b").hasAttribute("data-target"));
    await point(window, "pointerup", -262, 0, 3000);
    await wait(80);
    assert.deepEqual(where(), {
      a: "left",
      b: "right",
      c: "right outer",
      d: "left outer",
      e: "top",
    });
    await drag("c", [-48, 0]);
    assert.equal(where().c, "right");
    assert.equal(where().b, "right outer");
  });

  test("Escape puts it back", async () => {
    const { add, where } = await mountDock();
    await add("one");
    await drag("one", [-260, 0], { release: false });
    await act(async () => {
      document.body.dispatchEvent(
        new KeyboardEvent("keydown", { bubbles: true, key: "Escape" }),
      );
    });
    await point(window, "pointerup", -260, 0, 3000);
    await wait(60);
    assert.deepEqual(where(), { one: "right" });
    assert.ok(!chip("one").hasAttribute("data-dragging"));
  });

  test("a flung one can be brought back, then closes for good", async () => {
    const { add, dock, results } = await mountDock();
    await add("one", true, "Geri al");
    await drag("one", [0, -60], { speed: 1500 });
    assert.equal(dock.residents[0]?.residentLeaving, true);
    assert.ok(document.querySelector('[data-chip="one"]'));
    const undo = chip("Geri al");
    assert.ok(undo.hasAttribute("data-undo"));
    await act(async () => undo.click());
    await wait(80);
    assert.equal(dock.residents[0]?.residentLeaving, false);
    assert.equal(chip("Geri al"), undefined);

    await drag("one", [0, -60], { speed: 1500 });
    await wait(5200);
    assert.equal(dock.residents.length, 0);
    assert.equal(results.has("one"), true);
  });

  test("one that cannot be discarded comes home", async () => {
    const { add, dock } = await mountDock();
    await add("one", false);
    await drag("one", [0, -60], { speed: 1500 });
    await press("one", "Delete");
    assert.equal(dock.residents[0]?.residentLeaving, false);
    assert.equal(dock.actions.discardSurface(dock.residents[0].id), false);
  });

  test("the keyboard moves, discards and keeps the focus", async () => {
    const { add, dock, where } = await mountDock();
    await add("one");
    await add("two");
    await press("one", "ArrowUp");
    assert.deepEqual(where(), { one: "top", two: "left" });
    assert.equal(document.activeElement, chip("one"));
    await press("one", "ArrowLeft");
    assert.deepEqual(where(), { one: "left", two: "left outer" });
    assert.equal(document.activeElement, chip("one"));
    assert.match(
      document.querySelector('[role="status"]')!.textContent,
      /one, to the left of the dock/,
    );
    await press("one", "Delete");
    assert.equal(document.activeElement, chip("Undo"));
    await act(async () => chip("Undo").click());
    await wait(80);
    assert.equal(document.activeElement, chip("one"));
    assert.equal(dock.residents.length, 2);
  });

  test("a full dock makes room by finishing one that is leaving", async () => {
    const { add, dock } = await mountDock();
    for (const name of ["a", "b", "c", "d", "e"]) await add(name);
    await act(async () => {
      dock.actions.discardSurface(dock.residents[0].id);
      void dock.actions.openSurface({
        component: Chip,
        props: { name: "f" },
        resident: true,
        title: "f",
      } as never);
    });
    await wait(60);
    await act(async () => {
      assert.equal(dock.actions.minimizeSurface(), true);
    });
    await wait(60);
    assert.deepEqual(
      dock.residents.map(({ title }) => title),
      ["b", "c", "d", "e", "f"],
    );
  });

  test("above the dock as many fit as its width takes", async () => {
    const { add, dock, where } = await mountDock({ minWidth: 72 });
    for (const name of ["a", "b", "c", "d", "e", "f", "g", "h", "i"])
      await add(name);
    const above = () =>
      Object.entries(where())
        .filter(([, side]) => side === "top")
        .map(([name]) => name);
    assert.deepEqual(above(), ["e", "f", "g", "h"]);
    assert.equal(present().length, 8, "the ninth waits");

    const width = window.innerWidth;
    const resize = async (next: number) => {
      Object.assign(window, { innerWidth: next });
      await act(async () => {
        window.dispatchEvent(new Event("resize"));
      });
      await wait(300);
    };
    await resize(320);
    assert.deepEqual(above(), ["e", "f"]);
    assert.equal(dock.residents.length, 9, "the others wait and keep running");
    await resize(width);
    assert.deepEqual(above(), ["e", "f", "g", "h"], "and come back in order");
  });

  test("the row above is arranged by hand too", async () => {
    const { add, dock } = await mountDock({ minWidth: 72 });
    for (const name of ["a", "b", "c", "d", "e", "f"]) await add(name);
    const place = (name: string) =>
      dock.residents.find(({ title }) => title === name)!.residentPlace;
    await drag("a", [-34, -50], { release: false });
    assert.equal(
      document.querySelectorAll('[data-side="top"] > *').length,
      3,
      "the free place shows",
    );
    await point(window, "pointerup", -34, -50, 3000);
    await wait(100);
    assert.deepEqual([place("e"), place("f"), place("a")], [4, 5, 6]);
    await press("a", "ArrowLeft");
    assert.deepEqual([place("e"), place("a"), place("f")], [4, 5, 6]);
    await press("c", "ArrowLeft");
    assert.equal(place("c"), 7, "coming from the right it joins at the end");
    await press("e", "ArrowLeft");
    assert.equal(place("e"), 1);
    assert.equal(place("b"), 4, "a full side trades places");
  });

  test("flinging a running operation cancels it", async () => {
    const { dock } = await mountDock();
    let signal: AbortSignal | null = null;
    await act(async () => {
      void dock.actions.operations.run(
        { cancellable: true, label: "Upload" },
        (task: { signal: AbortSignal }) => {
          signal = task.signal;
          return new Promise(() => {});
        },
      );
      dock.actions.operations.start({ cancellable: false, label: "Stays" });
    });
    await wait(100);
    assert.equal(dock.residents.length, 2);
    await drag("Upload", [0, -60], { speed: 1500 });
    await drag("Stays", [0, -60], { speed: 1500 });
    await wait(100);
    assert.equal((signal as unknown as AbortSignal).aborted, true);
    assert.equal(dock.residents.length, 1);
  });
});
