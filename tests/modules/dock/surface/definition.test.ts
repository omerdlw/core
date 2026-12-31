import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement as hh } from "react";

import {
  createInlineSurfaceEntry,
  createSurfaceBuilder,
  createSurfaceEntryDefinition,
} from "../../../../src/modules/dock/surface/definition.ts";
import {
  lazySurface,
  preloadOnIntent,
} from "../../../../src/modules/dock/surface/lazy.ts";
import { normalizeExtensions } from "../../../../src/modules/dock/surface/normalize.ts";

describe("surface definitions", () => {
  const Panel = () => null;

  test("a component becomes a component-mode surface with the config as its props", () => {
    const definition = createSurfaceEntryDefinition(Panel, {
      title: "Panel",
    })!;

    assert.equal(definition.renderMode, "component");
    assert.equal(definition.component, Panel);
    assert.equal(definition.title, "Panel");
    assert.deepEqual(definition.props, { title: "Panel" });
  });

  test("a descriptor supplies its own props, header and defaults", () => {
    const definition = createSurfaceEntryDefinition({
      component: Panel,
      header: { description: "Sub", icon: "i", title: "T" },
      props: { a: 1 },
    })!;

    assert.deepEqual(definition.props, { a: 1 });
    assert.equal(definition.title, "T");
    assert.equal(definition.description, "Sub");
    assert.equal(definition.icon, "i");
    assert.equal(definition.dismissible, true);
    assert.equal(definition.allowSwipeDismiss, true);
    assert.equal(definition.skipActionDismiss, true);
    assert.equal(definition.descriptionMaxLines, 2);
    assert.equal(definition.showAction, false);
  });

  test("direct fields beat header fields, and explicit false is kept", () => {
    const definition = createSurfaceEntryDefinition({
      component: Panel,
      dismissible: false,
      header: { title: "From header" },
      title: "Direct",
    })!;

    assert.equal(definition.title, "Direct");
    assert.equal(definition.dismissible, false);
  });

  test("an element or content descriptor renders as a node", () => {
    const fromElement = createSurfaceEntryDefinition(hh("b", null, "x"))!;
    const fromContent = createSurfaceEntryDefinition({ content: "text" })!;

    assert.equal(fromElement.renderMode, "node");
    assert.equal(fromContent.renderMode, "node");
    assert.equal(fromContent.content, "text");
  });

  test("input that cannot be rendered yields no definition", () => {
    for (const input of [null, undefined, {}, "string", 42]) {
      // eslint-disable-next-line @typescript-eslint/no-base-to-string -- input is a primitive fixture used only as the failure message
      assert.equal(createSurfaceEntryDefinition(input), null, String(input));
    }
  });

  test("inline entries additionally accept primitive content and default showAction to null", () => {
    const inline = createInlineSurfaceEntry("hello")!;

    assert.equal(inline.content, "hello");
    assert.equal(inline.showAction, null);
    assert.equal(createInlineSurfaceEntry(null), null);
  });

  test("url sync and extensions are carried through", () => {
    const definition = createSurfaceEntryDefinition({
      component: Panel,
      extensions: [hh("i"), { content: "x", id: "e1" }, null],
      syncWithUrl: true,
      urlKey: "settings",
    })!;

    assert.equal(definition.syncWithUrl, true);
    assert.equal(definition.urlKey, "settings");
    assert.equal(definition.extensions.length, 2);
  });

  test("normalizeExtensions accepts one, many or nothing", () => {
    assert.deepEqual(normalizeExtensions(undefined), []);
    assert.equal(normalizeExtensions(hh("i") as any).length, 1);
    assert.equal(normalizeExtensions([hh("i"), hh("b")] as any).length, 2);
  });
});

describe("surface builders", () => {
  const Panel = () => null;

  test("a builder creates descriptors, merging default props with call props", () => {
    const build = createSurfaceBuilder({
      component: Panel,
      defaultProps: { a: 1, b: 1 },
      id: "profile",
      title: (props: any) => `Hello ${props.name}`,
    });

    const entry: any = build({ b: 2, name: "Ada" });

    assert.equal(entry.id, "profile");
    assert.equal(entry.component, Panel);
    assert.deepEqual(entry.props, { a: 1, b: 2, name: "Ada" });
    assert.equal(entry.title, "Hello Ada");
    assert.equal((build as any).isSurfaceFactory, true);
  });

  test("overrides win over the builder's configuration", () => {
    const build = createSurfaceBuilder({
      component: Panel,
      id: "a",
      title: "T",
    });

    const entry: any = build({}, { id: "b", title: "Override" });

    assert.equal(entry.id, "b");
    assert.equal(entry.title, "Override");
  });

  test("open() hands the built entry to the opener", () => {
    const build: any = createSurfaceBuilder({ component: Panel, id: "a" });
    const opened: any[] = [];

    build.open((entry: any) => opened.push(entry), { x: 1 });

    assert.equal(opened[0].id, "a");
    assert.deepEqual(opened[0].props, { x: 1 });
    assert.equal(build.open(null), undefined);
  });
});

describe("lazySurface", () => {
  const Body = () => null;
  const fakeSurface = () => ({
    component: Body,
    open: (openSurface: any, props?: object) => openSurface({ props }),
  });

  test("loads once, opens with the given props and knows its component", async () => {
    let loads = 0;
    const opened: unknown[] = [];
    const surface = lazySurface(async () => {
      loads += 1;
      return fakeSurface();
    });
    assert.equal(surface.shows(Body), false);
    const openSurface = async (entry: unknown) => {
      opened.push(entry);
      return { closed: true } as any;
    };
    await surface.open(openSurface as any, { id: 1 });
    await surface.open(openSurface as any, { id: 2 });
    assert.equal(loads, 1);
    assert.deepEqual(opened, [{ props: { id: 1 } }, { props: { id: 2 } }]);
    assert.equal(surface.shows(Body), true);
  });

  test("a failed load is tried again", async () => {
    let loads = 0;
    const surface = lazySurface(async () => {
      loads += 1;
      if (loads === 1) throw new Error("offline");
      return fakeSurface();
    });
    await assert.rejects(surface.preload());
    await surface.preload();
    assert.equal(loads, 2);
  });

  test("preloadOnIntent preloads on the first intent and stops listening", async () => {
    const target = new EventTarget();
    let preloads = 0;
    const stop = preloadOnIntent(
      [{ preload: async () => void (preloads += 1) }],
      target,
    );
    target.dispatchEvent(new Event("pointermove"));
    target.dispatchEvent(new Event("keydown"));
    assert.equal(preloads, 1);
    stop();
  });
});
