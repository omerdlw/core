import "../support/dom.ts";

import { configure } from "@omerdlw/motion";
import assert from "node:assert/strict";
import { after, before, describe, test } from "node:test";
import { act, createElement as h, type ReactNode, useState } from "react";

import { defineAction } from "@/modules/action/hooks";

import { ModuleHost } from "../../src/core/kernel/index.ts";
import { setReportSink } from "../../src/foundation/utils/index.ts";
import { createActionRuntime } from "../../src/modules/action/context.tsx";
import {
  useActionEntries,
  useActions,
} from "../../src/modules/action/hooks.ts";
import { actionModule } from "../../src/modules/action/module.tsx";
import { handleActionKey } from "../../src/modules/action/shortcuts.ts";
import { formatShortcut, toEntry } from "../../src/modules/action/state.ts";
import type {
  ActionConfig,
  ActionRunContext,
} from "../../src/modules/action/types.ts";
import { useActionCommands } from "../../src/modules/dock/commands/use-actions.ts";
import { render } from "../support/render.ts";

const flush = () => act(async () => {});

function entry(config: Partial<ActionConfig> & { id: string }) {
  const full: ActionConfig = { label: config.id, run: () => {}, ...config };
  return toEntry(() => full);
}

function probe<T>(
  useValue: () => T,
  seen: Record<string, unknown>,
  name: string,
) {
  return function Probe() {
    seen[name] = useValue();
    return null;
  };
}

function counterPage(runs: number[], seen: Record<string, unknown>) {
  return function CounterPage() {
    const [count, setCount] = useState(0);
    seen.bump = () => setCount((value) => value + 1);
    useActions([
      { id: "count", label: "Count", run: () => void runs.push(count) },
      false,
    ]);
    return null;
  };
}

function Host({
  children,
  modules = [actionModule],
}: {
  children?: ReactNode;
  modules?: Parameters<typeof ModuleHost>[0]["modules"];
}) {
  return h(ModuleHost, { modules }, children);
}

describe("defineAction", () => {
  test("shows in Spotlight by default and derives variants", () => {
    const add = defineAction({ id: "list.add", label: "Add", run: () => {} });
    assert.deepEqual(add.in, ["spotlight"]);
    assert.ok(Object.isFrozen(add));
    const docked = add.with({ in: ["dock"], label: "Add to list" });
    assert.deepEqual(docked.in, ["dock"]);
    assert.equal(docked.label, "Add to list");
    assert.equal(add.label, "Add");
  });
});

describe("action runtime", () => {
  test("the latest registration of an id wins until it is removed", () => {
    const runtime = createActionRuntime();
    const first = entry({ id: "a", label: "First" });
    const second = entry({ id: "a", label: "Second" });
    const late = entry({ id: "b", order: -1 });
    const stopFirst = runtime.actions.register([first]);
    const stopSecond = runtime.actions.register([second, late]);
    assert.deepEqual(
      runtime.store.getSnapshot().entries.map((item) => item.label),
      ["b", "Second"],
    );
    stopSecond();
    assert.deepEqual(
      runtime.store.getSnapshot().entries.map((item) => item.label),
      ["First"],
    );
    stopFirst();
    assert.equal(runtime.store.getSnapshot().entries.length, 0);
  });

  test("run passes the source and skips hidden or disabled actions", async () => {
    const runtime = createActionRuntime();
    const seen: ActionRunContext[] = [];
    runtime.actions.register([
      entry({ id: "go", run: (context) => void seen.push(context) }),
      entry({ enabled: false, id: "off", run: () => seen.push({} as never) }),
      entry({
        id: "hidden",
        run: () => seen.push({} as never),
        when: () => false,
      }),
    ]);
    assert.equal(
      await runtime.actions.run("go", { source: "spotlight" }),
      true,
    );
    assert.equal(await runtime.actions.run("off"), false);
    assert.equal(await runtime.actions.run("hidden"), false);
    assert.equal(await runtime.actions.run("missing"), false);
    assert.deepEqual(seen, [{ event: null, source: "spotlight" }]);
  });

  test("a failing action is reported and resolves false", async () => {
    const reports: unknown[] = [];
    const restore = setReportSink((...args: unknown[]) => reports.push(args));
    try {
      const runtime = createActionRuntime();
      runtime.actions.register([
        entry({
          id: "boom",
          run: () => Promise.reject(new Error("nope")),
        }),
      ]);
      assert.equal(await runtime.actions.run("boom"), false);
      assert.equal(reports.length, 1);
    } finally {
      restore();
    }
  });
});

