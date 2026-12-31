import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, test } from "node:test";
import { act } from "react";

import type { DockHoldOutcome } from "../../../../src/modules/dock/types/index.ts";
import {
  action,
  AWAY,
  burst,
  button,
  card,
  carried,
  carry,
  change,
  click,
  done,
  dropOn,
  find,
  fire,
  key,
  landed,
  mount,
  note,
  ON_DOCK,
  ON_SAVE,
  piece,
  pointer,
  spoken,
  target,
  wait,
} from "../../../support/hold.ts";

const sizes = (["offsetHeight", "offsetWidth"] as const).map(
  (name) =>
    [
      name,
      Object.getOwnPropertyDescriptor(HTMLElement.prototype, name)!,
    ] as const,
);

beforeEach(() => window.sessionStorage.clear());
afterEach(async () => {
  for (const [name, original] of sizes)
    Object.defineProperty(HTMLElement.prototype, name, original);
  await fire(window, pointer("pointercancel", 0, 0));
});

describe("picking up", () => {
  test("a drag of 6 px lifts, a shorter one does not", async () => {
    await mount([{ thing: note("a") }]);
    await fire(piece("a"), pointer("pointerdown", 40, 40));
    await fire(window, pointer("pointermove", 45, 40));
    assert.ok(!carried());
    await fire(window, pointer("pointermove", 46, 40));
    assert.ok(carried());
    assert.ok(find("[data-dock-hold-halo]"));
    assert.ok(piece("a").hasAttribute("data-dock-lifted"));
  });

  test("the glass around a big piece is as wide as around a small one", async () => {
    await mount([{ at: "20,20,560,200", thing: note("a") }]);
    await carry("a", ...AWAY);
    const halo = find("[data-dock-hold-halo] > *")!;
    assert.equal(halo.style.width, "308px");
    assert.equal(halo.style.height, "128px");
  });

  test("the click after a carry is swallowed and the next one is not", async () => {
    const clicks: string[] = [];
    await mount([{ clicks, tag: "a", thing: note("a") }]);
    await carry("a", ...AWAY);
    await fire(window, pointer("pointerup", ...AWAY));
    await fire(piece("a"), click());
    assert.deepEqual(clicks, []);
    await landed();
    await fire(piece("a"), click());
    assert.deepEqual(clicks, ["a"]);
  });

  test("a button let go long after Escape opens nothing", async () => {
    const clicks: string[] = [];
    await mount([{ clicks, tag: "a", thing: note("a") }]);
    await carry("a", ...AWAY);
    await fire(window, key("Escape"));
    await landed();
    await wait(80);
    await fire(window, pointer("pointerup", 40, 40));
    await fire(piece("a"), click());
    assert.deepEqual(clicks, []);
    await wait(80);
    await fire(piece("a"), click());
    assert.deepEqual(clicks, ["a"]);
  });

  test("a button let go out of sight does not cost the next click", async () => {
    const clicks: string[] = [];
    await mount([{ clicks, tag: "a", thing: note("a") }]);
    await carry("a", ...AWAY);
    await fire(window, new Event("blur"));
    await landed();
    await fire(piece("a"), pointer("pointerdown", 40, 40));
    await fire(window, pointer("pointerup", 40, 40));
    await fire(piece("a"), click());
    assert.deepEqual(clicks, ["a"]);
  });

  test("something else losing focus does not end a press or a carry", async () => {
    await mount([{ thing: note("a") }, { thing: note("b") }]);
    await fire(piece("a"), pointer("pointerdown", 40, 40));
    await fire(piece("b"), new FocusEvent("blur"));
    await fire(window, pointer("pointermove", 90, 90));
    assert.ok(carried());
    await fire(piece("b"), new FocusEvent("blur"));
    assert.ok(carried());
    await fire(window, key("Escape"));
    await landed();
    await fire(piece("a"), key("h"));
    await fire(piece("b"), new FocusEvent("blur"));
    assert.ok(carried());
  });

  test("a drag begun while the last piece is flying home waits for it", async () => {
    const clicks: string[] = [];
    await mount([{ thing: note("a") }, { clicks, tag: "b", thing: note("b") }]);
    await carry("a", ...AWAY);
    const press = (): [EventTarget, Event][] => [
      [piece("b"), pointer("pointerdown", 40, 40)],
      [window, pointer("pointermove", 60, 60)],
    ];
    await burst(
      [window, key("Escape")],
      [window, pointer("pointerup", ...AWAY)],
      ...press(),
      [window, pointer("pointerup", 60, 60)],
      [piece("b"), click()],
      ...press(),
    );
    assert.deepEqual(clicks, [], "a drag is never a click");

    await landed();
    await fire(window, pointer("pointermove", 90, 90));
    assert.ok(piece("b").hasAttribute("data-dock-lifted"));
  });

  test("a drag along a strip that scrolls is the strip's, across it lifts", async () => {
    await mount([{ axis: "x", thing: note("a") }]);
    await fire(piece("a"), pointer("pointerdown", 40, 40));
    await fire(window, pointer("pointermove", 50, 44));
    await fire(window, pointer("pointermove", 50, 90));
    assert.ok(!carried(), "a scroll never turns into a carry");
    await fire(window, pointer("pointerup", 50, 90));

    await fire(piece("a"), pointer("pointerdown", 40, 40));
    await fire(window, pointer("pointermove", 44, 50));
    assert.ok(carried());
  });

  test("focus goes back to the handle that was used", async () => {
    await mount([{ tag: "div", thing: note("a"), withHandle: true }]);
    const handle = find('[data-handle="a"]')!;
    handle.focus();
    await fire(handle, key("h"));
    assert.ok(carried());
    handle.blur();
    await fire(window, key("Escape"));
    await landed();
    assert.ok(document.activeElement === handle);
  });

  test("a dock that goes away mid-carry lets go of the keys", async () => {
    const { unmount } = await mount([{ thing: note("a") }]);
    await fire(piece("a"), key("h"));
    assert.ok(carried());
    await unmount();

    const other = document.body.appendChild(document.createElement("button"));
    other.focus();
    assert.equal((await fire(other, key("x"))).defaultPrevented, false);
    await fire(window, key("Escape"));
    await wait(800);
    assert.ok(document.activeElement === other, "nothing steals focus later");
    other.remove();
  });

  test("a modified or secondary press never lifts", async () => {
    await mount([{ thing: note("a") }]);
    for (const init of [{ metaKey: true }, { button: 2 }]) {
      await fire(piece("a"), pointer("pointerdown", 40, 40, init));
      await fire(window, pointer("pointermove", 90, 40));
      assert.ok(!carried());
      await fire(window, pointer("pointerup", 90, 40));
    }
  });

  test("touch waits 280 ms and leaves scrolling alone until then", async () => {
    await mount([{ thing: note("a") }]);
    const touch = { pointerType: "touch" };
    const scroll = () =>
      new Event("touchmove", { bubbles: true, cancelable: true });
    await fire(piece("a"), pointer("pointerdown", 40, 40, touch));
    assert.equal((await fire(piece("a"), scroll())).defaultPrevented, false);
    await fire(window, pointer("pointermove", 40, 49, touch));
    await wait(320);
    assert.ok(!carried(), "9 px is a scroll");

    await fire(piece("a"), pointer("pointerdown", 40, 40, touch));
    await wait(320);
    assert.ok(carried());
    assert.equal((await fire(piece("a"), scroll())).defaultPrevented, true);
    const menu = new Event("contextmenu", { bubbles: true, cancelable: true });
    assert.equal((await fire(piece("a"), menu)).defaultPrevented, true);
  });

  test("Escape, a lost pointer, a second finger and blur drop nothing", async () => {
    let runs = 0;
    const run = () => {
      runs += 1;
      return done("Saved");
    };
    await mount([{ thing: note("a") }], { actions: [action({ run })] });
    for (const event of [
      () => key("Escape"),
      () => pointer("pointercancel", 0, 0),
      () => pointer("pointerdown", 0, 0, { isPrimary: false, pointerId: 2 }),
      () => new Event("blur"),
    ]) {
      await carry("a", ...ON_SAVE);
      assert.ok(carried());
      await fire(window, event());
      await fire(window, pointer("pointerup", ...ON_SAVE));
      await landed();
      assert.ok(!carried());
      assert.equal(piece("a").hasAttribute("data-dock-lifted"), false);
    }
    assert.equal(runs, 0);
  });

  test("a carry outlives the element it came from", async () => {
    const { show } = await mount([{ thing: note("a") }]);
    await carry("a", ...AWAY);
    await show([]);
    assert.ok(carried());
    await fire(window, pointer("pointermove", ...ON_SAVE));
    await fire(window, pointer("pointerup", ...ON_SAVE));
    await landed();
    assert.match(spoken(), /Saved/);
  });

  test("a text field is typed in, and its handle picks it up", async () => {
    await mount([
      { tag: "div", thing: note("a"), withField: true },
      {
        tag: "div",
        thing: note("b"),
        withField: true,
        withHandle: true,
      },
    ]);
    for (const id of ["a", "b"]) {
      const field = find(`[data-field="${id}"]`)!;
      await fire(field, pointer("pointerdown", 40, 40));
      await fire(window, pointer("pointermove", 90, 40));
      await fire(field, key("h"));
      assert.ok(!carried(), id);
      await fire(window, pointer("pointerup", 90, 40));
    }
    const field = find('[data-field="b"]') as HTMLInputElement;
    field.value = "changed";
    await fire(find('[data-handle="b"]')!, pointer("pointerdown", 40, 40));
    await fire(window, pointer("pointermove", 90, 40));
    assert.equal(
      carried()!.querySelector("input")!.value,
      "changed",
      "the carried copy shows what was typed",
    );
  });

  test("nothing is held without an app, a thing, or while a surface is open", async () => {
    await mount([{ thing: note("a") }], null);
    await carry("a", ...AWAY);
    assert.ok(!carried());
    assert.ok(!find("[data-dock-hold]"));
  });

  test("an open surface keeps the page's things in place", async () => {
    const { dock } = await mount([{ thing: note("a") }, { thing: null }]);
    await carry("none", ...AWAY);
    assert.ok(!carried());
    await fire(window, pointer("pointerup", ...AWAY));
    await act(async () => {
      void dock.actions.openSurface({
        component: () => null,
        title: "Open",
      } as never);
    });
    await fire(piece("a"), key("h"));
    assert.ok(!carried());
  });
});

