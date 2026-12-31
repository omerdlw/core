import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { act, createElement as h, useEffect } from "react";

import {
  EVENT_TYPES,
  globalEvents,
} from "../../../src/foundation/events/index.ts";
import { DOCK_EVENTS } from "../../../src/modules/dock/constants.ts";
import {
  useDockHeight,
  useDockRegistration,
} from "../../../src/modules/dock/index.ts";
import { isOverlayOpen } from "../../../src/react/hooks/index.ts";
import { expectConsole } from "../../support/console.ts";
import { mountDock, shows, wait } from "../../support/dock.ts";

expectConsole(/Module "dock" runs without its optional peers/);

function NotFoundPage() {
  useEffect(() => {
    globalEvents.emit(DOCK_EVENTS.NOT_FOUND, { title: "Nothing here" });
    return () => globalEvents.emit(DOCK_EVENTS.NOT_FOUND, { clear: true });
  }, []);
  return null;
}

function BrokenPage() {
  useEffect(() => {
    globalEvents.emit(EVENT_TYPES.APP_ERROR, { message: "It broke" });
  }, []);
  return null;
}

const Form = () => h("button", { id: "first" }, "First");

describe("a page that reports from its first effect", () => {
  test("shows its 404 on the first load", async () => {
    await mountDock({ children: h(NotFoundPage) });
    await wait();
    await shows(/Nothing here/);
  });

  test("shows its 404 after a navigation", async () => {
    const dock = await mountDock();
    await dock.go("/about", h(NotFoundPage));
    await wait();
    await shows(/Nothing here/);
  });

  test("shows its error on the first load", async () => {
    await mountDock({ children: h(BrokenPage) });
    await wait();
    await shows(/It broke/);
  });
});

describe("the height the dock rests at", () => {
  test("stays while something is open on the dock", async () => {
    let seen: ReturnType<typeof useDockHeight> | null = null;
    function Probe() {
      const height = useDockHeight();
      useEffect(() => {
        seen = height;
      });
      return null;
    }
    const dock = await mountDock({ children: h(Probe) });
    const set = async (height: number, isAtRest?: boolean) => {
      await act(async () => dock.actions.setDockHeight(height, isAtRest));
      return [seen!.dockHeight, seen!.restHeight];
    };
    assert.deepEqual(await set(100), [100, 100]);
    assert.deepEqual(await set(480, false), [480, 100]);
    assert.deepEqual(await set(480), [480, 480]);
    assert.deepEqual(await set(90), [90, 90]);
  });

  test("a card can say that it is only passing", async () => {
    function Search() {
      useDockRegistration({ isTransient: true, path: "/", title: "Search" });
      return null;
    }
    const dock = await mountDock({ children: h(Search) });
    await shows(/Search/);
    assert.equal(dock.state.activeItem?.isTransient, true);
  });
});

describe("where focus lands when a surface opens", () => {
  test("on its first control", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({ component: Form, title: "Form" });
    });
    await wait();
    assert.equal(document.activeElement?.id, "first");
  });

  test("on the surface itself without autoFocus", async () => {
    const dock = await mountDock();
    await act(async () => {
      void dock.actions.openSurface({
        autoFocus: false,
        component: Form,
        title: "Form",
      });
    });
    await wait();
    assert.equal(document.activeElement?.getAttribute("role"), "dialog");
  });
});

describe("isOverlayOpen", () => {
  test("follows a surface, put away or closed", async () => {
    const dock = await mountDock();
    await wait();
    assert.equal(isOverlayOpen(), false);
    await act(async () => {
      void dock.actions.openSurface({
        component: Form,
        resident: { key: "form" },
        title: "Form",
      });
    });
    await wait();
    assert.equal(isOverlayOpen(), true);
    await act(async () => {
      dock.actions.minimizeSurface();
    });
    await wait();
    assert.equal(isOverlayOpen(), false, "a surface put away is not open");
  });
});
