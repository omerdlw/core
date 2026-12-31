import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement as hh } from "react";

import { isSafeInternalHref } from "../../../src/core/navigator/utils.ts";
import {
  getDockLocationKey,
  getDockRoutePathname,
  isPathPrefix,
  isSamePath,
} from "../../../src/modules/dock/routing/paths.ts";
import {
  getContainerHeight,
  getDockCardWidth,
} from "../../../src/modules/dock/stack/layout.ts";
import {
  getImageIconStyle,
  getLineClampStyle,
  isValidBannerUrl,
  splitStyle,
} from "../../../src/modules/dock/theme.ts";
import {
  formatMediaTime,
  isValidComponentType,
  normalizeUpper,
  resolveComponentType,
  resolveRenderableContent,
  toObject,
  toSearchableText,
} from "../../../src/modules/dock/utils.ts";

describe("dock utils", () => {
  describe("dock card height", () => {
    test("is the content plus 10 px padding on both sides by default", () => {
      assert.equal(getContainerHeight({ cardContentHeight: 98 }), 118);
      assert.equal(getContainerHeight({ cardContentHeight: 0 }), 68);
      assert.equal(
        getContainerHeight({ cardContentHeight: 0, isHud: true }),
        52,
      );
    });

    test("follows the theme's card padding", () => {
      assert.equal(
        getContainerHeight({ cardContentHeight: 98, padding: 12 }),
        122,
      );
      assert.equal(
        getContainerHeight({ cardContentHeight: 0, padding: 12 }),
        72,
      );
      assert.equal(
        getContainerHeight({ cardContentHeight: 0, isHud: true, padding: 12 }),
        56,
      );
      assert.equal(
        getContainerHeight({ cardContentHeight: 98, padding: Number.NaN }),
        118,
      );
    });
  });

  describe("dock card width", () => {
    const withViewport = (width: number, run: () => void) => {
      const previous = Object.getOwnPropertyDescriptor(window, "innerWidth");
      Object.defineProperty(window, "innerWidth", {
        configurable: true,
        value: width,
      });
      try {
        run();
      } finally {
        if (previous) Object.defineProperty(window, "innerWidth", previous);
        else delete (window as { innerWidth?: number }).innerWidth;
      }
    };

    test("defaults to 460 and takes the theme's width when given", () => {
      withViewport(1440, () => {
        assert.equal(getDockCardWidth(), 460);
        assert.equal(getDockCardWidth({ fallback: 520 }), 520);
        assert.equal(getDockCardWidth({ fallback: 0 }), 460);
        assert.equal(getDockCardWidth({ fallback: Number.NaN }), 460);
      });
    });

    test("a card's own width beats the theme's", () => {
      withViewport(1440, () => {
        assert.equal(getDockCardWidth({ fallback: 520, width: 380 }), 380);
      });
    });

    test("the theme's width is clamped to the viewport", () => {
      withViewport(400, () => {
        assert.equal(getDockCardWidth({ fallback: 520 }), 384);
      });
    });
  });

  describe("dock path helpers", () => {
    test("isSamePath ignores trailing slashes and rejects empties", () => {
      assert.equal(isSamePath("/account/", "/account"), true);
      assert.equal(isSamePath("/a", "/b"), false);
      assert.equal(isSamePath("", ""), false);
      assert.equal(isSamePath(null, "/a"), false);
    });

    test("getDockRoutePathname resolves an in-flight href by its pathname", () => {
      assert.equal(
        getDockRoutePathname(
          "/account/a/diary",
          "/account/a/diary?month=2026-10",
        ),
        "/account/a/diary",
      );
      assert.equal(getDockRoutePathname("/a", "/b/c/#top"), "/b/c");
      assert.equal(getDockRoutePathname("/a", null), "/a");
      assert.equal(getDockRoutePathname("/a", ""), "/a");
    });

    test("isPathPrefix matches on segment boundaries only", () => {
      assert.equal(isPathPrefix("/account", "/account/settings"), true);
      assert.equal(isPathPrefix("/account", "/account"), true);
      assert.equal(isPathPrefix("/account", "/accounting"), false);
      assert.equal(isPathPrefix("/", "/anything"), true);
      assert.equal(isPathPrefix("", "/a"), false);
    });

    test("getDockLocationKey assembles path, query and hash", () => {
      assert.equal(getDockLocationKey(), "/");
      assert.equal(
        getDockLocationKey({ hash: "top", pathname: "/a", search: "x=1" }),
        "/a?x=1#top",
      );
      assert.equal(
        getDockLocationKey({ hash: "#top", pathname: "/a", search: "?x=1" }),
        "/a?x=1#top",
      );
    });
  });

  describe("isSafeInternalHref", () => {
    test("allows in-app paths only, so dock links can't open redirect", () => {
      assert.equal(isSafeInternalHref("/account"), true);
      assert.equal(isSafeInternalHref("  /account?x=1 "), true);
      for (const bad of [
        "//evil.com",
        "https://evil.com",
        "javascript:alert(1)",
        "account",
        "",
        null,
      ]) {
        assert.equal(isSafeInternalHref(bad), false, String(bad));
      }
    });
  });

  describe("dock formatting", () => {
    test("formatMediaTime renders m:ss", () => {
      assert.equal(formatMediaTime(0), "0:00");
      assert.equal(formatMediaTime(65), "1:05");
      assert.equal(formatMediaTime("125.9"), "2:05");
      assert.equal(formatMediaTime(-4), "0:00");
      assert.equal(formatMediaTime("nope"), "0:00");
    });

    test("isValidBannerUrl accepts remote, root-relative and data images", () => {
      for (const ok of [
        "https://x/a.png",
        "/img/a.png",
        "data:image/png;base64,AA",
      ]) {
        assert.equal(isValidBannerUrl(ok), true, ok);
      }
      for (const no of ["ftp://x", "a.png", "", null]) {
        assert.equal(isValidBannerUrl(no), false, String(no));
      }
    });

    test("normalizeUpper upper-cases trimmed text", () => {
      assert.equal(normalizeUpper(" api_error "), "API_ERROR");
      assert.equal(normalizeUpper(null), "");
    });
  });
});

