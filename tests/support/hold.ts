import "./dom.ts";
import "./animations.ts";

import assert from "node:assert/strict";
import { act, createElement as h, useEffect, useState } from "react";

import { RegistryProvider } from "../../src/core/kernel/index.ts";
import { dockTheme } from "../../src/modules/dock/constants.ts";
import { useDockActions } from "../../src/modules/dock/context.ts";
import { Dock } from "../../src/modules/dock/dock.tsx";
import {
  useDockHold,
  useDockHoldable,
  useDockHoldActions,
} from "../../src/modules/dock/hold/hooks.ts";
import { DockProvider } from "../../src/modules/dock/provider.tsx";
import type {
  DockActions,
  DockHold,
  DockHoldAction,
  DockHoldOptions,
  DockHoldOutcome,
  DockHoldThing,
} from "../../src/modules/dock/types/index.ts";
import { defineTheme, ThemeProvider } from "../../src/react/theme/index.ts";
import { dockMotion } from "./motion/dock.ts";
import { registryDefinitions } from "./registry.ts";
import { render } from "./render.ts";
import { ambientThemeConfig, primitivesThemeConfig } from "./themes.ts";

const QUICK = { duration: 0.02 };
const themes = [
  defineTheme(dockTheme, {
    slots: new Proxy({}, { get: () => "" }),
    motion: {
      ...dockMotion,
      scene: {
        ...dockMotion.scene,
        hold: {
          drop: QUICK,
          home: QUICK,
          pick: QUICK,
          halo: { far: 170, margin: 14, near: 60 },
          target: {
            hidden: { opacity: 0 },
            visible: { opacity: 1, timing: QUICK },
            exit: { opacity: 0, timing: QUICK },
          },
        },
      },
    },
  } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

const RECTS: Record<string, [number, number, number, number]> = {
  dock: [100, 600, 400, 100],
  save: [100, 520, 100, 56],
  send: [220, 520, 100, 56],
};
Element.prototype.getBoundingClientRect = function (this: HTMLElement) {
  const id =
    this.dataset.placement === "top" ? "dock" : this.dataset.dockHoldTarget;
  const at = this.dataset.at?.split(",").map(Number);
  const [x, y, width, height] = at ?? RECTS[id ?? ""] ?? [0, 0, 0, 0];
  return new DOMRect(x, y, width, height);
};

export const wait = async (ms = 80) => {
  for (let spent = 0; spent < ms; spent += 20)
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
};

export const note = (key: string, kind = "note"): DockHoldThing => ({
  key,
  kind,
  title: `Note ${key}`,
});

export const done = (message: string, undo?: () => void): DockHoldOutcome => ({
  message,
  status: "done",
  undo,
});

export const action = (
  patch: Partial<DockHoldAction> = {},
): DockHoldAction => ({
  hint: ([thing]) => `Let go to save ${thing.title}`,
  icon: "save",
  id: "save",
  kinds: ["note"],
  label: "Save",
  run: () => done("Saved"),
  takes: "one",
  ...patch,
});

interface Piece {
  at?: string;
  axis?: "x" | "y";
  clicks?: string[];
  tag?: "a" | "button" | "div";
  thing: DockHoldThing | null;
  withField?: boolean;
  withHandle?: boolean;
}

function Holdable({
  at = "20,20,200,60",
  axis,
  clicks = [],
  tag = "button",
  thing,
  withField,
  withHandle,
}: Piece) {
  const { handleRef, ref } = useDockHoldable(thing);
  const id = thing?.key ?? "none";
  return h(
    tag,
    {
      "data-at": at,
      "data-dock-scroll": axis,
      "data-piece": id,
      onClick: () => clicks.push(id),
      ref,
      tabIndex: 0,
    },
    id,
    withField ? h("input", { "data-field": id, defaultValue: "typed" }) : null,
    withHandle
      ? h("span", { "data-handle": id, ref: handleRef, tabIndex: 0 })
      : null,
  );
}

let reconfigure = () => {};
export const change = async (
  options: Partial<DockHoldOptions>,
  patch: Partial<DockHoldOptions>,
) => {
  Object.assign(options, patch);
  await act(async () => reconfigure());
};

export async function mount(
  pieces: Piece[],
  options: Partial<DockHoldOptions> | null = {},
) {
  const dock = {} as { actions: DockActions; hold: DockHold };
  function App() {
    const [current, setCurrent] = useState(options as DockHoldOptions);
    useEffect(() => {
      reconfigure = () => setCurrent((last) => ({ ...last, ...options }));
    });
    useDockHoldActions(current);
    return null;
  }
  function Probe() {
    const actions = useDockActions();
    const hold = useDockHold();
    useEffect(() => {
      Object.assign(dock, { actions, hold });
    });
    return null;
  }
  const tree = (shown: Piece[]) =>
    h(
      RegistryProvider,
      {
        definitions: registryDefinitions,
        initialEntries: [
          { type: "dock", items: { "/": { path: "/", title: "Home" } } },
        ],
      },
      h(
        ThemeProvider,
        { themes },
        h(
          DockProvider,
          null,
          h(Probe),
          options ? h(App) : null,
          ...shown.map((piece) =>
            h(Holdable, { key: piece.thing?.key ?? "none", ...piece }),
          ),
          h(Dock),
        ),
      ),
    );
  if (options) {
    options.actions ??= [action()];
    if (!("owner" in options)) options.owner = null;
  }
  const view = await render(tree(pieces));
  await wait(60);
  return {
    dock,
    show: (shown: Piece[]) => view.rerender(tree(shown)),
    unmount: view.unmount,
  };
}

export const find = (selector: string) =>
  document.querySelector<HTMLElement>(selector);
export const piece = (id: string) => find(`[data-piece="${id}"]`)!;
export const target = (id = "save") =>
  find(`[data-dock-hold-target="${id}"] > *`);
export const carried = () => find("[data-dock-hold-carried]");
export const spoken = () =>
  find("[data-dock-hold] [role=status]")?.textContent ?? "";
export const card = () => find('#dock-card-stack > [data-placement="top"]')!;
export const button = (label: string) =>
  [
    ...document.querySelectorAll<HTMLButtonElement>("[data-dock-hold] button"),
  ].find(({ textContent }) => textContent === label);

export const pointer = (
  type: string,
  x: number,
  y: number,
  init: PointerEventInit = {},
) =>
  new PointerEvent(type, {
    bubbles: true,
    button: 0,
    cancelable: true,
    clientX: x,
    clientY: y,
    isPrimary: true,
    pointerId: 1,
    pointerType: "mouse",
    ...init,
  });
export const fire = async (element: EventTarget, event: Event) => {
  await act(async () => {
    element.dispatchEvent(event);
  });
  return event;
};
/** Events with no time between them, so nothing in flight can land. */
export const burst = (...events: [EventTarget, Event][]) =>
  act(async () => {
    for (const [element, event] of events) element.dispatchEvent(event);
  });
export const key = (name: string, init: KeyboardEventInit = {}) =>
  new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key: name,
    ...init,
  });
export const click = () =>
  new MouseEvent("click", { bubbles: true, cancelable: true });

export const landed = async () => {
  for (let turn = 0; turn < 60 && carried(); turn += 1) await wait(20);
  assert.ok(!carried(), "the piece lands");
  await wait(20);
};

export async function carry(id: string, x: number, y: number) {
  await fire(piece(id), pointer("pointerdown", 40, 40));
  await fire(window, pointer("pointermove", 60, 60));
  await fire(window, pointer("pointermove", x, y));
}
export async function dropOn(id: string, x: number, y: number) {
  await carry(id, x, y);
  await fire(window, pointer("pointerup", x, y));
  await landed();
}
export const ON_SAVE = [150, 545] as const;
export const ON_DOCK = [300, 650] as const;
export const AWAY = [400, 200] as const;
