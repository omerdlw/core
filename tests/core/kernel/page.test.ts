import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createElement as h } from "react";

import {
  applyRegistryConfig,
  createModuleRegistryDefinitions,
  createRegistryApplyContext,
  createRegistryStore,
  defineModule,
  ModuleHost,
  PageControllerProvider,
  RegistryProvider,
  usePage,
  usePageController,
  useRegistryValue,
} from "../../../src/core/kernel/index.ts";
import { AmbientProvider } from "../../../src/modules/ambient/context.tsx";
import {
  useAmbient,
  useAmbientTheme,
} from "../../../src/modules/ambient/hooks.ts";
import { ambientModule } from "../../../src/modules/ambient/module.tsx";
import { useControlsRegistration } from "../../../src/modules/controls/hooks.ts";
import { controlsModule } from "../../../src/modules/controls/module.tsx";
import { ThemeProvider } from "../../../src/react/theme/index.ts";
import { createRoot } from "../../support/router.ts";
import {
  ambientThemeConfig,
  primitivesThemeConfig,
} from "../../support/themes.ts";

describe("page registration", () => {
  const withTheme = (element) =>
    h(
      ThemeProvider,
      {
        themes: [ambientThemeConfig, primitivesThemeConfig],
      },
      element,
    );

  async function render(element) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(withTheme(element)));
    return {
      rerender: (next) => act(async () => root.render(withTheme(next))),
      unmount: () => act(async () => root.unmount()),
    };
  }

  function createNamedModule(id) {
    return defineModule({
      id,
      page: {
        entries: (slice) =>
          Object.entries(slice).map(([key, value]) => ({ key, value })),
      },
      registry: { keyPolicy: "named", lifecycle: "immediate" },
    });
  }

  describe("page registration", () => {
    test("a page's module entries reach the registry in one batch", () => {
      const modules = [createNamedModule("first"), createNamedModule("second")];
      const store = createRegistryStore(
        [],
        createModuleRegistryDefinitions(modules as any),
      );
      const seenBySubscriber: any[] = [];
      store.subscribe("first", null, () =>
        seenBySubscriber.push(store.getSnapshot("second", "k")),
      );

      const cleanup = applyRegistryConfig(
        { first: { k: { n: 1 } }, second: { k: { n: 2 } } } as any,
        createRegistryApplyContext(store, {
          instanceId: "page",
          modules: modules as any,
          pathname: "/",
        }),
      );
      assert.deepEqual(
        seenBySubscriber,
        [{ n: 2 }],
        "one notification, with the other module's entry already there",
      );

      cleanup();
      assert.deepEqual(seenBySubscriber, [{ n: 2 }, undefined]);
      assert.equal(store.getSnapshot("first", "k"), undefined);
    });

    test("a registration hook registers what the same usePage slice would", async () => {
      const values: Record<string, any> = {};
      const side = {
        content: "Share",
        id: "share",
        order: 0,
        side: "left" as const,
      };
      function ReadControls({ name }) {
        values[name] = useRegistryValue("controls", "/::share");
        return null;
      }
      function ViaPage() {
        usePage({ controls: side });
        return null;
      }
      function ViaHook() {
        useControlsRegistration(side);
        return null;
      }

      const page = await render(
        h(
          ModuleHost,
          { modules: [{ ...controlsModule, Overlay: undefined }] },
          h(ViaPage),
          h(ReadControls, { name: "page" }),
        ),
      );
      const hook = await render(
        h(
          ModuleHost,
          { modules: [{ ...controlsModule, Overlay: undefined }] },
          h(ViaHook),
          h(ReadControls, { name: "hook" }),
        ),
      );
      assert.equal(values.page?.content, "Share");
      assert.deepEqual(values.hook, values.page);
      await page.unmount();
      await hook.unmount();
    });

    test("usePageController reads the active page without registering anything", async () => {
      const seen: Record<string, any> = {};
      function Consumer() {
        seen.consumer = usePageController();
        seen.registered = useRegistryValue("controls", "/::share");
        return null;
      }
      function Page() {
        seen.page = usePage({
          controls: { content: "Share", id: "share", order: 0, side: "left" },
        });
        return null;
      }

      const view = await render(
        h(
          ModuleHost,
          { modules: [{ ...controlsModule, Overlay: undefined }] },
          h(PageControllerProvider, null, h(Consumer)),
        ),
      );
      assert.equal(seen.registered, undefined, "a consumer registers nothing");
      assert.deepEqual(
        seen.consumer.config,
        {},
        "no page: the inert controller",
      );

      await view.rerender(
        h(
          ModuleHost,
          { modules: [{ ...controlsModule, Overlay: undefined }] },
          h(PageControllerProvider, null, h(Page), h(Consumer)),
        ),
      );
      assert.equal(
        seen.consumer,
        seen.page,
        "the consumer gets the page's controller",
      );
      assert.equal(seen.registered?.content, "Share");
      await view.unmount();
    });
  });
});

