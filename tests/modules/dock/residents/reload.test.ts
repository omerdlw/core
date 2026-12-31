import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import {
  act,
  type ComponentType,
  createElement as h,
  StrictMode,
  use,
  useEffect,
  useState,
} from "react";

import { RegistryProvider } from "../../../../src/core/kernel/index.ts";
import { setReportSink } from "../../../../src/foundation/utils/index.ts";
import { dockTheme } from "../../../../src/modules/dock/constants.ts";
import {
  useDockActions,
  useDockSelector,
} from "../../../../src/modules/dock/context.ts";
import { Dock } from "../../../../src/modules/dock/dock.tsx";
import { DockProvider } from "../../../../src/modules/dock/provider.tsx";
import {
  useIsSurfaceResident,
  useSurfaceAnnounce,
  useSurfaceResident,
  useSurfaceState,
} from "../../../../src/modules/dock/residents/hooks.ts";
import { defineSurface } from "../../../../src/modules/dock/surface/definition.ts";
import { lazySurface } from "../../../../src/modules/dock/surface/lazy.ts";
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
import { type MountedView, render } from "../../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../../support/themes.ts";

Reflect.deleteProperty(Element.prototype, "animate");

const STORAGE_KEY = "dock_residents";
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
        layer: {
          enter: { opacity: 0 },
          visible: { opacity: 1, timing: STEP },
          hidden: { opacity: 0, timing: STEP },
          exit: { opacity: 0, timing: STEP },
        },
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

interface DraftProps {
  close: (result?: unknown) => void;
  name: string;
}

const announce = new Map<string, ReturnType<typeof useSurfaceAnnounce>>();
const finish = new Map<string, (result?: unknown) => void>();
const away = new Map<string, boolean>();

function Draft({ close, name }: DraftProps) {
  const [count, setCount] = useSurfaceState("count", 0);
  const [lost, setLost] = useState(0);
  const announceFrom = useSurfaceAnnounce();
  const isAway = useIsSurfaceResident();
  useSurfaceResident(`${name} at ${count}`, { when: count > 0 });
  useEffect(() => {
    announce.set(name, announceFrom);
    away.set(name, isAway);
    finish.set(name, close);
  });
  return h(
    "button",
    {
      "data-draft": name,
      onClick: () => {
        setCount((value) => value + 1);
        setLost((value) => value + 1);
      },
    },
    `${name}:${count}:${lost}`,
  );
}

const byName = ({ name }: { name?: unknown }) => ({
  key: `draft:${String(name)}`,
  label: `Draft ${String(name)}`,
});

const draftSurface = defineSurface({
  component: Draft as never,
  id: "test-draft",
  resident: byName as never,
  title: ({ name }) => String(name),
});

interface TestDock {
  actions: DockActions;
  open: ResolvedSurfaceEntry[];
  residents: ResolvedSurfaceEntry[];
}

async function mountDock({ strict = false } = {}): Promise<{
  dock: TestDock;
  view: MountedView;
}> {
  const dock: TestDock = { actions: null as never, open: [], residents: [] };
  function Probe() {
    const actions = useDockActions();
    const open = useDockSelector((state) => state.surfaceStack);
    const residents = useDockSelector((state) => state.residentSurfaces);
    useEffect(() => {
      Object.assign(dock, { actions, open, residents });
    });
    return null;
  }
  const tree = h(
    RegistryProvider,
    {
      definitions: registryDefinitions,
      initialEntries: [
        { type: "dock", items: { "/": { path: "/", title: "Home" } } },
      ],
    },
    h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe), h(Dock))),
  );
  const view = await render(strict ? h(StrictMode, null, tree) : tree);
  await wait(100);
  return { dock, view };
}

const chips = () => [
  ...document.querySelectorAll<HTMLButtonElement>(
    "[data-dock-residents] button",
  ),
];
const draft = (name: string) =>
  document.querySelector<HTMLButtonElement>(`[data-draft="${name}"]`);
const stored = () =>
  JSON.parse(window.sessionStorage.getItem(STORAGE_KEY) ?? "[]") as {
    id: string;
    tries: number;
  }[];

async function openDraft(dock: TestDock, name: string, clicks = 2) {
  let result: Promise<unknown> = Promise.resolve();
  await act(async () => {
    result = dock.actions.openSurface(draftSurface({ name }) as never);
  });
  await wait(60);
  for (let index = 0; index < clicks; index += 1)
    await act(async () => draft(name)!.click());
  return { result };
}

