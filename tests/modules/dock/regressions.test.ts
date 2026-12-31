import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { act, createElement as h, useEffect, useState } from "react";
import { renderToString } from "react-dom/server";

import { ModuleHost, usePage } from "../../../src/core/kernel/index.ts";
import { globalEvents } from "../../../src/foundation/events/index.ts";
import {
  DOCK_EVENTS,
  OVERLAY_STATUS_STORAGE_KEY,
} from "../../../src/modules/dock/constants.ts";
import {
  defineHud,
  defineSurface,
  DockSurfaceExtension,
  lazySurface,
  useDockGuard,
  useDockHud,
  useDockRegistration,
} from "../../../src/modules/dock/index.ts";
import { dockModule } from "../../../src/modules/dock/module.tsx";
import { ThemeProvider } from "../../../src/react/theme/index.ts";
import { expectConsole } from "../../support/console.ts";
import {
  ABOUT,
  buttonNamed,
  dockElement,
  dockTestThemes,
  hides,
  HOME,
  mountDock,
  press,
  pressKey,
  shows,
  until,
  wait,
} from "../../support/dock.ts";
import { navigationTestState, TestRouter } from "../../support/router.ts";

expectConsole(/Module "dock" runs without its optional peers/);

const emit = async (event: string, payload: Record<string, unknown> = {}) => {
  await act(async () => globalEvents.emit(event, payload));
  await wait();
};

function Card({ fields = {}, title }: { fields?: object; title: string }) {
  useDockRegistration({ title, ...fields });
  return null;
}

describe("a dock with no cards", () => {
  test("renders nothing instead of crashing, then shows the first card", async () => {
    const dock = await mountDock({ cards: [] });
    assert.ok(!dockElement());
    await dock.show(h(Card, { fields: { path: "/" }, title: "Late" }));
    await shows(/Late/);
  });

  test("renders on the server", () => {
    navigationTestState.pathname = "/";
    assert.doesNotThrow(() =>
      renderToString(
        h(
          TestRouter,
          null,
          h(
            ThemeProvider,
            { themes: dockTestThemes } as never,
            h(ModuleHost, { modules: [dockModule] } as never, null),
          ),
        ),
      ),
    );
  });
});

describe("work in progress", () => {
  test("without its own HUD it leaves the page's card in place", async () => {
    const dock = await mountDock();
    await act(async () => {
      dock.actions.operations.start({ id: "upload", label: "Uploading" });
    });
    await wait();
    await shows(/Home/);
  });

  test("a HUD still shows when more important work has none", async () => {
    const dock = await mountDock();
    await act(async () => {
      dock.actions.operations.start({
        hud: () => h("p", null, "Encoding"),
        id: "encode",
      });
      dock.actions.operations.start({ id: "upload", priority: 10 });
    });
    await wait();
    await shows(/Encoding/);
  });
});

describe("surface extensions", () => {
  test("stay with the surface that declared them", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({
        component: () =>
          h(DockSurfaceExtension, { id: "own" } as never, "Save draft"),
        resident: { key: "a" },
        title: "A",
      });
    });
    await wait();
    await shows(/Save draft/);
    await act(async () => {
      dock.actions.minimizeSurface();
      void dock.actions.openSurface({
        component: () => h("p", null, "Second"),
        title: "B",
      });
    });
    await wait();
    await shows(/Second/);
    await hides(/Save draft/);
  });
});

function GuardedPage({ when }: { when: (to?: string) => unknown }) {
  useDockGuard({ message: "Leave the form?", when: when as never });
  return null;
}

