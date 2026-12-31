import "../../support/dom.ts";

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { act, createElement as h, useEffect } from "react";

import { RegistryProvider } from "../../../src/core/kernel/index.ts";
import { dockTheme } from "../../../src/modules/dock/constants.ts";
import {
  useDockActions,
  useDockSelector,
} from "../../../src/modules/dock/context.ts";
import { Dock } from "../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../src/modules/dock/provider.tsx";
import {
  useSurfaceAnnounce,
  useSurfaceResident,
  useSurfaceState,
} from "../../../src/modules/dock/residents/hooks.ts";
import { defineSurface } from "../../../src/modules/dock/surface/definition.ts";
import type {
  DockActions,
  DockOperation,
  ResolvedSurfaceEntry,
} from "../../../src/modules/dock/types/index.ts";
import { defineTheme, ThemeProvider } from "../../../src/react/theme/index.ts";
import { dockMotion } from "../../support/motion/dock.ts";
import { registryDefinitions } from "../../support/registry.ts";
import { type MountedView, render } from "../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../support/themes.ts";

Reflect.deleteProperty(Element.prototype, "animate");

const STEP = { duration: 0.02 };
const QUICK = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, timing: STEP },
  exit: { opacity: 0, timing: STEP },
};
const themes = [
  defineTheme(dockTheme, {
    slots: new Proxy({}, { get: () => "" }),
    motion: {
      ...dockMotion,
      scene: {
        shell: STEP,
        card: STEP,
        layer: { enter: { opacity: 0 }, ...QUICK },
        resident: QUICK,
        residentContent: QUICK,
      },
    },
  } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

const wait = async (ms: number) => {
  for (let spent = 0; spent < ms; spent += 20) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
};

interface NoteProps {
  close: (result?: unknown) => void;
  name: string;
}

interface LiveNote {
  announce: ReturnType<typeof useSurfaceAnnounce>;
  close: (result?: unknown) => void;
  setText: (text: string) => void;
  text: string;
}

interface Tab {
  actions: DockActions;
  notes: Map<string, LiveNote>;
  open: string[];
  operations: DockOperation[];
  residents: ResolvedSurfaceEntry[];
  view: MountedView;
}

const owners = new WeakMap<object, Map<string, LiveNote>>();

function Note({ close, name }: NoteProps) {
  const actions = useDockActions();
  const announce = useSurfaceAnnounce();
  const [text, setText] = useSurfaceState("text", "");
  useSurfaceResident(`${name}: ${text}`);
  useEffect(() => {
    owners.get(actions)?.set(name, { announce, close, setText, text });
  });
  return null;
}

const note = defineSurface({
  component: Note as never,
  id: "tabs-note",
  resident: (({ name }: { name: string }) => ({ key: name })) as never,
  title: ({ name }) => String(name),
});
const ownNote = defineSurface({
  component: Note as never,
  id: "tabs-own-note",
  resident: { shared: false },
  title: "Own",
});

async function openTab({ keepStorage = false } = {}): Promise<Tab> {
  if (!keepStorage) window.sessionStorage.clear();
  const notes = new Map<string, LiveNote>();
  const tab = {
    notes,
    open: [],
    operations: [],
    residents: [],
  } as unknown as Tab;
  function Probe() {
    const actions = useDockActions();
    const open = useDockSelector((state) => state.surfaceStack);
    const operations = useDockSelector((state) => state.operations);
    const residents = useDockSelector((state) => state.residentSurfaces);
    owners.set(actions, notes);
    useEffect(() => {
      Object.assign(tab, {
        actions,
        open: open.map(({ title }) => title),
        operations,
        residents,
      });
    });
    return null;
  }
  tab.view = await render(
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
  await wait(120);
  return tab;
}

const away = ({ residents }: Tab) => residents.map(({ title }) => title);

async function putAway(tab: Tab, name: string, text = "") {
  let result: Promise<unknown> = Promise.resolve();
  await act(async () => {
    result = tab.actions.openSurface(note({ name }) as never);
  });
  await wait(60);
  if (text) await act(async () => tab.notes.get(name)!.setText(text));
  await act(async () => {
    assert.equal(tab.actions.minimizeSurface(), true);
  });
  await wait(100);
  return { result };
}

describe("one dock in every tab", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("a surface put away in one tab is in the others, new ones too", async () => {
    const first = await openTab();
    const second = await openTab();
    await putAway(first, "trip", "Rome");
    assert.deepEqual(away(second), ["trip"]);
    assert.equal(second.notes.get("trip")!.text, "Rome");
    assert.deepEqual(second.open, [], "nothing opens over there");
    const third = await openTab();
    assert.deepEqual(away(third), ["trip"]);
    assert.equal(third.notes.get("trip")!.text, "Rome");
  });

  test("a change in one tab shows in the others at once, both ways", async () => {
    const first = await openTab();
    const second = await openTab();
    await putAway(first, "draft", "a");
    await act(async () => {
      second.actions.restoreSurface(second.residents[0].id);
    });
    await wait(60);
    assert.deepEqual(away(first), ["draft"], "it stays put away elsewhere");
    await act(async () => second.notes.get("draft")!.setText("ab"));
    await wait(60);
    assert.equal(first.notes.get("draft")!.text, "ab");
    await act(async () => first.notes.get("draft")!.setText("abc"));
    await wait(60);
    assert.equal(second.notes.get("draft")!.text, "abc");
  });

  test("moving one moves it everywhere and stays after a reload", async () => {
    const first = await openTab();
    const second = await openTab();
    await putAway(first, "one");
    await putAway(first, "two");
    const places = ({ residents }: Tab) =>
      residents.map(({ residentPlace, title }) => [title, residentPlace]);
    const start = [
      ["one", 0],
      ["two", 1],
    ];
    assert.deepEqual(places(second), start);
    await act(async () => {
      second.actions.moveSurface(second.residents[0].id, "left");
    });
    await wait(300);
    const moved = [
      ["one", 1],
      ["two", 3],
    ];
    assert.deepEqual(places(first), moved);
    assert.deepEqual(places(second), moved);
    const third = await openTab();
    assert.deepEqual(places(third), moved);
    await act(async () => {
      first.actions.moveSurface(first.residents[0].id, "top");
    });
    await wait(300);
    assert.deepEqual(places(third), [
      ["one", 4],
      ["two", 3],
    ]);
    await third.view.unmount();
    const reloaded = await openTab({ keepStorage: true });
    assert.deepEqual(places(reloaded).sort(), [
      ["one", 4],
      ["two", 3],
    ]);
  });

  test("closing it in one tab closes it everywhere", async () => {
    const first = await openTab();
    const second = await openTab();
    const { result } = await putAway(first, "hold", "2 seats");
    await act(async () => second.notes.get("hold")!.close("released"));
    await wait(100);
    assert.deepEqual(away(first), []);
    assert.deepEqual(away(second), []);
    assert.deepEqual(await result, {
      cancelled: true,
      reason: "tab",
      success: false,
    });
    await putAway(second, "hold", "again");
    assert.equal(first.notes.get("hold")!.text, "again", "it can come back");
  });

  test("a tab that comes back does not bring back what was closed meanwhile", async () => {
    const first = await openTab();
    const second = await openTab();
    await putAway(first, "old", "x");
    await putAway(first, "kept", "y");
    window.sessionStorage.clear();
    await first.view.unmount();
    const mine = window.sessionStorage.getItem("dock_residents")!;
    await act(async () => second.notes.get("old")!.close());
    await act(async () => second.notes.get("kept")!.setText("newer"));
    await wait(260);
    window.sessionStorage.setItem("dock_residents", mine);
    const back = await openTab({ keepStorage: true });
    await wait(100);
    assert.deepEqual(away(back), ["kept"]);
    assert.equal(back.notes.get("kept")!.text, "newer");
    assert.deepEqual(away(second), ["kept"]);
  });

  test("news is heard in every tab, and shared: false stays home", async () => {
    const first = await openTab();
    const second = await openTab();
    await putAway(first, "ride");
    await act(async () => {
      first.notes.get("ride")!.announce("Your driver is here");
    });
    await wait(60);
    const heard = [...document.querySelectorAll('[role="status"]')].filter(
      ({ textContent }) => textContent === "Your driver is here",
    );
    assert.equal(heard.length, 2);
    await act(async () => {
      void first.actions.openSurface(ownNote({ name: "own" }) as never);
    });
    await act(async () => {
      first.actions.minimizeSurface();
    });
    await wait(80);
    assert.deepEqual(away(first), ["ride", "Own"]);
    assert.deepEqual(away(second), ["ride"]);
  });
});

describe("operations in every tab", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("progress, cancel, retry and the end reach the other tabs", async () => {
    const first = await openTab();
    const second = await openTab();
    let cancelled = 0;
    let retried = 0;
    await act(async () => {
      first.actions.operations.start({
        id: "up",
        label: "Uploading",
        onCancel: () => {
          cancelled += 1;
        },
        onRetry: () => {
          retried += 1;
        },
        progress: 0.2,
      });
      first.actions.operations.start({
        id: "mine",
        label: "Mine",
        shared: false,
      });
    });
    await wait(80);
    assert.equal(second.operations.length, 1);
    const [{ id, progress }] = second.operations;
    assert.equal(progress, 0.2);
    assert.deepEqual(away(second), ["Uploading"]);

    await act(async () => {
      first.actions.operations.fail("up");
    });
    await wait(60);
    assert.equal(second.operations[0].status, "failed");
    await act(async () => {
      assert.equal(second.actions.operations.retry(id), true);
    });
    await wait(60);
    assert.equal(retried, 1);
    assert.equal(second.operations[0].status, "pending");

    const third = await openTab();
    assert.deepEqual(away(third), ["Uploading"]);
    await act(async () => {
      second.actions.operations.cancel(id);
    });
    await wait(120);
    assert.equal(cancelled, 1);
    for (const tab of [second, third]) assert.deepEqual(away(tab), []);
  });

  test("the work of a closed tab leaves with it", async () => {
    const first = await openTab();
    const second = await openTab();
    await act(async () => {
      first.actions.operations.start({ id: "job", label: "Job" });
    });
    await wait(80);
    assert.deepEqual(away(second), ["Job"]);
    await first.view.unmount();
    await wait(100);
    assert.deepEqual(away(second), []);
    assert.equal(second.operations.length, 0);
  });
});
