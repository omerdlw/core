import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import { act, createElement as h, useEffect } from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import { setReportSink } from "../../../../src/foundation/utils/index.ts";
import { dockTheme } from "../../../../src/modules/dock/constants.ts";
import {
  useDockActions,
  useDockSelector,
} from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import type {
  DockActions,
  DockOperation,
  DockOperationJob,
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

const STEP = { duration: 0.02 };
const QUICK = {
  hidden: { opacity: 0 },
  visible: { opacity: 1, timing: STEP },
  exit: { opacity: 0, timing: STEP },
};
const themes = [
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

const wait = async (ms: number) => {
  for (let spent = 0; spent < ms; spent += 20) {
    await act(async () => {
      await new Promise((resolve) => setTimeout(resolve, 20));
    });
  }
};

interface TestDock {
  actions: DockActions;
  open: ResolvedSurfaceEntry[];
  operations: DockOperation[];
  residents: ResolvedSurfaceEntry[];
}

async function mountDock() {
  const dock: TestDock = {
    actions: null as never,
    open: [],
    operations: [],
    residents: [],
  };
  function Probe() {
    const actions = useDockActions();
    const open = useDockSelector((state) => state.surfaceStack);
    const operations = useDockSelector((state) => state.operations);
    const residents = useDockSelector((state) => state.residentSurfaces);
    useEffect(() => {
      Object.assign(dock, { actions, open, operations, residents });
    });
    return null;
  }
  await render(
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
  return dock;
}

const chips = () => [
  ...document.querySelectorAll<HTMLButtonElement>(
    "[data-dock-residents] button",
  ),
];
const ring = (root: ParentNode = document) =>
  root.querySelector('[role="progressbar"]');
const press = async (label: string) => {
  const button = [
    ...document.querySelectorAll<HTMLButtonElement>(
      '[data-dock-layer="active"] button',
    ),
  ].find(({ textContent }) => textContent === label);
  assert.ok(button, `there is a ${label} button`);
  await act(async () => button.click());
  await wait(80);
};

const plain = (name: string) =>
  ({
    component: () => h("i", { "data-plain": name }),
    minimized: true,
    title: name,
  }) as never;

describe("dock surfaces that start put away", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("minimized starts at the edge and leaves the open surface alone", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({
        content: h("p", null, "open"),
        title: "Open",
      });
      void dock.actions.openSurface(plain("job"));
    });
    await wait(80);
    assert.deepEqual(
      dock.open.map(({ title }) => title),
      ["Open"],
    );
    assert.equal(chips().length, 1);
    assert.ok(document.querySelector('[data-plain="job"]'));
  });

  test("a sixth one waits, runs, and takes the first free place", async () => {
    const dock = await mountDock();
    await act(async () => {
      for (const name of ["a", "b", "c", "d", "e", "f"])
        void dock.actions.openSurface(plain(name));
    });
    await wait(80);
    assert.equal(chips().length, 5);
    assert.ok(document.querySelector('[data-plain="f"]'), "it runs already");
    const id = dock.residents.find(({ title }) => title === "b")!.id;
    await act(async () => {
      dock.actions.restoreSurface(id);
    });
    await wait(80);
    assert.equal(
      dock.residents.find(({ title }) => title === "f")!.residentPlace,
      null,
      "an open surface keeps its place",
    );
    await act(async () => dock.actions.closeSurface(null, id));
    await wait(120);
    assert.equal(
      dock.residents.find(({ title }) => title === "f")!.residentPlace,
      1,
    );
    assert.equal(chips().length, 5);
  });
});

