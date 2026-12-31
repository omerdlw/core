import "../../support/dom.ts";

import assert from "node:assert/strict";
import { beforeEach, describe, test } from "node:test";
import {
  act,
  createElement as h,
  type ReactNode,
  useEffect,
  useState,
} from "react";

import { actionModule, useActions } from "../../../src/modules/action/index.ts";
import type { ActionConfig } from "../../../src/modules/action/types.ts";
import { defineSurface, lazySurface } from "../../../src/modules/dock/index.ts";
import {
  spotlightModule,
  SpotlightPanel,
  spotlightTheme,
  useSpotlight,
  useSpotlightAction,
} from "../../../src/modules/spotlight/index.ts";
import type {
  Sentence,
  SentenceValue,
  SpotlightOptions,
  SpotlightPanelProps,
} from "../../../src/modules/spotlight/types.ts";
import { useOverlay } from "../../../src/react/hooks/index.ts";
import { defineTheme } from "../../../src/react/theme/index.ts";
import { expectConsole } from "../../support/console.ts";
import { mountDock, type TestDock, wait } from "../../support/dock.ts";
import { render } from "../../support/render.ts";
import { ARCHIVE, file, SEND, WRITE } from "../../support/sentences.ts";

expectConsole(
  /^\[Spotlight lookup\]/,
  /Module "dock" runs without its optional peers/,
);

const FILES = ["La La Land", "La Haine", "Plan"].map(file);

const matching = async (query: string) =>
  FILES.filter(({ label }) =>
    label.toLowerCase().includes(query.toLowerCase()),
  );

const seen: { id: string; values: Record<string, string[]> }[] = [];

const remember =
  (id: string): Sentence["run"] =>
  async ({ values }) => {
    seen.push({
      id,
      values: Object.fromEntries(
        Object.entries(values).map(([name, held]) => [
          name,
          held.map(({ key }) => key),
        ]),
      ),
    });
    return { result: "saved", status: "done", undo: id };
  };

const withParts = (sentence: Sentence): Sentence => ({
  ...sentence,
  render: () => h("em", null, "Saved it"),
  run: remember(sentence.id),
  undo: async () => ({ status: "undone" }),
});

const sentences = [
  withParts(SEND),
  withParts(ARCHIVE),
  withParts({
    ...WRITE,
    blanks: {
      ...WRITE.blanks,
      files: {
        find: matching,
        label: "Files",
        many: true,
        placeholder: "files",
        type: "search",
      },
    },
  }),
];

const surface = defineSurface({
  component: ({ close, minimize }: SpotlightPanelProps) =>
    h(SpotlightPanel, { close, minimize }),
  id: "quick",
  resident: { label: "Quick" },
  title: "Quick",
});

const theme = defineTheme(spotlightTheme, {
  motion: { entry: {} },
  slots: new Proxy({}, { get: () => "" }) as never,
});

let current: SpotlightOptions;

let commands: ActionConfig[] = [];

const lazy = lazySurface(async () => surface);

let rerender: () => void;

function Page({ children }: { children?: ReactNode }) {
  const [, setTurn] = useState(0);
  useEffect(() => {
    rerender = () => setTurn((turn) => turn + 1);
  }, []);
  useSpotlight(current);
  useSpotlightAction({ icon: "text", surface: lazy });
  useActions(commands);
  return children;
}

async function open(over: Partial<SpotlightOptions> = {}): Promise<TestDock> {
  current = { find: matching, owner: "ada", sentences, ...over };
  const dock = await mountDock({
    children: h(Page),
    modules: [actionModule, spotlightModule],
    themes: [theme],
  });
  await act(async () => void surface.open(dock.actions.openSurface, {}));
  await wait();
  return dock;
}

const box = () => document.querySelector<HTMLInputElement>("[role=combobox]")!;

const options = () =>
  [...document.querySelectorAll<HTMLElement>("[role=option]")].map(
    ({ textContent }) => textContent?.trim(),
  );

const entries = () => [
  ...document.querySelectorAll<HTMLElement>("[data-status]"),
];

