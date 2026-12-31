import "../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";
import { act, createContext, createElement as h } from "react";

import { Compose } from "../../../src/core/kernel/host/compose.ts";
import {
  createRegistryStore,
  defineModule,
  ModuleHost,
  sortModules,
  useModule,
  useModuleRegistration,
  usePage,
  useRegistryValue,
  useUserConfig,
} from "../../../src/core/kernel/index.ts";
import { createStore } from "../../../src/foundation/utils/store.ts";
import { createRoot } from "../../support/router.ts";

describe("compose", () => {
  function OuterProvider({ children }) {
    return children;
  }

  function MiddleProvider({ children }) {
    return children;
  }

  function InnerProvider({ children }) {
    return children;
  }

  test("Compose flattens providers from outermost to innermost", () => {
    const tree = Compose({
      providers: [
        OuterProvider,
        [MiddleProvider as any, { mode: "strict" }],
        InnerProvider,
      ],
      children: "LeafContent",
    });

    assert.equal(tree.type, OuterProvider);

    const middle = tree.props.children;
    assert.equal(middle.type, MiddleProvider);
    assert.equal(middle.props.mode, "strict");

    const inner = middle.props.children;
    assert.equal(inner.type, InnerProvider);

    const leafFragment = inner.props.children;
    assert.equal(leafFragment.props.children, "LeafContent");
  });

  test("Compose handles empty providers array gracefully", () => {
    const tree = Compose({
      providers: [] as any[],
      children: "DirectChild",
    });

    assert.equal(tree.props.children, "DirectChild");
  });
});