const putAway = async (dock: TestDock) => {
  let isAway = false;
  await act(async () => {
    isAway = dock.actions.minimizeSurface();
  });
  await wait(60);
  return isAway;
};

async function reload(view: MountedView, options?: { strict?: boolean }) {
  await act(async () => {
    window.dispatchEvent(new Event("pagehide"));
  });
  await view.unmount();
  return mountDock(options);
}

describe("dock residents across a reload", () => {
  const reports: string[] = [];
  let restoreSink = () => {};

  beforeEach(() => {
    window.sessionStorage.clear();
    reports.length = 0;
    restoreSink = setReportSink((_, error) => {
      reports.push(String((error as Error).message ?? error));
    });
  });
  afterEach(() => restoreSink());

  test("a surface that was put away is still there, with its kept state", async () => {
    const first = await mountDock();
    await openDraft(first.dock, "trip");
    assert.equal(await putAway(first.dock), true);

    const { dock } = await reload(first.view);
    assert.equal(dock.open.length, 0);
    assert.equal(chips().length, 1);
    assert.match(chips()[0].textContent, /Draft trip/);
    assert.match(chips()[0].textContent, /trip at 2/);

    await act(async () => chips()[0].click());
    await wait(100);
    assert.equal(draft("trip")!.textContent, "trip:2:0");
    await act(async () => finish.get("trip")!("done"));
    await wait(260);
    assert.equal(window.sessionStorage.getItem(STORAGE_KEY), null);
  });

  test("a surface that was open opens again, next to the ones put away", async () => {
    const first = await mountDock();
    await openDraft(first.dock, "a", 1);
    await putAway(first.dock);
    await openDraft(first.dock, "b", 0);

    const { dock } = await reload(first.view, { strict: true });
    assert.deepEqual(
      dock.open.map(({ title }) => title),
      ["b"],
    );
    assert.deepEqual(
      dock.residents.map(({ title }) => title),
      ["a"],
    );
    assert.equal(chips().length, 1);
  });

  test("everyone comes back in the place they had", async () => {
    const first = await mountDock();
    for (const name of ["a", "b", "c"]) {
      await openDraft(first.dock, name, 1);
      await putAway(first.dock);
    }
    await act(async () => finish.get("a")!());
    await wait(60);
    const { dock } = await reload(first.view);
    assert.deepEqual(
      dock.residents.map(({ residentPlace, title }) => [title, residentPlace]),
      [
        ["b", 1],
        ["c", 2],
      ],
    );
  });

  test("opening the same key while it comes back does not make a copy", async () => {
    const first = await mountDock();
    await openDraft(first.dock, "cart");
    await putAway(first.dock);
    const { dock } = await reload(first.view);
    await openDraft(dock, "cart", 0);
    assert.equal(chips().length, 0);
    assert.equal(draft("cart")!.textContent, "cart:2:0");
  });

  test("a lazy surface waits until its module is registered", async () => {
    const entry = {
      id: "test-late",
      isOpen: false,
      props: { name: "late" },
      state: { count: 4 },
      stays: true,
      tries: 0,
    };
    window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify([entry]));
    const first = await mountDock();
    assert.equal(chips().length, 0);
    await reload(first.view);
    assert.equal(stored().length, 1, "an unknown surface is not forgotten");

    let loads = 0;
    lazySurface(
      async () => {
        loads += 1;
        return defineSurface({
          component: Draft as never,
          resident: byName as never,
          title: "Late",
        });
      },
      { id: "test-late" },
    );
    await wait(100);
    assert.equal(loads, 1);
    assert.match(chips()[0].textContent, /late at 4/);
  });

  test("a surface that keeps failing is given up after two tries", async () => {
    let renders = 0;
    const never = new Promise<never>(() => {});
    const Broken: ComponentType = () => {
      renders += 1;
      return use(never);
    };
    defineSurface({
      component: Broken as never,
      id: "test-broken",
      resident: true,
    });
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify([{ id: "test-broken" }]),
    );
    const first = await mountDock();
    assert.ok(renders > 0);
    assert.equal(stored()[0].tries, 1);
    const second = await reload(first.view);
    assert.equal(stored()[0].tries, 2);
    renders = 0;
    await reload(second.view);
    assert.equal(renders, 0);
    assert.equal(chips().length, 0);
  });

  test("props that are not plain data keep a surface out of storage", async () => {
    const { dock } = await mountDock();
    await act(async () => {
      void dock.actions.openSurface(
        draftSurface({ name: "fn", onDone: () => {} }) as never,
      );
    });
    await wait(260);
    assert.deepEqual(stored(), []);
    assert.equal(reports.length, 1);
    assert.match(reports[0], /"test-draft": props are not plain data/);
  });

  test("a surface with nothing to keep closes instead of being put away", async () => {
    const { dock } = await mountDock();
    const { result } = await openDraft(dock, "empty", 0);
    assert.equal(await putAway(dock), false);
    await act(async () => dock.actions.closeAllSurfaces("closed"));
    assert.equal(await result, "closed");
    assert.equal(chips().length, 0);
  });
});

