import { type AppRouter, RouterProvider } from "@omerdlw/core/router";
import { createElement as h, type ReactNode } from "react";
import { createRoot as createReactRoot } from "react-dom/client";

export const navigationTestState = {
  pathname: "/",
  routerCalls: [] as unknown[][],
};

const record =
  (method: string) =>
  (...args: unknown[]) => {
    navigationTestState.routerCalls.push([method, ...args]);
  };

const router: AppRouter = Object.freeze({
  back: record("back"),
  prefetch: record("prefetch"),
  push: record("push"),
  replace: record("replace"),
});

export function TestRouter({ children }: { children?: ReactNode }) {
  return h(
    RouterProvider,
    { pathname: navigationTestState.pathname, router },
    children,
  );
}

/** A React root whose tree always sits under the test router. */
export function createRoot(container: Element) {
  const root = createReactRoot(container);
  return {
    render: (node: ReactNode) => root.render(h(TestRouter, null, node)),
    unmount: () => root.unmount(),
  };
}