const enter = async (text: string, ms = 260) => {
  const setter = Object.getOwnPropertyDescriptor(
    HTMLInputElement.prototype,
    "value",
  )!.set!;
  await act(async () => {
    setter.call(box(), text);
    box().dispatchEvent(new Event("input", { bubbles: true }));
  });
  if (ms) await wait(ms);
};

const press = async (key: string, init: KeyboardEventInit = {}) => {
  const event = new KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    key,
    ...init,
  });
  await act(async () => void box().dispatchEvent(event));
  await wait(40);
  return event.defaultPrevented;
};

const click = async (match: string, selector = "button, [role=option]") => {
  const found = [...document.querySelectorAll<HTMLElement>(selector)].find(
    (element) =>
      (element.getAttribute("aria-label") ?? element.textContent)?.trim() ===
      match,
  );
  assert.ok(found, `there is ${match}`);
  await act(async () => found.click());
  await wait(40);
};

beforeEach(() => {
  seen.length = 0;
  commands = [];
});

describe("the panel", () => {
  test("a sentence is picked, filled and run by keys alone", async () => {
    await open();
    await enter("la la");
    assert.equal(options()[0], "Send La La Land to someone on Today");
    await press("Enter");
    assert.equal(box().getAttribute("aria-label"), "Person");
    assert.equal(document.activeElement, box());
    await press("ArrowDown");
    await press(" ");
    assert.equal(box().getAttribute("aria-label"), "What do you want to do?");
    await press("Tab");
    assert.equal(box().getAttribute("aria-label"), "Urgent");
    await press(" ");
    await press("Enter");
    assert.equal(seen.length, 1);
    assert.deepEqual(seen[0].values.file, ["La La Land"]);
    assert.deepEqual(seen[0].values.person, ["Grace Hopper"]);
    assert.deepEqual(seen[0].values.urgent, ["on"]);
    assert.equal(entries().length, 1);
    assert.ok(entries()[0].textContent.includes("Saved it"));
    assert.equal(box().value, "");
    assert.equal(document.activeElement, box());
    assert.ok(options()[0]?.includes("La La Land"));
  });

  test("and by clicks alone", async () => {
    await open();
    await enter("la la");
    await click("Send La La Land to someone on Today");
    await click("Ada");
    await click("Day: Today");
    await click("Yesterday");
    await click("Do it");
    assert.equal(seen.length, 1);
    await click("Undo");
    assert.equal(entries()[0].dataset.status, "undone");
    assert.ok(entries()[0].textContent.includes("Undone"));
    assert.equal(document.activeElement, box());
  });

  test("Cmd+Z takes back what was done, each entry once", async () => {
    await open();
    for (const name of ["la la", "plan"]) {
      await enter(name);
      await press("Enter");
      await press("Enter");
      await press("Enter");
    }
    assert.equal(entries().length, 2);
    await enter("typing");
    assert.equal(await press("z", { metaKey: true }), false);
    await enter("", 0);
    assert.equal(await press("z", { metaKey: true }), true);
    assert.equal(entries()[1].dataset.status, "undone");
    assert.equal(entries()[0].dataset.status, "done");
    await press("z", { ctrlKey: true });
    assert.equal(entries()[0].dataset.status, "undone");
  });

  test("a switch is a chip that toggles, with no list", async () => {
    await open();
    await enter("la la");
    await press("Enter");
    await click("Urgent");
    assert.equal(
      document.querySelector("[aria-pressed=false][aria-label=Urgent]"),
      null,
    );
    await click("Urgent: Urgent");
    assert.ok(document.querySelector("[aria-pressed=false]"));
  });

  test("stars take keys, digits and clicks", async () => {
    await open();
    await enter("write a note Tea");
    await press("Enter");
    assert.equal(box().value, "Tea");
    await press("Enter");
    assert.equal(box().getAttribute("aria-label"), "Files");
    await enter("la");
    await press("Enter");
    await enter("plan");
    await press("Enter");
    await press("Tab");
    assert.equal(box().getAttribute("aria-label"), "Weight");
    await press("ArrowLeft");
    const lit = document.querySelectorAll("[role=option][data-lit]");
    assert.equal(lit.length, 9);
    await enter("3.5", 0);
    await press("Enter");
    await press("Enter");
    assert.deepEqual(seen[0].values, {
      files: ["La La Land", "Plan"],
      name: ["Tea"],
      stars: ["3.5"],
    });
  });

  test("Enter waits for the answer to what was typed", async () => {
    await open();
    await enter("la");
    await enter("plan", 0);
    await press("Enter");
    assert.equal(document.querySelector("[data-sentence]"), null);
    await wait(260);
    assert.ok(document.querySelector("[data-sentence=send]"));
    assert.ok(document.body.textContent.includes("Plan"));
  });

  test("a late answer never replaces a newer one", async () => {
    const answers = new Map<string, (found: SentenceValue[]) => void>();
    const signals = new Map<string, AbortSignal>();
    await open({
      find: (query, signal) =>
        new Promise((resolve) => {
          answers.set(query, resolve);
          signals.set(query, signal);
        }),
    });
    await enter("old");
    await enter("new");
    assert.ok(signals.get("old")?.aborted);
    await act(async () => answers.get("new")?.([file("New one")]));
    await act(async () => answers.get("old")?.([file("Old one")]));
    await wait(40);
    assert.ok(options()[0]?.includes("New one"));
    assert.ok(!options().some((text) => text?.includes("Old one")));
  });

  test("a held Enter picks and runs nothing more", async () => {
    await open();
    await enter("archive plan");
    await press("Enter");
    await press("Enter", { repeat: true });
    assert.equal(seen.length, 0);
    await press("Enter");
    assert.equal(seen.length, 1);
  });

  test("an input method keeps its keys", async () => {
    await open();
    await enter("archive plan");
    assert.equal(await press("Enter", { isComposing: true }), false);
    assert.equal(document.querySelector("[data-sentence]"), null);
  });

  test("every blank is named, and what happens is said", async () => {
    await open();
    await enter("la la");
    const said = () => document.querySelector("[role=status]:last-of-type");
    await press("Enter");
    assert.ok(
      [...document.querySelectorAll("[role=status]")].some((region) =>
        region.textContent?.includes("Person, 3 choices"),
      ),
    );
    assert.ok(said());
    for (const name of ["File: La La Land", "Day: Today", "Urgent"])
      assert.ok(document.querySelector(`[aria-label="${name}"]`), name);
    assert.ok(document.querySelector("[role=log]"));
  });

  test("Escape closes the picker, then puts the surface away", async () => {
    const dock = await open();
    await enter("la la");
    await press("Enter");
    await press("Escape");
    assert.equal(document.querySelectorAll("[role=option]").length, 0);
    assert.ok(dock.state.isSurfaceOpen);
    await press("Escape");
    await wait();
    assert.ok(!dock.state.isSurfaceOpen);
    assert.equal(dock.state.residentSurfaces.length, 1);
  });

  test("with nothing to keep it closes instead", async () => {
    const dock = await open();
    await press("Escape");
    await wait();
    assert.equal(dock.state.residentSurfaces.length, 0);
    assert.ok(!dock.state.isSurfaceOpen);
  });

  test("a failed lookup says so, and typing on works", async () => {
    let fails = true;
    await open({
      find: async (query) => {
        if (fails) throw new Error("offline");
        return matching(query);
      },
    });
    await enter("la");
    assert.ok(document.body.textContent.includes("That didn't work"));
    fails = false;
    await enter("la la");
    assert.ok(options()[0]?.includes("La La Land"));
  });

  test("with no sentences nothing is drawn", async () => {
    await open({ sentences: [] });
    assert.equal(document.querySelector("[data-spotlight]"), null);
  });

  test("nothing is drawn while the owner is unknown", async () => {
    await open({ owner: undefined });
    assert.equal(document.querySelector("[data-spotlight]"), null);
  });

  test("a waiting Enter is forgotten on the way to another blank", async () => {
    await open({
      sentences: sentences.map((sentence) =>
        sentence.id === "write"
          ? {
              ...sentence,
              blanks: {
                ...sentence.blanks,
                files: {
                  ...sentence.blanks.files,
                  find: () => new Promise<SentenceValue[]>(() => {}),
                } as Sentence["blanks"][string],
              },
            }
          : sentence,
      ),
    });
    await enter("write a note Tea");
    await press("Enter");
    await press("Enter");
    await enter("plan", 0);
    await press("Enter");
    await click("Weight");
    await wait();
    assert.equal(box().getAttribute("aria-label"), "Weight");
  });

  test("trying again keeps the focus in the box", async () => {
    await open({
      sentences: sentences.map((sentence) => ({
        ...sentence,
        run: async () => ({ reason: "No luck", status: "failed" }),
      })),
    });
    await enter("archive plan");
    await press("Enter");
    await press("Enter");
    const again = [...document.querySelectorAll("button")].find(
      ({ textContent }) => textContent === "Try again",
    )!;
    again.focus();
    await click("Try again");
    assert.equal(document.activeElement, box());
  });

  test("another owner never sees what was looked up before", async () => {
    let answers = true;
    const found = () =>
      answers
        ? Promise.resolve([file("Ada's secret")])
        : new Promise<SentenceValue[]>(() => {});
    await open({ find: found });
    await enter("secret");
    assert.ok(options().some((text) => text?.includes("Ada's secret")));
    answers = false;
    current = { ...current, owner: "bob" };
    await act(async () => rerender());
    await enter("secret");
    assert.ok(!options().some((text) => text?.includes("Ada's secret")));
  });

  test("what was just done comes last for its own file only", async () => {
    await open();
    await enter("send plan");
    await press("Enter");
    await click("Ada");
    await click("Do it");
    assert.ok(!options()[0]?.startsWith("Send Plan"));
    await act(async () => {
      current = { ...current, about: file("La Haine") };
    });
    await act(async () => rerender());
    await wait();
    assert.ok(options()[0]?.startsWith("Send La Haine"), options().join());
  });

  test("a history filled out of sight starts at its latest entry", async () => {
    const sizes = new Set<{ grow: () => void }>();
    const before = Object.getOwnPropertyDescriptor(
      globalThis,
      "ResizeObserver",
    );
    let height = 0;
    Object.defineProperty(globalThis, "ResizeObserver", {
      configurable: true,
      value: class {
        element: Element | null = null;
        constructor(readonly callback: () => void) {}
        disconnect() {
          sizes.delete(this);
        }
        grow() {
          if (this.element?.getAttribute("role") === "log") this.callback();
        }
        observe(element: Element) {
          this.element = element;
          sizes.add(this);
        }
        unobserve() {}
      },
    });
    const proto = HTMLOListElement.prototype;
    Object.defineProperties(proto, {
      clientHeight: { configurable: true, get: () => height },
      scrollHeight: { configurable: true, get: () => height * 4 },
    });
    const resize = (next: number) =>
      act(async () => {
        height = next;
        for (const size of [...sizes]) size.grow();
      });
    try {
      await open();
      await enter("archive");
      await press("Enter");
      await press("Enter");
      const list = document.querySelector<HTMLElement>("[role=log]")!;
      list.scrollTop = 0;
      await resize(100);
      assert.equal(list.scrollTop, 400);
      list.scrollTop = 30;
      await resize(120);
      assert.equal(list.scrollTop, 30);
    } finally {
      Reflect.deleteProperty(proto, "clientHeight");
      Reflect.deleteProperty(proto, "scrollHeight");
      if (before) Object.defineProperty(globalThis, "ResizeObserver", before);
      else Reflect.deleteProperty(globalThis, "ResizeObserver");
    }
  });
});

