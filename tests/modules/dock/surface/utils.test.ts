import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement as hh } from "react";

import {
  isSurfaceDescriptor,
  normalizeSurfaceExtension,
} from "../../../../src/modules/dock/surface/utils.ts";
import { isHudDescriptor } from "../../../../src/modules/dock/utils.ts";

describe("dock utils: descriptors and surface extensions", () => {
  test("HUD and surface descriptors are plain objects, never elements", () => {
    assert.equal(isHudDescriptor({ id: "x" }), true);
    assert.equal(isHudDescriptor({ other: 1 }), false);
    assert.equal(isHudDescriptor(hh("div")), false);
    assert.equal(isSurfaceDescriptor({}), true);
    assert.equal(isSurfaceDescriptor([]), false);
    assert.equal(isSurfaceDescriptor(hh("div")), false);
  });

  test("an element becomes a left-aligned extension with a generated id", () => {
    const extension = normalizeSurfaceExtension(hh("b", null, "x"))!;

    assert.equal(extension.align, "left");
    assert.match(extension.id, /^ext-\d+$/);
    assert.equal(extension.order, 0);
  });

  test("object extensions are normalised field by field", () => {
    const Component = () => null;
    const extension = normalizeSurfaceExtension({
      align: "end",
      className: "c",
      component: Component,
      id: "mine",
      order: "3",
      props: { a: 1 },
      unstyled: 1,
    })!;

    assert.deepEqual(
      {
        align: extension.align,
        id: extension.id,
        order: extension.order,
        props: extension.props,
        unstyled: extension.unstyled,
      },
      { align: "right", id: "mine", order: 3, props: { a: 1 }, unstyled: true },
    );
    assert.equal(
      normalizeSurfaceExtension({ align: "center", content: "x" })!.align,
      "center",
    );
  });

  test("extensions without a component or content are rejected", () => {
    for (const input of [
      null,
      undefined,
      "text",
      {},
      { component: "nope" },
      { content: {} },
    ]) {
      assert.equal(
        normalizeSurfaceExtension(input),
        null,
        JSON.stringify(input),
      );
    }
  });
});