describe("dock resident announcements", () => {
  beforeEach(() => window.sessionStorage.clear());

  const status = () =>
    document.querySelector("[data-dock-residents] [role='status']")!
      .textContent;

  test("the button says the message for a while, then goes back", async () => {
    const { dock } = await mountDock();
    await openDraft(dock, "hold");
    await act(async () => {
      assert.equal(announce.get("hold")!("Too early"), false);
    });
    assert.equal(away.get("hold"), false);
    await putAway(dock);
    assert.equal(away.get("hold"), true);

    await act(async () => {
      assert.equal(
        announce.get("hold")!("One minute left", { duration: 200 }),
        true,
      );
    });
    await wait(60);
    const [chip] = chips();
    assert.ok(chip.hasAttribute("data-announcing"));
    assert.match(chip.textContent, /One minute left/);
    assert.doesNotMatch(chip.textContent, /hold at 2/);
    assert.equal(status(), "One minute left");

    await wait(260);
    assert.equal(chips()[0], chip, "the button itself stays");
    assert.equal(chip.hasAttribute("data-announcing"), false);
    assert.match(chip.textContent, /hold at 2/);
    assert.equal(status(), "");
  });

  test("the button grows to the message and shrinks back, never jumping", async () => {
    const original = Object.getOwnPropertyDescriptor(
      HTMLElement.prototype,
      "offsetWidth",
    )!;
    Object.defineProperty(HTMLElement.prototype, "offsetWidth", {
      configurable: true,
      get(this: HTMLElement) {
        if (this.style.width.endsWith("px"))
          return parseFloat(this.style.width);
        return this.hasAttribute("data-announcing") ? 240 : 72;
      },
    });
    try {
      const { dock } = await mountDock();
      await openDraft(dock, "wide");
      await putAway(dock);
      const [chip] = chips();
      const seen: string[] = [];
      const observer = new MutationObserver(() => seen.push(chip.style.width));
      observer.observe(chip, { attributeFilter: ["style"], attributes: true });
      await act(async () => {
        announce.get("wide")!("One minute left", { duration: 200 });
      });
      assert.ok(parseFloat(chip.style.width) < 240);
      assert.ok(chip.hasAttribute("data-dock-resizing"));
      await wait(100);
      assert.equal(chip.style.width, "auto");
      await wait(300);
      assert.equal(chip.style.width, "auto");
      assert.equal(chip.hasAttribute("data-dock-resizing"), false);
      observer.disconnect();
      const widths = seen.filter((width) => width !== "auto").map(parseFloat);
      assert.ok(widths.every((width) => width >= 72 && width <= 240));
      assert.ok(widths.includes(240));
    } finally {
      Object.defineProperty(HTMLElement.prototype, "offsetWidth", original);
    }
  });

  test("bringing the surface back ends the message", async () => {
    const { dock } = await mountDock();
    await openDraft(dock, "call");
    await putAway(dock);
    await act(async () => {
      announce.get("call")!("Ringing", { content: h("b", null, "Ring") });
    });
    await wait(60);
    assert.equal(chips()[0].querySelector("b")!.textContent, "Ring");
    await act(async () => chips()[0].click());
    await wait(100);
    assert.equal(status(), "");
    await putAway(dock);
    assert.equal(chips()[0].hasAttribute("data-announcing"), false);
  });
});