const ran: string[] = [];

const command = (label: string, over: Partial<ActionConfig> = {}) => ({
  id: label,
  label,
  run: ({ source }: { source: string }) => void ran.push(`${label}:${source}`),
  ...over,
});

const isShown = (dock: TestDock) => dock.state.isSurfaceOpen;

const pressKey = async (
  init: KeyboardEventInit = {},
  target: Element = document.body,
) => {
  const event = new window.KeyboardEvent("keydown", {
    bubbles: true,
    cancelable: true,
    ctrlKey: true,
    key: "k",
    ...init,
  });
  await act(async () => void target.dispatchEvent(event));
  await wait();
  return event.defaultPrevented;
};

describe("commands", () => {
  beforeEach(() => {
    ran.length = 0;
  });

  test("an exact name leads and Enter runs it at once", async () => {
    commands = [command("Exit", { keywords: ["sign out"] })];
    const dock = await open();
    assert.ok(!options().includes("Exit"), "sentences only while empty");
    await enter("sign out");
    assert.equal(options()[0], "Exit");
    await press("Enter");
    await wait();
    assert.deepEqual(ran, ["Exit:spotlight"]);
    assert.equal(entries().length, 0, "it is not kept in the history");
    assert.equal(isShown(dock), false);
  });

  test("a partial name comes after what was looked up", async () => {
    commands = [command("Land here")];
    await open();
    await enter("land");
    assert.ok(options()[0]?.includes("La La Land"));
    assert.equal(options().at(-1), "Land here");
    await enter("");
    await enter("land", 0);
    await press("Enter");
    await wait(260);
    assert.deepEqual(ran, [], "an early Enter waits for the files");
  });

  test("Tab completes a command", async () => {
    commands = [command("Preferences")];
    await open();
    await enter("prefer");
    assert.deepEqual(options(), ["Preferences"]);
    await press("Tab");
    assert.equal(box().value, "preferences");
  });

  test("hidden and disabled commands are not offered", async () => {
    commands = [
      command("Zebra one", { enabled: false }),
      command("Zebra two", { when: false }),
      command("Zebra three", { in: ["dock"] }),
    ];
    await open();
    await enter("zebra");
    assert.ok(options().every((option) => !option?.includes("Zebra")));
  });

  test("without sentences the commands show by themselves", async () => {
    commands = [command("One"), command("Two")];
    await open({ find: undefined, sentences: undefined });
    assert.deepEqual(options(), ["One", "Two"]);
    await enter("nothing");
    assert.ok(document.body.textContent.includes("Nothing found"));
  });

  test("a command can open a surface of its own", async () => {
    const other = defineSurface({
      component: () => h("p", { id: "other" }, "Other"),
      id: "other",
      title: "Other",
    });
    commands = [];
    const dock = await open();
    commands = [
      command("Other", {
        run: () => void other.open(dock.actions.openSurface, {}),
      }),
    ];
    await act(async () => rerender());
    await enter("other");
    await press("Enter");
    await wait(300);
    assert.ok(document.querySelector("#other"));
  });

  test("a command leaves the history at the dock's edge", async () => {
    commands = [command("Exit")];
    const dock = await open();
    await enter("archive la la");
    await press("Enter");
    await press("Enter");
    await wait();
    assert.equal(entries().length, 1);
    await enter("exit");
    await press("Enter");
    await wait();
    assert.equal(isShown(dock), false);
    assert.equal(dock.state.residentSurfaces.length, 1);
  });
});

describe("the key", () => {
  test("opens and closes from anywhere, once per press", async () => {
    const dock = await open();
    assert.equal(isShown(dock), true);
    assert.equal(await pressKey({}, box()), true);
    assert.equal(isShown(dock), false);
    await pressKey();
    assert.equal(isShown(dock), true);
    await pressKey({ repeat: true });
    assert.equal(isShown(dock), true, "a held key does not close it again");
    await dock.unmount();
  });

  test("stays out of the way of a window on top", async () => {
    const dock = await open();
    await pressKey();
    assert.equal(isShown(dock), false);
    function Window() {
      useOverlay(true);
      return null;
    }
    const view = await render(h(Window));
    assert.equal(await pressKey(), true);
    assert.equal(isShown(dock), false);
    await view.unmount();
    await wait(40);
    await pressKey();
    assert.equal(isShown(dock), true);
  });
});