describe("letting go", () => {
  test("only actions for its kind are offered, and the card says what happens", async () => {
    await mount([{ thing: note("a") }], {
      actions: [
        action(),
        action({ id: "send", kinds: ["file"], label: "Send" }),
        action({ id: "all", label: "All", takes: "many" }),
      ],
    });
    assert.ok(!target());
    await carry("a", ...ON_SAVE);
    assert.ok(target());
    assert.ok(!target("send"));
    assert.ok(!target("all"));
    assert.ok(target()!.hasAttribute("data-aimed"));
    assert.match(card().textContent, /Note a/);
    assert.match(card().textContent, /Let go to save Note a/);
    await fire(window, pointer("pointermove", ...ON_DOCK));
    assert.match(card().textContent, /Let go to hold it/);
  });

  test("a finished action shows its result, and undo runs once", async () => {
    let undone = 0;
    await mount([{ thing: note("a") }], {
      actions: [action({ run: () => done("Saved", () => undone++) })],
    });
    await dropOn("a", ...ON_SAVE);
    assert.ok(target()!.hasAttribute("data-done"));
    assert.match(card().textContent, /Saved/);
    await wait(1100);
    assert.ok(!target());
    const undo = button("Undo")!;
    await fire(undo, click());
    await fire(undo, click());
    assert.equal(undone, 1);
  });

  test("a refused action says why and never runs", async () => {
    let runs = 0;
    await mount([{ thing: note("a") }], {
      actions: [
        action({
          refuse: () => "Already saved",
          run: () => {
            runs += 1;
            return done("Saved");
          },
        }),
      ],
    });
    await carry("a", ...ON_SAVE);
    assert.ok(target()!.hasAttribute("data-refused"));
    assert.match(card().textContent, /Already saved/);
    await fire(window, pointer("pointerup", ...ON_SAVE));
    await landed();
    assert.equal(runs, 0);
    assert.match(spoken(), /Already saved/);
  });

  test("a failed or thrown action leaves the hand as it was", async () => {
    const outcomes: (() => DockHoldOutcome)[] = [
      () => ({ status: "failed" }),
      () => {
        throw new Error("no");
      },
    ];
    const { dock } = await mount([], {
      actions: [action({ run: () => outcomes.shift()!() })],
    });
    await act(async () => void dock.hold.hold(note("x")));
    const { error } = console;
    console.error = () => {};
    for (let turn = 0; turn < 2; turn += 1) {
      await fire(find('[data-dock-held="x"]')!, pointer("pointerdown", 0, 0));
      await fire(window, pointer("pointermove", 60, 60));
      await fire(window, pointer("pointermove", ...ON_SAVE));
      await fire(window, pointer("pointerup", ...ON_SAVE));
      await landed();
      assert.equal(dock.hold.things.length, 1);
      assert.equal(spoken(), "");
    }
    console.error = error;
    assert.equal(outcomes.length, 0);
  });

  test("two actions at once settle on their own things", async () => {
    const finish: Record<string, (outcome: DockHoldOutcome) => void> = {};
    const { dock } = await mount([{ thing: note("a") }, { thing: note("b") }], {
      actions: [
        action({
          run: ([{ key: id }]) =>
            new Promise((resolve) => {
              finish[id] = resolve;
            }),
        }),
      ],
    });
    await act(async () => {
      dock.hold.hold(note("a"));
      dock.hold.hold(note("b"));
    });
    await dropOn("a", ...ON_SAVE);
    assert.ok(target()!.hasAttribute("data-busy"));
    await dropOn("b", ...ON_SAVE);
    await act(async () => finish.b(done("Saved b")));
    assert.deepEqual(
      dock.hold.things.map((thing) => thing.key),
      ["a"],
    );
    assert.match(spoken(), /Note b\. Saved b/);
    await act(async () => finish.a({ status: "failed" }));
    assert.equal(dock.hold.things.length, 1);
  });

  test("the hand takes, gives back and says when it is full", async () => {
    const { dock } = await mount([{ thing: note("a") }, { thing: note("b") }], {
      limit: 1,
    });
    await dropOn("a", ...ON_DOCK);
    assert.equal(dock.hold.things.length, 1);
    assert.match(spoken(), /In your hand/);
    await dropOn("b", ...ON_DOCK);
    assert.equal(dock.hold.things.length, 1);
    assert.match(spoken(), /Your hand is full/);

    await fire(find('[data-dock-held="a"]')!, pointer("pointerdown", 0, 0));
    await fire(window, pointer("pointermove", 10, 10));
    await fire(window, pointer("pointerup", 10, 10));
    await landed();
    assert.equal(dock.hold.things.length, 1, "a small slip keeps it");

    await fire(find('[data-dock-held="a"]')!, pointer("pointerdown", 0, 0));
    await fire(window, pointer("pointermove", 60, 60));
    await fire(window, pointer("pointermove", ...AWAY));
    await fire(window, pointer("pointerup", ...AWAY));
    await landed();
    assert.equal(dock.hold.things.length, 0);
    await fire(button("Undo")!, click());
    assert.equal(dock.hold.things.length, 1);
  });

  test("a project without a hand offers only its actions", async () => {
    const { dock } = await mount([{ thing: note("a") }], { limit: 0 });
    await dropOn("a", ...ON_DOCK);
    assert.equal(dock.hold.things.length, 0);
    assert.equal(spoken(), "");
  });
});