describe("dock utils: values and styling", () => {
  test("toObject guards against non-objects", () => {
    assert.deepEqual(toObject({ a: 1 }), { a: 1 });
    assert.deepEqual(toObject(null), {});
    assert.deepEqual(toObject("x"), {});
  });

  test("isValidComponentType accepts functions and exotic components, not elements", () => {
    assert.equal(
      isValidComponentType(() => null),
      true,
    );
    assert.equal(
      isValidComponentType({ $$typeof: Symbol.for("react.memo") }),
      true,
    );
    assert.equal(isValidComponentType(hh("div")), false);
    assert.equal(isValidComponentType(null), false);
    assert.equal(isValidComponentType("div"), false);
  });

  test("resolveComponentType and resolveRenderableContent pick the first usable candidate", () => {
    const Component = () => null;

    assert.equal(resolveComponentType(null, "x", Component), Component);
    assert.equal(resolveComponentType(null), null);
    assert.equal(resolveRenderableContent(null, undefined, 0, "later"), 0);
    assert.equal(resolveRenderableContent(null, undefined), null);
  });

  test("toSearchableText flattens strings, numbers, elements and nested objects", () => {
    const circular: any = { label: "loop" };
    circular.self = circular;

    assert.equal(toSearchableText("a"), "a");
    assert.equal(toSearchableText(["a", 1, true]), "a 1 true");
    assert.equal(
      toSearchableText(hh("b", null, "bold ", hh("i", null, "it"))),
      "bold  it",
    );
    assert.equal(toSearchableText({ a: "x", b: { c: "y" } }), "x y");
    assert.equal(toSearchableText(circular).trim(), "loop");
    assert.equal(toSearchableText(null), "");
  });

  test("splitStyle separates the class name from inline style", () => {
    assert.deepEqual(splitStyle({ className: "a", color: "red" } as any), {
      className: "a",
      inlineStyle: { color: "red" },
    });
    assert.deepEqual(splitStyle(), { className: undefined, inlineStyle: {} });
  });

  test("line clamping only applies beyond one line", () => {
    assert.deepEqual(getLineClampStyle(1, { color: "red" }), { color: "red" });
    const clamped = getLineClampStyle(3, { color: "red" });
    assert.equal(clamped.WebkitLineClamp, 3);
    assert.equal(clamped.display, "-webkit-box");
    assert.equal(clamped.color, "red");
  });

  test("image icons replace any background styling", () => {
    const style = getImageIconStyle(
      { background: "red", backgroundImage: "none", color: "blue" },
      "/i.png",
    );

    assert.equal(style.backgroundImage, "url(/i.png)");
    assert.equal(style.background, undefined);
    assert.equal(style.color, "blue");
  });
});
