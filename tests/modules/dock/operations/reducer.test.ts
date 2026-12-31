import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  DOCK_OPERATION_EVENTS,
  DOCK_OPERATION_MAX_ENTRIES,
} from "../../../../src/modules/dock/constants.ts";
import {
  createDockOperation,
  createDockOperationState,
  dockOperationReducer,
  resolveActiveDockOperation,
} from "../../../../src/modules/dock/operations/operations.ts";

describe("dock reducers", () => {
  describe("dock operation factory", () => {
    test("normalizes input and rejects a missing id", () => {
      assert.equal(createDockOperation({ id: "" }), null);
      assert.equal(createDockOperation({ id: {} as any }), null);

      const op = createDockOperation({
        id: 42,
        label: "  Uploading  ",
        description: "   ",
        priority: "3" as any,
        progress: 1.7,
        startedAt: 10,
      });
      assert.equal(op!.id, "42");
      assert.equal(op!.label, "Uploading");
      assert.equal(op!.description, null);
      assert.equal(op!.priority, 3);
      assert.equal(op!.progress, 1, "progress is clamped to [0, 1]");
      assert.equal(op!.status, "pending");
      assert.equal(op!.startedAt, 10);
      assert.equal(op!.cancellable, true);
    });

    test("falls back to safe defaults for invalid values", () => {
      const op = createDockOperation({
        id: "x",
        label: 7 as any,
        priority: "high" as any,
        progress: "n/a" as any,
        onCancel: "not-a-function" as any,
        metadata: ["not", "an", "object"] as any,
      });
      assert.equal(op!.label, "Working");
      assert.equal(op!.priority, 0);
      assert.equal(op!.progress, null);
      assert.equal(op!.onCancel, null);
      assert.deepEqual(op!.metadata, {});
    });
  });

  describe("dock operation reducer", () => {
    const start = (state, fields, extra = {}) =>
      dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.START,
        operation: createDockOperation({ startedAt: 1, ...fields }),
        ...extra,
      });

    test("start appends; restarting an id replaces it at the end", () => {
      let state = createDockOperationState();
      state = start(state, { id: "a" });
      state = start(state, { id: "b" });
      state = start(state, { id: "a", label: "again" });
      assert.deepEqual(
        state.entries.map((entry) => [entry.id, entry.label]),
        [
          ["b", "Working"],
          ["a", "again"],
        ],
      );
    });

    test("start keeps only the newest maxEntries operations", () => {
      let state = createDockOperationState();
      for (let index = 0; index < DOCK_OPERATION_MAX_ENTRIES + 3; index += 1) {
        state = start(state, { id: `op-${index}` });
      }
      assert.equal(state.entries.length, DOCK_OPERATION_MAX_ENTRIES);
      assert.equal(state.entries[0].id, "op-3");

      const capped = start(state, { id: "latest" }, { maxEntries: 2 });
      assert.deepEqual(
        capped.entries.map((entry) => entry.id),
        ["op-26", "latest"],
      );
    });

    test("update patches a pending operation but keeps its start time", () => {
      let state = start(createDockOperationState(), { id: "a", startedAt: 5 });
      state = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.UPDATE,
        id: "a",
        patch: { progress: 0.5, label: "Halfway", startedAt: 999 },
      });
      assert.equal(state.entries[0].progress, 0.5);
      assert.equal(state.entries[0].label, "Halfway");
      assert.equal(state.entries[0].startedAt, 5);
    });

    test("complete and cancel settle pending operations exactly once", () => {
      let state = start(createDockOperationState(), { id: "a" });
      state = start(state, { id: "b" });
      state = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.COMPLETE,
        id: "a",
        result: "done",
        endedAt: 50,
      });
      state = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.CANCEL,
        id: "b",
      });

      const [a, b] = state.entries;
      assert.deepEqual(
        [a.status, a.result, a.endedAt],
        ["completed", "done", 50],
      );
      assert.equal(b.status, "cancelled");

      const settled = state;
      assert.equal(
        dockOperationReducer(settled, {
          type: DOCK_OPERATION_EVENTS.CANCEL,
          id: "a",
        }),
        settled,
        "settled operations cannot change status",
      );
      assert.equal(
        dockOperationReducer(settled, {
          type: DOCK_OPERATION_EVENTS.UPDATE,
          id: "a",
          patch: { label: "x" },
        }),
        settled,
        "settled operations cannot be updated",
      );
    });

    test("clear removes one operation or all of them", () => {
      let state = start(createDockOperationState(), { id: "a" });
      state = start(state, { id: "b" });
      const withoutA = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.CLEAR,
        id: "a",
      });
      assert.deepEqual(
        withoutA.entries.map((entry) => entry.id),
        ["b"],
      );

      const empty = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.CLEAR,
      });
      assert.deepEqual(empty.entries, []);
      assert.equal(
        dockOperationReducer(empty, { type: DOCK_OPERATION_EVENTS.CLEAR }),
        empty,
      );
    });

    test("actions for unknown ids return the same state", () => {
      const state = start(createDockOperationState(), { id: "a" });
      for (const type of Object.values(DOCK_OPERATION_EVENTS)) {
        if (type === DOCK_OPERATION_EVENTS.START) continue;
        assert.equal(
          dockOperationReducer(state, { type, id: "missing" }),
          state,
          type,
        );
      }
    });

    test("the active operation is the highest-priority pending one, oldest first", () => {
      let state = createDockOperationState();
      state = start(state, { id: "low", priority: 1, startedAt: 1 });
      state = start(state, { id: "high-new", priority: 5, startedAt: 20 });
      state = start(state, { id: "high-old", priority: 5, startedAt: 10 });
      assert.equal(resolveActiveDockOperation(state)!.id, "high-old");

      state = dockOperationReducer(state, {
        type: DOCK_OPERATION_EVENTS.COMPLETE,
        id: "high-old",
      });
      assert.equal(resolveActiveDockOperation(state)!.id, "high-new");

      assert.equal(
        resolveActiveDockOperation(createDockOperationState()),
        null,
      );
    });
  });
});