describe("the hand", () => {
  const all = action({
    id: "all",
    label: (things) => `Bundle ${things.length}`,
    takes: "many",
  });

  test("it fans out at rest and leaves while something is carried", async () => {
    const { dock } = await mount([{ thing: note("a") }]);
    assert.ok(!find("[data-dock-hold-fan]"));
    await act(async () => void dock.hold.hold(note("x")));
    const list = find("[data-dock-hold-fan] ul")!;
    assert.equal(list.getAttribute("aria-label"), "In your hand");
    assert.equal(list.querySelectorAll("button").length, 1);
    await carry("a", ...AWAY);
    assert.ok(list.hasAttribute("inert"));
  });

  test("an action for many gets its own kind, in the order held", async () => {
    const got: string[][] = [];
    const { dock } = await mount([], {
      actions: [
        {
          ...all,
          run: (things) => {
            got.push(things.map((thing) => thing.key));
            return { status: "handed" };
          },
        },
      ],
    });
    await act(async () => void dock.hold.hold(note("x")));
    assert.equal(button("Bundle 1"), undefined);
    await act(async () => {
      dock.hold.hold(note("f", "file"));
      dock.hold.hold(note("y"));
    });
    await fire(button("Bundle 2")!, click());
    assert.deepEqual(got, [["x", "y"]]);
    assert.equal(dock.hold.things.length, 3, "handing over takes nothing");
  });

  test("the keyboard lifts, chooses, drops and cancels", async () => {
    const ran: string[] = [];
    const run = (id: string) => () => {
      ran.push(id);
      return done(id);
    };
    await mount([{ thing: note("a") }], {
      actions: [
        action({ run: run("save") }),
        action({ id: "send", label: "Send", run: run("send") }),
      ],
    });
    piece("a").focus();
    await fire(piece("a"), key("h"));
    await wait(40);
    assert.ok(target("save")!.hasAttribute("data-aimed"));
    await fire(piece("a"), key("ArrowRight"));
    assert.ok(target("send")!.hasAttribute("data-aimed"));
    await fire(piece("a"), key("ArrowRight"));
    assert.match(spoken(), /Let go to hold it/);
    await fire(piece("a"), key("ArrowLeft"));
    await fire(piece("a"), key("Enter"));
    await landed();
    assert.deepEqual(ran, ["send"]);

    await fire(piece("a"), key("h"));
    await wait(40);
    await fire(piece("a"), key("Escape"));
    await landed();
    assert.ok(!carried());
    assert.ok(document.activeElement === piece("a"));
    assert.deepEqual(ran, ["send"]);
  });

  test("residents above the dock make room while something is carried", async () => {
    const { dock } = await mount([{ thing: note("a") }]);
    await act(async () => {
      for (let index = 0; index < 5; index += 1)
        void dock.actions.openSurface({
          component: () => null,
          minimized: true,
          resident: { key: `chip-${index}` },
          title: `Chip ${index}`,
        } as never);
    });
    await wait(60);
    const above = () =>
      document.querySelectorAll('[data-side="top"] [data-dock-resident]')
        .length;
    assert.ok(above() > 0);
    await carry("a", ...AWAY);
    await wait(400);
    assert.equal(above(), 0);
    await fire(window, key("Escape"));
    await landed();
    await wait(60);
    assert.ok(above() > 0);
  });

  test("the fan is walked and emptied by keyboard", async () => {
    const { dock } = await mount([]);
    await act(async () => {
      for (const id of ["x", "y"]) dock.hold.hold(note(id));
    });
    const held = (id: string) => find(`[data-dock-held="${id}"]`)!;
    await act(async () => held("x").focus());
    await fire(held("x"), key("ArrowRight"));
    assert.ok(document.activeElement === held("y"));
    await fire(held("y"), key("Delete"));
    assert.deepEqual(
      dock.hold.things.map((thing) => thing.key),
      ["x"],
    );
    assert.ok(document.activeElement === held("x"));
  });

  const crowd = async (sizes: Partial<Record<"height" | "width", number>>) => {
    const { dock } = await mount([]);
    const names = { height: "offsetHeight", width: "offsetWidth" } as const;
    for (const side of ["height", "width"] as const)
      Object.defineProperty(HTMLElement.prototype, names[side], {
        configurable: true,
        get(this: HTMLElement) {
          return this.matches("[data-dock-resident], [data-side]")
            ? (sizes[side] ?? 0)
            : 0;
        },
      });
    return dock;
  };
  const isOneWithCount = async (count: number) => {
    const all = find(`[aria-label="${count} in your hand"]`)!;
    assert.ok(all, "one picture and a count");
    assert.equal(all.getAttribute("aria-expanded"), "false");
    assert.match(all.textContent ?? "", new RegExp(`${count}$`));
    assert.ok(!find("[data-dock-hold-fan]"));
    await fire(all, click());
    assert.equal(
      document.querySelectorAll("[data-dock-hold-fan] [data-dock-held]").length,
      count,
      "it opens into the fan",
    );
    await fire(document.body, pointer("pointerdown", 5, 5));
    await wait(40);
    assert.ok(!find("[data-dock-hold-fan]"), "and closes outside it");
  };

  test("beside residents the hand is one picture and a count", async () => {
    const dock = await crowd({ height: 40 });
    await act(async () => {
      for (const id of ["x", "y"]) dock.hold.hold(note(id));
      for (let index = 0; index < 5; index += 1)
        void dock.actions.openSurface({
          component: () => null,
          minimized: true,
          resident: { key: `chip-${index}` },
          title: `Chip ${index}`,
        } as never);
    });
    await wait(80);
    await isOneWithCount(2);
  });

  test("with no room beside its buttons the hand is one picture and a count", async () => {
    const dock = await crowd({ width: 5000 });
    await act(async () => {
      for (const id of ["x", "y", "z"]) dock.hold.hold(note(id));
    });
    await wait(80);
    await isOneWithCount(3);
  });
});