describe("page runtime", () => {
  const withTheme = (element) =>
    h(
      ThemeProvider,
      {
        themes: [ambientThemeConfig, primitivesThemeConfig],
      },
      element,
    );

  async function render(element) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(withTheme(element)));
    return { unmount: () => act(async () => root.unmount()) };
  }

  function createProbe(useHook) {
    const probe: { identities: Set<unknown>; latest: any; renders: number } = {
      identities: new Set(),
      latest: undefined,
      renders: 0,
    };
    (probe as any).Component = function Probe() {
      probe.latest = useHook();
      probe.renders += 1;
      probe.identities.add(probe.latest);
      return null;
    };
    return probe;
  }

  const withoutViews = ({ Backdrop, Overlay, ...rest }) => rest;

  function renderPage({
    bridge,
    modules,
    wrap = (children) => children,
    probes = [] as any[],
  }: any) {
    const page = createProbe(() => usePage({ title: "Probe" }));
    const tree = wrap(
      (h as any)(
        PageControllerProvider,
        { runtimeBridge: bridge },
        h((page as any).Component),
        ...probes.map((p) => h(p.Component)),
      ),
    );
    const root = modules
      ? h(ModuleHost, { modules: modules.map(withoutViews) }, tree)
      : h(RegistryProvider, null, tree);
    return { page, rendered: render(root) };
  }

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  describe("ambient: theme users are isolated from the shared palette", () => {
    const PAGE_PALETTE = {
      ground: "dark",
      page: "#000000",
      source: "/page.jpg",
    };

    test("usePage does not re-render when the shared palette changes", async () => {
      const ambient = createProbe(() => useAmbient());
      const { page, rendered } = renderPage({
        modules: [ambientModule],
        probes: [ambient as any],
      });
      const view = await rendered;

      await act(async () =>
        ambient.latest!.setPalette({
          ground: "dark",
          page: "#010101",
          source: "/abcdef.jpg",
        }),
      );
      await act(async () => ambient.latest!.setIsExtracting(true));
      assert.equal(ambient.latest!.palette.source, "/abcdef.jpg");
      assert.equal(ambient.latest!.isExtracting, true);

      assert.equal(page.renders, 1, "the page does not re-render");
      assert.equal(page.identities.size, 1, "the page controller is stable");
      await view.unmount();
    });

    test("a page's theme reaches the provider without re-rendering the page", async () => {
      const ambient = createProbe(() => useAmbient());
      const themed = createProbe(() =>
        useAmbientTheme({
          colors: { "--ambient-shadow": PAGE_PALETTE.shadow },
          initialPalette: PAGE_PALETTE,
          transition: false,
        }),
      );
      const view = await render(
        h(
          AmbientProvider,
          null,
          h((themed as any).Component),
          h((ambient as any).Component),
        ),
      );
      assert.deepEqual(
        [ambient.latest!.palette.source, ambient.latest!.palette.shadow],
        [PAGE_PALETTE.source, PAGE_PALETTE.shadow],
      );
      assert.equal(themed.renders, 1, "the theme user renders once");
      await view.unmount();
    });

    test("setPalette accepts an updater; returning the same palette is a no-op", async () => {
      const ambient = createProbe(() => useAmbient());
      const view = await render(
        h(AmbientProvider, null, h((ambient as any).Component)),
      );
      await act(async () =>
        ambient.latest!.setPalette((prev) => ({
          ...prev,
          source: "/fedcba.jpg",
        })),
      );
      assert.equal(ambient.latest!.palette.source, "/fedcba.jpg");

      const renders = ambient.renders;
      await act(async () => ambient.latest!.setPalette((prev) => prev));
      assert.equal(ambient.renders, renders);
      await view.unmount();
    });
  });
});