describe("navigation guards", () => {
  function Draft() {
    const [draft, setDraft] = useState("empty");
    return h("button", { onClick: () => setDraft("typed") }, `draft:${draft}`);
  }

  test("the question shows over an open surface, which keeps its state", async () => {
    const dock = await mountDock({
      children: h(GuardedPage, { when: () => true }),
    });
    await act(async () => {
      void dock.actions.openSurface({ component: Draft, title: "Draft" });
    });
    await wait();
    await press("draft:empty");
    await act(async () => {
      assert.equal(await dock.actions.navigate("/about"), false);
    });
    await wait();
    await shows(/Leave the form\?/);
    await press("Stay");
    await shows(/draft:typed/);
    assert.deepEqual(navigationTestState.routerCalls, []);

    await act(async () => {
      await dock.actions.navigate("/about");
    });
    await wait();
    await press("Leave");
    assert.equal(navigationTestState.routerCalls[0]?.[1], "/about");
  });

  test("useDockGuard's condition is told where the user goes", async () => {
    const asked: unknown[] = [];
    const dock = await mountDock({
      children: h(GuardedPage, {
        when: (...route: unknown[]) => {
          asked.push(route);
          return false;
        },
      }),
    });
    await act(async () => {
      await dock.actions.navigate("/about");
    });
    assert.deepEqual(asked, [["/about", "/"]]);
  });

  const closeTab = () => {
    const event = new Event("beforeunload", { cancelable: true });
    window.dispatchEvent(event);
    return event.defaultPrevented;
  };

  test("only an answer known at once can hold the tab open", async () => {
    const dock = await mountDock({
      children: h(GuardedPage, { when: () => Promise.resolve(false) }),
    });
    assert.equal(closeTab(), false);
    await dock.show(h(GuardedPage, { when: () => true }));
    assert.equal(closeTab(), true);
  });
});

function HudPage({
  hud = {},
  label,
}: {
  hud?: Record<string, unknown>;
  label: string;
}) {
  useDockHud({
    component: () => h("p", null, label),
    id: `hud-${label}`,
    ...hud,
  });
  return null;
}

