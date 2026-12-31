import "../support/dom.ts";

import {
  type AppRouter,
  Link,
  RouterProvider,
  usePathname,
  useRouter,
} from "@omerdlw/core/router";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement as h } from "react";
import { renderToString } from "react-dom/server";

const router: AppRouter = {
  back: () => {},
  prefetch: () => {},
  push: () => {},
  replace: () => {},
};

function Probe() {
  const same = useRouter() === router;
  return h(Link, { href: "/next", "data-same": String(same) }, usePathname());
}

describe("router adapter", () => {
  test("hands the application's pathname and router to the framework", () => {
    const html = renderToString(
      h(RouterProvider, { pathname: "/here", router }, h(Probe)),
    );
    assert.equal(html, '<a data-same="true" href="/next">/here</a>');
  });

  test("draws links with the application's component", () => {
    const html = renderToString(
      h(
        RouterProvider,
        {
          pathname: "/",
          router,
          link: ({ href, children }) => h("b", { title: href }, children),
        },
        h(Probe),
      ),
    );
    assert.equal(html, '<b title="/next">/</b>');
  });

  test("says what is missing without a provider", () => {
    assert.throws(() => renderToString(h(Probe)), /RouterProvider/);
  });
});
