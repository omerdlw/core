import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { act, createElement as h, useState } from "react";

import {
  BreadcrumbProvider,
  useRegisterBreadcrumbOverride,
} from "@/modules/dock/routing/breadcrumbs";

import { RegistryProvider } from "../../../src/core/kernel/index.ts";
import { dockTheme } from "../../../src/modules/dock/constants.ts";
import { DockProvider } from "../../../src/modules/dock/provider.tsx";
import { useHeaderAction } from "../../../src/modules/dock/stack/header.tsx";
import { SurfaceExtensionsContext } from "../../../src/modules/dock/surface/context.tsx";
import { useDock } from "../../../src/modules/dock/use-dock.ts";
import { defineTheme, ThemeProvider } from "../../../src/react/theme/index.ts";
import { dockMotion } from "../../support/motion/dock.ts";
import { registryDefinitions } from "../../support/registry.ts";
import { render } from "../../support/render.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../support/themes.ts";

const slots = new Proxy({}, { get: () => "" });
const themes = [
  defineTheme(dockTheme, { slots, motion: dockMotion } as never),
  primitivesThemeConfig,
  ambientThemeConfig,
];

const dockEntries = [
  {
    type: "dock",
    items: {
      "/": { path: "/", title: "Home" },
      "/about": { path: "/about", title: "About" },
    },
  },
];

describe("dock identities hold without the compiler", () => {
  test("useDock with two or more registered items settles without a render loop", async () => {
    let renders = 0;
    let navigateIdentities = new Set<unknown>();
    let bump: () => void = () => {};
    function Probe() {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      const dock = useDock();
      renders += 1;
      navigateIdentities.add(dock.navigate);
      return null;
    }

    await render(
      h(
        RegistryProvider,
        { definitions: registryDefinitions, initialEntries: dockEntries },
        h(ThemeProvider, { themes }, h(DockProvider, null, h(Probe))),
      ),
    );
    const settled = renders;
    assert.ok(settled < 10, `settled after ${settled} renders`);

    navigateIdentities = new Set();
    await act(async () => bump());
    await act(async () => bump());
    assert.ok(renders - settled <= 4, "an own re-render does not cascade");
    assert.equal(
      navigateIdentities.size,
      1,
      "navigate keeps its identity across unrelated re-renders",
    );
  });

  test("a breadcrumb override registers once and the provider does not loop", async () => {
    let consumerRenders = 0;
    function Override() {
      const path = consumerRenders > 20 ? undefined : "/about";
      useRegisterBreadcrumbOverride({ path, title: "About us" });
      consumerRenders += 1;
      return null;
    }

    await render(h(BreadcrumbProvider, null, h(Override)));
    assert.ok(
      consumerRenders <= 3,
      `consumer rendered ${consumerRenders} times`,
    );
  });

  test("the breadcrumb context value keeps its identity while config and overrides are unchanged", async () => {
    let renders = 0;
    let bump: () => void = () => {};
    function Override() {
      const path = renders > 20 ? undefined : "/about";
      useRegisterBreadcrumbOverride({ path, title: "About us" });
      renders += 1;
      return null;
    }
    const child = h(Override);
    function Parent() {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      return h(BreadcrumbProvider, null, child);
    }

    await render(h(Parent));
    const settled = renders;
    await act(async () => bump());
    await act(async () => bump());
    assert.equal(
      renders,
      settled,
      "context consumers do not re-render when the provider's parent does",
    );
  });

  test("surface hooks keep useSyncExternalStore's subscribe stable", async () => {
    let subscriptions = 0;
    const headerActions = {
      subscribe: () => {
        subscriptions += 1;
        return () => {};
      },
      getAction: () => null,
    };
    const extensions = { value: { extensions: null, headerActions } };
    let bump: () => void = () => {};
    function Probe() {
      const [, setTick] = useState(0);
      bump = () => setTick((tick) => tick + 1);
      void useHeaderAction(null);
      return null;
    }
    await render(
      h(SurfaceExtensionsContext.Provider, extensions as never, h(Probe)),
    );
    await act(async () => bump());
    await act(async () => bump());
    assert.equal(subscriptions, 1, "subscribed once across re-renders");
  });
});