describe("HUDs", () => {
  test("dismissOnNavigate: false survives a route change", async () => {
    const dock = await mountDock({
      children: h(HudPage, {
        hud: { dismissOnNavigate: false },
        label: "Recording",
      }),
    });
    await shows(/Recording/);
    await dock.go("/about");
    await shows(/Recording/);
  });

  test("a HUD that arrives with the next page is not cleared with the last page's", async () => {
    const dock = await mountDock({
      children: h(HudPage, { key: "a", label: "First" }),
    });
    await dock.go("/about", h(HudPage, { key: "b", label: "Second" }));
    await shows(/Second/);
    await dock.go("/", null);
    await shows(/Home/);
  });

  test("a changed handler is the one that runs", async () => {
    const calls: number[] = [];
    const Bar = ({ onPick }: { onPick: () => void }) =>
      h("button", { onClick: onPick }, "Pick");
    function Page({ count }: { count: number }) {
      useDockHud({
        component: Bar,
        id: "pick",
        props: { onPick: () => calls.push(count) },
      });
      return null;
    }
    const dock = await mountDock({ children: h(Page, { count: 1 }) });
    await dock.show(h(Page, { count: 2 }));
    await press("Pick");
    assert.deepEqual(calls, [2]);

    const hud = defineHud({ component: Bar as never, id: "pick" });
    await dock.show(null);
    await act(async () => {
      const handle = hud.show(dock.actions.setHud, {
        onPick: () => calls.push(3),
      });
      handle.update({ onPick: () => calls.push(4) });
    });
    await wait();
    await press("Pick");
    assert.deepEqual(calls, [2, 4]);
  });

  test("title, description, icon and actions draw a HUD without a component", async () => {
    let deleted = 0;
    const dock = await mountDock();
    await act(async () => {
      dock.actions.setHud({
        actions: [{ label: "Delete", onClick: () => (deleted += 1) }],
        description: "They can't be brought back",
        id: "selection",
        title: "3 selected",
      });
    });
    await wait();
    await shows(/3 selected/);
    await shows(/They can't be brought back/);
    await press("Delete");
    assert.equal(deleted, 1);
  });
});

describe("surface definitions", () => {
  const rating = defineSurface({
    component: ({ film }: { film: string }) => h("p", null, `Rate ${film}`),
    title: "Rate",
  });
  const lazy = lazySurface(() => Promise.resolve(rating));
  const picker = defineSurface({
    component: () => h("p", null, "Pick one"),
    title: "Pick",
  });

  for (const [name, surface] of [
    ["defineSurface", rating],
    ["lazySurface", lazy],
  ] as const)
    test(`a page opens a ${name} result by its name`, async () => {
      const page: { current: ReturnType<typeof usePage> | null } = {
        current: null,
      };
      function Page() {
        const api = usePage({
          dock: { surfaces: { rating: surface as never } },
        });
        useEffect(() => {
          page.current = api;
        });
        return null;
      }
      await mountDock({ children: h(Page) });
      let result: unknown;
      await act(async () => {
        result = page.current!.modules.dock!.surface("rating", {
          film: "Alien",
        });
      });
      await wait();
      await shows(/Rate Alien/);
      assert.ok(result instanceof Promise);
      await act(async () => page.current!.modules.dock!.closeAllSurfaces());
      await wait();
      await act(async () => {
        void page.current!.modules.dock!.surface(surface as never, {
          film: "Heat",
        });
      });
      await wait();
      await shows(/Rate Heat/);
    });

  test("a defined surface knows it is open, and opens without being called", async () => {
    const handle: { current: { isOpen: boolean } | null } = { current: null };
    function Reader() {
      const value = picker.use();
      useEffect(() => {
        handle.current = value;
      });
      return null;
    }
    const dock = await mountDock({ children: h(Reader) });
    assert.equal(handle.current!.isOpen, false);
    await act(async () => {
      void dock.actions.openSurface(picker as never);
    });
    await wait();
    await shows(/Pick one/);
    assert.equal(handle.current!.isOpen, true);
  });
});

describe("page actions", () => {
  test("are drawn once", async () => {
    function Page() {
      usePage({
        dock: {
          actions: [{ icon: "plus", key: "add", tooltip: "Add" }],
          description: "d",
        },
        title: "List",
      });
      return null;
    }
    await mountDock({ cards: [HOME], children: h(Page) });
    assert.equal(buttonNamed("Add").length, 1);
  });

  test("without keys do not replace the layout's", async () => {
    function Actions({ name }: { name: string }) {
      usePage({ dock: { actions: [{ icon: "plus", tooltip: name }] } });
      return null;
    }
    await mountDock({
      children: [
        h(Actions, { key: "layout", name: "Layout" }),
        h(Actions, { key: "page", name: "Page" }),
      ],
    });
    assert.equal(buttonNamed("Layout").length, 1);
    assert.equal(buttonNamed("Page").length, 1);
  });
});

describe("statuses", () => {
  const SET = DOCK_EVENTS.STATUS_SET;
  const CLEAR = DOCK_EVENTS.STATUS_CLEAR;

  test("coming back online leaves another status alone", async () => {
    await mountDock();
    await emit(SET, { duration: null, title: "Signing in", type: "LOGIN" });
    await shows(/Signing in/);
    await act(async () => {
      window.dispatchEvent(new Event("online"));
    });
    await wait();
    await shows(/Signing in/);
  });

  test("a rejected status does not touch the shown one's timer or storage", async () => {
    await mountDock();
    await emit(SET, { duration: 500, title: "Signing in", type: "LOGIN" });
    await emit(SET, { duration: 9000, title: "Saved", type: "SAVED" });
    await shows(/Signing in/);
    assert.equal(
      JSON.parse(window.sessionStorage.getItem(OVERLAY_STATUS_STORAGE_KEY)!)
        .type,
      "LOGIN",
    );
    await wait(500);
    await shows(/Home/);
  });

  test("clearing another type does not stop the shown one's timer", async () => {
    await mountDock();
    await emit(SET, { duration: 400, title: "Signing in", type: "LOGIN" });
    await emit(CLEAR, { type: "SAVED" });
    await shows(/Signing in/);
    await wait(500);
    await shows(/Home/);
  });
});

describe("the open deck", () => {
  const cardNamed = (title: string) =>
    [
      ...document.querySelectorAll<HTMLElement>(
        '#dock-card-stack > [role="button"]',
      ),
    ].find((card) => card.textContent?.includes(title))!;
  const openDeck = async () => {
    const dock = await mountDock();
    await act(async () => dock.actions.setExpanded(true));
    await wait();
    return dock;
  };

  for (const key of ["Enter", " "])
    test(`${key === " " ? "Space" : key} opens the focused back card`, async () => {
      await openDeck();
      const about = cardNamed("About");
      await act(async () => about.focus());
      await pressKey(key, about);
      assert.equal(navigationTestState.routerCalls[0]?.[1], "/about");
    });

  test("arrow keys move focus between the cards", async () => {
    await openDeck();
    await pressKey("ArrowDown");
    assert.ok(document.activeElement === cardNamed("About"));
    await pressKey("ArrowDown", document.activeElement);
    assert.match(document.activeElement?.textContent ?? "", /Home/);
    await pressKey("ArrowUp", document.activeElement);
    assert.ok(document.activeElement === cardNamed("About"));
  });

  test("Escape closes it while a card has focus", async () => {
    const dock = await openDeck();
    const about = cardNamed("About");
    await act(async () => about.focus());
    await pressKey("Escape", about);
    assert.equal(dock.state.expanded, false);
  });

  test("a search keeps the page's card and lists the matches behind it", async () => {
    const dock = await openDeck();
    await act(async () => dock.actions.setSearchQuery("abo"));
    await wait();
    await shows(/Home/);
    assert.ok(await until(() => Boolean(cardNamed("About"))));
    await act(async () => dock.actions.setSearchQuery("nothing"));
    await wait();
    await shows(/Home/);
    assert.ok(await until(() => !cardNamed("About")));
  });
});

describe("cards", () => {
  test("DOCK_NAVIGATE names the card that was followed", async () => {
    const seen: unknown[] = [];
    const stop = globalEvents.subscribe(DOCK_EVENTS.NAVIGATE, (event) =>
      seen.push((event.item as { title?: string } | undefined)?.title),
    );
    const dock = await mountDock();
    await act(async () => {
      await dock.actions.navigate("/about", { item: { title: "About" } });
    });
    stop();
    assert.deepEqual(seen, ["About"]);
  });

  test("the card of a page on its way comes with its action", async () => {
    const dock = await mountDock({
      cards: [HOME, { ...ABOUT, action: h("button", null, "Chapters") }],
    });
    await act(async () => {
      void dock.actions.navigate("/about");
    });
    await shows(/About.*Chapters/);
    assert.equal(navigationTestState.pathname, "/");
  });

  test("a badge finds its card whatever the case of its name", async () => {
    await mountDock({ cards: [{ ...HOME, icon: "mail", name: "Inbox" }] });
    await emit(DOCK_EVENTS.UPDATE_BADGE, { key: "Inbox", value: 4 });
    await shows(/4/);
    await emit(DOCK_EVENTS.UPDATE_BADGE, { key: "inbox", value: 5 });
    await shows(/5/);
  });

  test("a badge belongs to its own card and waits for it", async () => {
    const inbox = { badge: 3, icon: "mail", name: "Inbox", path: "/" };
    const alerts = { icon: "bell", name: "Alerts", path: "/alerts" };
    const dock = await mountDock({ cards: [inbox, alerts] });
    await shows(/3/);
    await dock.go("/alerts");
    await hides(/3/);
    await emit(DOCK_EVENTS.UPDATE_BADGE, { key: "inbox", value: 8 });
    await dock.go("/");
    await shows(/8/);
  });
});

describe("a popup portaled out of the dock", () => {
  const pointerDown = async (target: Element) => {
    await act(async () => {
      target.dispatchEvent(new PointerEvent("pointerdown", { bubbles: true }));
    });
    await wait();
  };

  test("pressing inside a modal dialog keeps the surface open", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({
        component: () => h("p", null, "Picker"),
        title: "A",
      });
    });
    await wait();
    await shows(/Picker/);

    const popup = document.createElement("div");
    popup.setAttribute("role", "dialog");
    popup.setAttribute("aria-modal", "true");
    const option = popup.appendChild(document.createElement("div"));
    document.body.append(popup);

    await pointerDown(option);
    await shows(/Picker/);

    popup.remove();
    await pointerDown(document.body);
    await hides(/Picker/);
  });

  test("pressing inside a native dialog keeps the surface open", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({
        component: () => h("p", null, "Picker"),
        title: "A",
      });
    });
    await wait();
    await shows(/Picker/);

    const dialog = document.createElement("dialog");
    const option = dialog.appendChild(document.createElement("div"));
    document.body.append(dialog);

    await pointerDown(option);
    await shows(/Picker/);

    dialog.remove();
    await pointerDown(document.body);
    await hides(/Picker/);
  });
});