describe("dock operations at the edge", () => {
  beforeEach(() => window.sessionStorage.clear());

  test("an operation says what it does, shows progress and leaves when done", async () => {
    const dock = await mountDock();
    await act(async () => {
      dock.actions.operations.start({
        id: "up",
        label: "Uploading photos",
        labels: { done: "Photos uploaded" },
        progress: 0,
      });
    });
    await wait(80);
    assert.equal(dock.open.length, 0, "nothing opens");
    assert.equal(chips().length, 1);
    assert.match(chips()[0].textContent, /Uploading photos/);
    await act(async () => {
      dock.actions.operations.update("up", { progress: 0.4 });
    });
    await wait(40);
    assert.equal(ring(chips()[0])!.getAttribute("aria-valuenow"), "40");
    await act(async () => {
      dock.actions.operations.complete("up");
    });
    await wait(60);
    assert.match(chips()[0].textContent, /Photos uploaded/);
    await wait(3300);
    assert.equal(chips().length, 0);
    assert.equal(dock.residents.length, 0);
    assert.equal(window.sessionStorage.getItem("dock_residents"), null);
  });

  test("a click opens it, dismissing sends it back, cancel ends it", async () => {
    const dock = await mountDock();
    let cancelled = 0;
    await act(async () => {
      dock.actions.operations.start({
        id: "x",
        label: "Exporting",
        onCancel: () => {
          cancelled += 1;
        },
      });
    });
    await wait(60);
    await act(async () => chips()[0].click());
    await wait(80);
    assert.equal(dock.open.length, 1);
    await act(async () => dock.actions.closeSurface());
    await wait(120);
    assert.equal(chips().length, 1, "closing the view does not hide the work");
    await act(async () => chips()[0].click());
    await wait(80);
    await press("Cancel");
    assert.equal(cancelled, 1);
    assert.equal(dock.open.length, 0);
    assert.equal(chips().length, 0);
  });

  test("run drives an operation from a promise, and can retry", async () => {
    const reports: unknown[] = [];
    const restore = setReportSink((_, error) => reports.push(error));
    try {
      const dock = await mountDock();
      let tries = 0;
      let result: Promise<unknown> = Promise.resolve();
      await act(async () => {
        result = dock.actions.operations.run(
          { id: "sync", label: "Syncing", labels: { failed: "Sync failed" } },
          async ({ update }) => {
            tries += 1;
            update({ progress: 0.5 });
            if (tries === 1) throw new Error("offline");
            return "ok";
          },
        );
      });
      assert.equal(await result, null);
      assert.equal(reports.length, 1);
      await wait(60);
      assert.match(chips()[0].textContent, /Sync failed/);
      assert.equal(ring(chips()[0])!.getAttribute("data-status"), "failed");
      await act(async () => chips()[0].click());
      await wait(80);
      await press("Retry");
      assert.equal(tries, 2);
      assert.equal(dock.operations[0].status, "completed");
      assert.equal(dock.operations[0].result, "ok");
      await wait(1500);
      assert.equal(dock.open.length, 0, "a finished view closes by itself");
    } finally {
      restore();
    }
  });

  test("cancelling a run aborts its signal", async () => {
    const dock = await mountDock();
    let job: DockOperationJob | null = null;
    let result: Promise<unknown> = Promise.resolve();
    await act(async () => {
      result = dock.actions.operations.run({ label: "Waiting" }, (context) => {
        job = context;
        return new Promise((_, reject) => {
          context.signal.addEventListener("abort", () => reject(new Error()));
        });
      });
    });
    await act(async () => {
      dock.actions.operations.cancel(job!.id);
    });
    assert.equal(await result, null);
    assert.equal(job!.signal.aborted, true);
    assert.equal(job!.update({ progress: 1 }), false);
    await wait(80);
    assert.equal(chips().length, 0);
  });

  test("an operation with a hud stays on the card, and false hides it", async () => {
    const dock = await mountDock();
    await act(async () => {
      dock.actions.operations.start({ hud: h("p", null, "HUD"), id: "a" });
      dock.actions.operations.start({ hud: false, id: "b", priority: 5 });
    });
    await wait(80);
    assert.equal(chips().length, 0);
    assert.equal(dock.operations.length, 2);
  });
});