describe("two things at once", () => {
  const slow = () => {
    let finish = (_: ReturnType<typeof done>) => {};
    const result = new Promise<ReturnType<typeof done>>((resolve) => {
      finish = resolve;
    });
    return {
      finish: (value: ReturnType<typeof done>) => finish(value),
      result,
    };
  };

  test("a result that comes during the next carry is told after it", async () => {
    const { finish, result } = slow();
    let undone = 0;
    await mount([{ thing: note("a") }, { thing: note("b") }], {
      actions: [action({ run: () => result })],
    });
    await dropOn("a", ...ON_SAVE);
    await carry("b", ...AWAY);
    await act(async () => finish(done("Saved", () => void (undone += 1))));
    await fire(window, key("Escape"));
    await fire(window, pointer("pointerup", ...AWAY));
    await landed();
    await wait(60);
    assert.match(card().textContent ?? "", /Saved/);
    await wait(1100);
    await fire(button("Undo")!, click());
    assert.equal(undone, 1);
  });

  test("an owner's carry and results end with the owner", async () => {
    const { finish, result } = slow();
    const options: Parameters<typeof mount>[1] = {
      actions: [action({ run: () => result })],
      owner: "a",
    };
    const pieces = [{ thing: note("a") }, { thing: note("b") }];
    const { dock, show } = await mount(pieces, options);
    await dropOn("a", ...ON_SAVE);
    await carry("b", ...ON_DOCK);
    await change(options, { owner: "b" });
    await show([...pieces]);
    await fire(window, pointer("pointerup", ...ON_DOCK));
    await landed();
    await act(async () => finish(done("Saved")));
    await wait(60);
    assert.deepEqual(dock.hold.things, []);
    assert.doesNotMatch(card().textContent ?? "", /Saved/);
  });

  test("a surface that opens ends the carry and gets the keys", async () => {
    const { dock } = await mount([{ thing: note("a") }]);
    await fire(piece("a"), key("h"));
    assert.ok(carried());
    await act(async () => {
      void dock.actions.openSurface({
        component: () => null,
        title: "Log",
      } as never);
    });
    await landed();
    assert.equal((await fire(document.body, key("x"))).defaultPrevented, false);
  });

  test("focus returns to a held thing when its action fails", async () => {
    const { dock } = await mount([], {
      actions: [action({ run: () => ({ status: "failed" }) })],
    });
    await act(async () => void dock.hold.hold(note("a")));
    await wait(60);
    const held = find("[data-dock-hold-fan] button")!;
    await act(async () => held.focus());
    await fire(held, key("h"));
    await act(async () => held.blur());
    await wait(40);
    await fire(window, key("Enter"));
    await landed();
    await wait(80);
    assert.ok(document.activeElement === find("[data-dock-hold-fan] button"));
  });
});