describe("module host", () => {
  async function render(element) {
    const container = document.createElement("div");
    document.body.appendChild(container);
    const root = createRoot(container);
    await act(async () => root.render(element));
    return {
      container,
      rerender: (next) => act(async () => root.render(next)),
      unmount: () => act(async () => root.unmount()),
    };
  }

  function createRuntimeModule(id, extra = {}) {
    const context = createContext(null);
    const runtime = { actions: { id }, store: createStore({ id }) };
    return defineModule({
      id,
      context,
      Provider: ({ children }) =>
        (h as any)(context, { value: runtime }, children),
      ...extra,
    });
  }

  function createEntriesModule(id, registry = {}) {
    return defineModule({
      id,
      page: {
        entries: (slice) =>
          Object.entries(slice).map(([key, value]) => ({ key, value })),
        use: (slice, page) => ({ slice, set: page.set }),
      },
      registry: { keyPolicy: "named", lifecycle: "immediate", ...registry },
    });
  }

  beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
  afterEach(() => mock.timers.reset());

  describe("module kernel: install order", () => {
    test("modules follow the modules they use; otherwise array order", () => {
      const ids = sortModules([
        { id: "dock", uses: ["background", "loading"] },
        { id: "modal" },
        { id: "loading" },
        { id: "background", uses: ["missing"] },
      ]).map((module) => module.id);
      assert.deepEqual(ids, ["background", "loading", "dock", "modal"]);
    });

    test("duplicate ids and dependency cycles are rejected", () => {
      assert.throws(() => sortModules([{ id: "a" }, { id: "a" }]), /twice/);
      assert.throws(
        () =>
          sortModules([
            { id: "a", uses: ["b"] },
            { id: "b", uses: ["a"] },
          ]),
        /cycle: a -> b -> a/,
      );
    });
  });

  describe("module kernel: host and useModule", () => {
    test("useModule returns an installed module's runtime, null otherwise", async () => {
      const seen: Record<string, any> = {};
      function Probe() {
        seen.alpha = useModule("alpha" as any);
        seen.beta = useModule("beta" as any);
        return null;
      }
      const view = await render(
        h(ModuleHost, { modules: [createRuntimeModule("alpha")] }, h(Probe)),
      );
      assert.equal(seen.alpha.actions.id, "alpha");
      assert.equal(seen.beta, null);
      await view.unmount();
    });

    test("useModule works outside a host (null) instead of throwing", async () => {
      let seen;
      function Probe() {
        seen = useModule("alpha" as any);
        return null;
      }
      const view = await render(h(Probe));
      assert.equal(seen, null);
      await view.unmount();
    });

    test("a module's provider sees the modules it uses", async () => {
      let seenFromDock;
      const background = createRuntimeModule("background");
      const dockContext = createContext(null);
      function DockProvider({ children }) {
        seenFromDock = useModule("background");
        return h(dockContext, { value: null }, children);
      }
      const dock = defineModule({
        id: "dock",
        Provider: DockProvider as any,
        uses: ["background"],
      });
      const view = await render(
        (h as any)(ModuleHost, { modules: [dock, background] }),
      );
      assert.equal(seenFromDock.actions.id, "background");
      await view.unmount();
    });

    test("backdrops render before the page and overlays after it, in boundaries", async () => {
      const boundaries: any[] = [];
      function Boundary({ children, name }) {
        boundaries.push(name);
        return children;
      }
      const shell = defineModule({
        id: "shell",
        Backdrop: () => h("i", { id: "backdrop" }),
        Overlay: () => h("i", { id: "overlay" }),
      });
      const view = await render(
        (h as any)(
          ModuleHost,
          { boundary: Boundary, modules: [shell] },
          h("i", { id: "page" }),
        ),
      );
      const order = [...view.container.querySelectorAll("i")].map((n) => n.id);
      assert.deepEqual(order, ["backdrop", "page", "overlay"]);
      assert.deepEqual(boundaries, ["shell", "shell"]);
      await view.unmount();
    });
  });

  describe("module kernel: registry definitions per store", () => {
    test("a store only accepts the registry types it was created with", () => {
      const definitions = new Map([
        ["notes", { keyPolicy: "named", lifecycle: "immediate" }],
      ]);
      const store = createRegistryStore([], definitions as any);
      const accepted = store.register("notes", "a", { text: "x" });
      const rejected = store.register("dock", "/", { title: "x" });
      assert.equal(accepted.status, "active");
      assert.equal(rejected.status, "rejected");
      assert.deepEqual(store.getSnapshot("notes", "a"), { text: "x" });
    });

    test("a definition's merge combines records, lowest priority first", () => {
      const definitions = new Map([
        [
          "tags",
          {
            keyPolicy: "named",
            lifecycle: "immediate",
            merge: (values) => ({ tags: values.flatMap((v) => v.tags) }),
          },
        ],
      ]);
      const store = createRegistryStore([], definitions as any);
      store.register("tags", "k", { tags: ["user"] }, "user");
      store.register("tags", "k", { tags: ["static"] }, "static");
      assert.deepEqual(store.getSnapshot("tags", "k"), {
        tags: ["static", "user"],
      });
    });

    test("singleton and route key policies come from the definition", () => {
      const definitions = new Map([
        [
          "one",
          {
            keyPolicy: "singleton",
            lifecycle: "immediate",
            singletonKey: "only",
          },
        ],
        [
          "routes",
          { keyPolicy: "route", lifecycle: "immediate", reservedKeys: ["*"] },
        ],
      ]);
      const store = createRegistryStore([], definitions as any);
      assert.equal(store.register("one", "only", {}).status, "active");
      assert.equal(store.register("one", "other", {}).status, "rejected");
      assert.equal(store.register("routes", "/a", {}).status, "active");
      assert.equal(store.register("routes", "*", {}).status, "active");
      assert.equal(store.register("routes", "a", {}).status, "rejected");
    });
  });

  describe("module kernel: page slices", () => {
    function renderPageWith(modules, useHook) {
      const probe: Record<string, any> = {};
      function Page() {
        probe.value = useHook();
        return null;
      }
      function Reader() {
        probe.a = useRegistryValue("notes", "a");
        probe.b = useRegistryValue("notes", "b");
        return null;
      }
      return {
        probe,
        view: render(h(ModuleHost, { modules }, h(Page), h(Reader))),
      };
    }

    test("usePage registers a module's entries and exposes its page API", async () => {
      const notes = createEntriesModule("notes");
      const { probe, view } = renderPageWith([notes], () =>
        usePage({ notes: { a: { text: "A" }, b: { text: "B" } } } as any),
      );
      const rendered = await view;
      assert.deepEqual(probe.a, { text: "A" });
      assert.deepEqual(probe.b, { text: "B" });
      assert.deepEqual(probe.value.modules.notes.slice, {
        a: { text: "A" },
        b: { text: "B" },
      });

      await act(async () =>
        probe.value.modules.notes.set({ notes: { a: { text: "A2" } } }),
      );
      assert.deepEqual(probe.a, { text: "A2" });

      await rendered.unmount();
    });

    test("entries are removed on unmount according to the lifecycle", async () => {
      const notes = createEntriesModule("notes", {
        cleanupDelayMs: 100,
        lifecycle: "graceful",
      });
      const store = { value: null };
      function Page() {
        usePage({ notes: { a: { text: "A" } } } as any);
        return null;
      }
      function Reader() {
        store.value = useRegistryValue<any>("notes", "a");
        return null;
      }
      const view = await render(
        (h as any)(ModuleHost, { modules: [notes] }, h(Page), h(Reader)),
      );
      await view.rerender(
        (h as any)(ModuleHost, { modules: [notes] }, h(Reader)),
      );
      assert.deepEqual(store.value, { text: "A" }, "kept during the delay");
      await act(async () => mock.timers.tick(100));
      assert.equal(store.value, undefined);
      await view.unmount();
    });

    test("page-level registry metadata applies to module entries", async () => {
      const notes = createEntriesModule("notes");
      function StaticPage() {
        usePage({
          notes: { a: { text: "high" } },
          registry: { priority: 500 },
        } as any);
        return null;
      }
      function DynamicPage() {
        usePage({ notes: { a: { text: "default" } } } as any);
        return null;
      }
      let value;
      function Reader() {
        value = useRegistryValue("notes", "a");
        return null;
      }
      const view = await render(
        (h as any)(
          ModuleHost,
          { modules: [notes] },
          h(StaticPage),
          h(DynamicPage),
          h(Reader),
        ),
      );
      assert.deepEqual(value, { text: "high" });
      await view.unmount();
    });

    test("a module's select normalizes the slice before entries", async () => {
      const notes = defineModule({
        id: "notes",
        page: {
          select: (config) =>
            typeof config.notes === "string"
              ? { a: { text: config.notes } }
              : config.notes,
          entries: (slice) =>
            Object.entries(slice).map(([key, value]) => ({ key, value })),
        },
        registry: { keyPolicy: "named", lifecycle: "immediate" },
      });
      const { probe, view } = renderPageWith([notes], () =>
        useModuleRegistration("notes" as any, "shorthand"),
      );
      const rendered = await view;
      assert.deepEqual(probe.a, { text: "shorthand" });
      await rendered.unmount();
    });

    test("useUserConfig registers at user priority over the page", async () => {
      const notes = createEntriesModule("notes");
      const { probe, view } = renderPageWith([notes], () => {
        usePage({ notes: { a: { text: "page" }, b: { text: "B" } } } as any);
        useUserConfig({ notes: { a: { text: "user" } } } as any);
      });
      const rendered = await view;
      assert.deepEqual(probe.a, { text: "user" });
      assert.deepEqual(probe.b, { text: "B" });
      await rendered.unmount();
    });

    test("registering for a module that is not installed warns once", async (t) => {
      const warn = t.mock.method(console, "warn", () => {});
      const notes = createEntriesModule("notes");
      const { view } = renderPageWith([notes], () => {
        useModuleRegistration("absent" as any, { a: 1 });
        useModuleRegistration("absent" as any, { a: 2 });
        useModuleRegistration("absent" as any, { a: 3 }, { enabled: false });
        useModuleRegistration("notes" as any, { a: { text: "A" } });
      });
      const rendered = await view;
      assert.equal(warn.mock.callCount(), 1);
      assert.match(
        String(warn.mock.calls[0].arguments[1]),
        /"absent" is not installed/,
      );
      await rendered.unmount();
    });

    test("a module whose entries throw does not block the others", async (t) => {
      t.mock.method(console, "error", () => {});
      const broken = defineModule({
        id: "broken",
        page: {
          entries: () => {
            throw new Error("boom");
          },
        },
        registry: { keyPolicy: "named", lifecycle: "immediate" },
      });
      const notes = createEntriesModule("notes");
      const { probe, view } = renderPageWith([broken, notes], () =>
        usePage({ broken: { x: {} }, notes: { a: { text: "A" } } } as any),
      );
      const rendered = await view;
      assert.deepEqual(probe.a, { text: "A" });
      assert.equal((console.error as any).mock.callCount(), 1);
      await rendered.unmount();
    });

    test("entries failing the definition's validate are skipped with a warning", async (t) => {
      t.mock.method(console, "warn", () => {});
      const notes = createEntriesModule("notes", {
        validate: (value) =>
          typeof value.text === "string"
            ? { issues: [] as any[], valid: true }
            : { issues: ["text must be a string"], valid: false },
      });
      const { probe, view } = renderPageWith([notes], () =>
        usePage({ notes: { a: { text: 1 }, b: { text: "B" } } } as any),
      );
      const rendered = await view;
      assert.equal(probe.a, undefined);
      assert.deepEqual(probe.b, { text: "B" });
      assert.equal((console.warn as any).mock.callCount(), 1);
      await rendered.unmount();
    });
  });
});
