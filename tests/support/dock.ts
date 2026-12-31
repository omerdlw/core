import "./dom.ts";

import assert from "node:assert/strict";
import {
  act,
  cloneElement,
  createElement as h,
  isValidElement,
  type ReactNode,
  useEffect,
} from "react";

import { ModuleHost } from "../../src/core/kernel/index.ts";
import { dockTheme } from "../../src/modules/dock/constants.ts";
import { useDockActions, useDockState } from "../../src/modules/dock/index.ts";
import { dockModule } from "../../src/modules/dock/module.tsx";
import type {
  DockActions,
  DockState,
} from "../../src/modules/dock/types/index.ts";
import { defineTheme, ThemeProvider } from "../../src/react/theme/index.ts";
import { dockMotion } from "./motion/dock.ts";
import { render } from "./render.ts";
import { navigationTestState } from "./router.ts";
import { ambientThemeConfig, primitivesThemeConfig } from "./themes.ts";

Reflect.deleteProperty(Element.prototype, "animate");

const STEP = { duration: 0.01 };
const QUICK = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, timing: STEP },
  exit: { opacity: 0, timing: STEP },
};

export const dockTestThemes = [
  defineTheme(dockTheme, {
    slots: new Proxy({}, { get: () => "" }),
    styles: { resident: { minWidth: 400 } },
    motion: {
      ...dockMotion,
      scene: {
        shell: STEP,
        card: STEP,
        progress: STEP,
        layer: { enter: { opacity: 0 }, ...QUICK },
        resident: QUICK,
        residentContent: QUICK,
      },
    },
  } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

export const wait = async (ms = 120) => {
  for (let spent = 0; spent < ms; spent += 20) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
};

export const HOME = { path: "/", title: "Home" };
export const ABOUT = { path: "/about", title: "About" };

export interface TestDock {
  actions: DockActions;
  go: (path: string, children?: ReactNode) => Promise<void>;
  show: (children: ReactNode) => Promise<void>;
  state: DockState;
  unmount: () => Promise<void>;
}

export async function mountDock({
  cards = [HOME, ABOUT],
  children = null,
  modules = [],
  path = "/",
  themes = [],
}: {
  cards?: { path: string; [field: string]: unknown }[];
  children?: ReactNode;
  modules?: readonly unknown[];
  path?: string;
  themes?: readonly unknown[];
} = {}): Promise<TestDock> {
  navigationTestState.pathname = path;
  navigationTestState.routerCalls.length = 0;
  window.history.replaceState(null, "", path);
  window.sessionStorage.clear();

  const dock = {} as TestDock;
  function Probe() {
    const actions = useDockActions();
    const state = useDockState();
    useEffect(() => {
      Object.assign(dock, { actions, state });
    });
    return null;
  }
  const registryEntries = [
    {
      type: "dock",
      items: Object.fromEntries(cards.map((card) => [card.path, card])),
    },
  ];
  const shownThemes = [...dockTestThemes, ...themes];
  const shownModules = [dockModule, ...modules];
  const tree = (page: ReactNode) =>
    h(
      ThemeProvider,
      { themes: shownThemes } as never,
      h(
        ModuleHost,
        { modules: shownModules, registryEntries } as never,
        h(Probe),
        isValidElement(page) ? cloneElement(page) : page,
      ),
    );
  let current = children;
  const view = await render(tree(current));
  await wait();
  const show = async (next: ReactNode) => {
    current = next;
    await view.rerender(tree(current));
    await wait();
  };
  return Object.assign(dock, {
    go: (next: string, page: ReactNode = current) => {
      navigationTestState.pathname = next.split(/[?#]/)[0]!;
      window.history.replaceState(null, "", next);
      return show(page);
    },
    show,
    unmount: view.unmount,
  });
}

export const dockElement = () => document.getElementById("dock-card-stack");

export const activeLayer = () =>
  document.querySelector<HTMLElement>('[data-dock-layer="active"]');

export const buttonNamed = (name: string, root: ParentNode = document) =>
  [...root.querySelectorAll<HTMLButtonElement>("button")].filter(
    (button) =>
      button.textContent === name || button.getAttribute("aria-label") === name,
  );

export const press = async (name: string) => {
  const [button] = buttonNamed(name);
  assert.ok(button, `there is a ${name} button`);
  await act(async () => button.click());
  await wait();
};

export const pressKey = async (key: string, target: EventTarget = window) => {
  await act(async () => {
    target.dispatchEvent(
      new KeyboardEvent("keydown", { bubbles: true, cancelable: true, key }),
    );
  });
  await wait();
};

export const until = async (isTrue: () => boolean, ms = 4000) => {
  for (let spent = 0; spent < ms && !isTrue(); spent += 40) await wait(40);
  return isTrue();
};

const frontText = () => activeLayer()?.textContent ?? "";

export const shows = async (pattern: RegExp) => {
  if (!(await until(() => pattern.test(frontText()))))
    assert.match(frontText(), pattern);
};

export const hides = async (pattern: RegExp) => {
  if (!(await until(() => !pattern.test(frontText()))))
    assert.doesNotMatch(frontText(), pattern);
};