describe("action shortcuts", () => {
  test("shortcuts are shown for the platform", () => {
    assert.equal(formatShortcut("mod+shift+k", true), "⌘⇧K");
    assert.equal(formatShortcut("mod+shift+k", false), "Ctrl+Shift+K");
    assert.equal(formatShortcut("l", true), "L");
  });

  test("keys run actions and stay out of text fields", async () => {
    const runtime = createActionRuntime();
    const runs: string[] = [];
    runtime.actions.register([
      entry({ id: "add", run: () => void runs.push("add"), shortcut: "l" }),
      entry({
        id: "save",
        run: () => void runs.push("save"),
        shortcut: "mod+s",
      }),
    ]);
    const input = document.createElement("input");
    document.body.appendChild(input);
    try {
      const press = (
        init: KeyboardEventInit & { key: string },
        target?: Element,
      ) => {
        const event = new window.KeyboardEvent("keydown", {
          cancelable: true,
          ...init,
        });
        Object.defineProperty(event, "target", {
          value: target ?? document.body,
        });
        return handleActionKey(runtime, event);
      };
      assert.equal(press({ key: "l" }), true);
      assert.equal(press({ key: "l" }, input), false);
      assert.equal(press({ ctrlKey: true, key: "s" }, input), true);
      await flush();
      assert.deepEqual(runs, ["add", "save"]);
    } finally {
      input.remove();
    }
  });
});

describe("useActions", () => {
  test("registers while mounted and runs the latest closure", async () => {
    const runs: number[] = [];
    const seen: Record<string, any> = {};
    const Page = counterPage(runs, seen);
    const Reader = probe(useActionEntries, seen, "entries");
    const tree = (show: boolean) =>
      h(Host, null, show ? h(Page) : null, h(Reader));
    const view = await render(tree(true));
    const registered = seen.entries;
    assert.equal(registered.length, 1);
    await act(async () => seen.bump());
    assert.equal(
      seen.entries,
      registered,
      "no re-registration for a new closure",
    );
    await act(async () => {
      await registered[0].run({ source: "call" });
    });
    assert.deepEqual(runs, [1]);
    await view.rerender(tree(false));
    assert.equal(seen.entries.length, 0);
  });
});

describe("action surfaces", () => {
  before(() => {
    configure({ instant: true });
  });
  after(() => {
    configure({ instant: false });
  });

  test("dock actions become dock commands after the page's own", async () => {
    const runs: string[] = [];
    const seen: Record<string, any> = {};
    const own = [{ key: "own", tooltip: "Own" }];
    function Page() {
      useActions([
        {
          icon: "plus",
          id: "add",
          in: ["dock"],
          label: "Add",
          run: (context) => void runs.push(context.source),
          shortcut: "l",
        },
        { id: "spotlight-only", label: "Spotlight", run: () => {} },
      ]);
      return null;
    }
    const useOwnCommands = () => useActionCommands(own);
    const Commands = probe(useOwnCommands, seen, "commands");
    await render(h(Host, null, h(Page), h(Commands)));
    assert.deepEqual(
      seen.commands.map((command: any) => [command.key, command.tooltip]),
      [
        ["own", "Own"],
        ["action:add", "Add (L)"],
      ],
    );
    await act(async () => {
      seen.commands[1].onClick();
    });
    assert.deepEqual(runs, ["dock"]);
  });

  test("without the action module the dock keeps its own commands", async () => {
    const seen: Record<string, any> = {};
    const own = [{ key: "own" }];
    const useOwnCommands = () => useActionCommands(own);
    const Commands = probe(useOwnCommands, seen, "commands");
    await render(h(ModuleHost, { modules: [] }, h(Commands)));
    assert.equal(seen.commands, own);
  });
});
