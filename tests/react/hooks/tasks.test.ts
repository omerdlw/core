import "../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { act } from "react";

import { setReportSink } from "../../../src/foundation/utils/index.ts";
import { usePages } from "../../../src/react/hooks/use-pages.ts";
import { useTask } from "../../../src/react/hooks/use-task.ts";
import { renderHook } from "../../support/render.ts";

describe("tasks", () => {
  describe("useTask", () => {
    async function setup(options = { fallback: "Couldn't save" }) {
      const told: string[][] = [];
      const hook = await renderHook(() =>
        useTask({
          name: "Save",
          notify: (message, outcome) => told.push([outcome, message]),
          ...options,
        }),
      );
      return { hook, told };
    }

    test("returns the answer and toasts the success message", async () => {
      const { hook, told } = await setup();
      let answer: unknown;
      await act(async () => {
        answer = await hook.result.current.run(
          () => Promise.resolve({ success: true, id: 1 }),
          { success: "Saved" },
        );
      });
      assert.deepEqual(answer, { success: true, id: 1 });
      assert.deepEqual(told, [["success", "Saved"]]);
    });

    test("a failed answer toasts its error and returns null", async () => {
      const { hook, told } = await setup();
      let answer: unknown = "unset";
      await act(async () => {
        answer = await hook.result.current.run(() =>
          Promise.resolve({ error: "Name taken", success: false }),
        );
      });
      assert.equal(answer, null);
      assert.deepEqual(told, [["failure", "Name taken"]]);
    });

    test("a thrown error is reported and toasts the fallback", async () => {
      const seen: unknown[] = [];
      const release = setReportSink((scope) => seen.push(scope));
      try {
        const { hook, told } = await setup();
        await act(async () => {
          await hook.result.current.run(() =>
            Promise.reject(new Error("boom")),
          );
        });
        assert.deepEqual(seen, ["Save"]);
        assert.deepEqual(told, [["failure", "Couldn't save"]]);
      } finally {
        release();
      }
    });

    test("runs one job per key at a time", async () => {
      const { hook } = await setup();
      let finish: (value: unknown) => void = () => {};
      let first: Promise<unknown> = Promise.resolve();
      await act(async () => {
        first = hook.result.current.run(
          () => new Promise((resolve) => (finish = resolve)),
          { key: "row" },
        );
      });
      assert.equal(hook.result.current.busy("row"), true);
      assert.equal(hook.result.current.pending, true);
      let second: unknown = "unset";
      await act(async () => {
        second = await hook.result.current.run(() => Promise.resolve(2), {
          key: "row",
        });
      });
      assert.equal(second, null);
      await act(async () => {
        finish(1);
        await first;
      });
      assert.equal(hook.result.current.busy("row"), false);
    });
  });

  describe("usePages", () => {
    const load = (cursor: number | null) =>
      Promise.resolve({
        items: cursor === null ? [1, 2] : [2, 3],
        next: cursor === null ? 2 : null,
        total: 3,
      });

    test("loads the first page, then appends the next without repeats", async () => {
      const hook = await renderHook(() =>
        usePages({ id: (item: number) => item, load, name: "List" }),
      );
      await act(async () => {});
      assert.deepEqual(hook.result.current.items, [1, 2]);
      assert.equal(hook.result.current.hasMore, true);

      await act(async () => hook.result.current.more());
      await act(async () => {});
      assert.deepEqual(hook.result.current.items, [1, 2, 3]);
      assert.equal(hook.result.current.hasMore, false);
    });

    test("with an initial page it waits for reload", async () => {
      let calls = 0;
      const initial = { items: [9], next: null };
      const hook = await renderHook(() =>
        usePages({
          initial,
          load: (cursor: number | null) => {
            calls += 1;
            return load(cursor);
          },
          name: "List",
        }),
      );
      await act(async () => {});
      assert.equal(calls, 0);
      assert.deepEqual(hook.result.current.items, [9]);

      await act(async () => hook.result.current.reload());
      await act(async () => {});
      assert.equal(calls, 1);
      assert.deepEqual(hook.result.current.items, [1, 2]);
    });

    test("drop removes items and returns an undo", async () => {
      const initial = { items: [1, 2, 3], next: null, total: 3 };
      const hook = await renderHook(() =>
        usePages({
          initial,
          load,
          name: "List",
        }),
      );
      let undo: () => void = () => {};
      await act(async () => {
        undo = hook.result.current.drop((item) => item === 2);
      });
      assert.deepEqual(hook.result.current.items, [1, 3]);
      assert.equal(hook.result.current.total, 2);
      await act(async () => undo());
      assert.deepEqual(hook.result.current.items, [1, 2, 3]);
    });

    test("a later page that fails says the fallback", async () => {
      const told: string[][] = [];
      const release = setReportSink(() => {});
      try {
        const initial = { items: [1], next: 1 };
        const hook = await renderHook(() =>
          usePages({
            fallback: "Couldn't load more",
            initial,
            load: () => Promise.reject(new Error("boom")),
            name: "List",
            notify: (message, outcome) => told.push([outcome, message]),
          }),
        );
        await act(async () => hook.result.current.more());
        await act(async () => {});
        assert.deepEqual(told, [["failure", "Couldn't load more"]]);
      } finally {
        release();
      }
    });
  });
});
