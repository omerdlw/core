import "../../../support/dom.ts";

import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, mock, test } from "node:test";

import {
  runSurfaceTransition,
  transitionSurface,
} from "../../../../src/modules/dock/surface/runtime/machine.ts";
import {
  createSurfaceTransitionState,
  SURFACE_TRANSITION_EFFECTS as EFFECT,
  SURFACE_TRANSITION_EVENTS as EVENT,
} from "../../../../src/modules/dock/surface/runtime/transition.ts";
import type { DockSurfaceTimings } from "../../../../src/modules/dock/types/index.ts";
import { createDockScheduler } from "../../../../src/modules/dock/utils.ts";

describe("surface transitions", () => {
  const TIMINGS: DockSurfaceTimings = {
    anticipation: 0.06,
    collapseBody: 0.2,
    dismissAction: 0.14,
    expandBody: 0.24,
    restoreHeader: 0.18,
  };
  const ms = (seconds: number) => Math.round(seconds * 1000);
  const T = {
    ANTICIPATION_LEAD_MS: ms(TIMINGS.anticipation),
    BODY_ENTER_MS: ms(TIMINGS.expandBody),
    HEADER_RESTORE_MS: ms(TIMINGS.restoreHeader),
  };
  const OPEN_HOLD_MS = ms(TIMINGS.dismissAction);
  const COLLAPSE_MS = ms(TIMINGS.collapseBody);

  const open = (surfaceId, extra = {}) => ({
    type: EVENT.OPEN,
    surfaceId,
    ...extra,
  });
  const close = (surfaceId) => ({ type: EVENT.CLOSE, surfaceId });
  const ADVANCE = { type: EVENT.ADVANCE };
  const CLOSE_ALL = { type: EVENT.CLOSE_ALL };

  function walk(initialState, events) {
    const states: any[] = [];
    const effects: any[] = [];
    let state = initialState;
    for (const event of events) {
      const result = transitionSurface(state, event, TIMINGS);
      state = result.state;
      states.push(state);
      effects.push(result.effects);
    }
    return { effects, state, states };
  }

  describe("surface transition state", () => {
    test("idle by default; open when surfaces exist without a phase", () => {
      assert.deepEqual(createSurfaceTransitionState(), {
        closingSurfaceIds: [] as any[],
        phase: "idle",
        surfaceIds: [] as any[],
        surfaceLifecycle: "idle",
      });
      const derived = createSurfaceTransitionState({
        surfaceIds: [1, 1, null as any, 2],
      });
      assert.deepEqual(derived.surfaceIds, [1, 2], "deduped, nulls dropped");
      assert.equal(derived.phase, "open");
      assert.equal(derived.surfaceLifecycle, "open");
    });

    test("closing ids must belong to the stack; unknown phases are ignored", () => {
      const state = createSurfaceTransitionState({
        closingSurfaceIds: [1, 9],
        phase: "not-a-phase",
        surfaceIds: [1],
      });
      assert.deepEqual(state.closingSurfaceIds, [1]);
      assert.equal(state.phase, "open");
    });

    test("the input state is never mutated", () => {
      const input = { phase: "idle", surfaceIds: [] as any[] };
      transitionSurface(input, open(1), TIMINGS);
      assert.deepEqual(input, { phase: "idle", surfaceIds: [] as any[] });
    });
  });

  describe("surface transitions: opening", () => {
    test("first surface: dismiss action → expand body (mount) → open", () => {
      const { effects, states } = walk(undefined, [open(1), ADVANCE, ADVANCE]);

      assert.deepEqual(
        states.map((s) => [s.phase, s.surfaceLifecycle]),
        [
          ["dismissing_action", "opening"],
          ["expanding_body", "opening"],
          ["open", "open"],
        ],
      );
      assert.deepEqual(effects[0], [
        {
          delayMs: OPEN_HOLD_MS,
          event: ADVANCE,
          label: "surface:dismiss-action",
          type: EFFECT.SCHEDULE,
        },
      ]);
      assert.deepEqual(
        effects[1].map((e) => e.type),
        [EFFECT.MOUNT, EFFECT.SCHEDULE],
      );
      assert.equal(effects[1][0].surfaceId, 1);
      assert.equal(effects[1][1].delayMs, T.BODY_ENTER_MS);
      assert.deepEqual(effects[2], []);
    });

    test("skipActionDismiss shortens the hold to the anticipation lead", () => {
      const { effects } = walk(undefined, [
        open(1, { skipActionDismiss: true }),
      ]);
      assert.equal(effects[0][0].delayMs, T.ANTICIPATION_LEAD_MS);
    });

    test("stacking onto an open surface mounts immediately with no choreography", () => {
      const { effects, state } = walk({ surfaceIds: [1], phase: "open" }, [
        open(2),
      ]);
      assert.deepEqual(state.surfaceIds, [1, 2]);
      assert.equal(state.phase, "open");
      assert.deepEqual(effects[0], [{ surfaceId: 2, type: EFFECT.MOUNT }]);
    });

    test("opening an id already in the stack, or no id, changes nothing", () => {
      const base = createSurfaceTransitionState({
        surfaceIds: [1],
        phase: "open",
      });
      for (const event of [open(1), open(null), { type: EVENT.OPEN }]) {
        const result = transitionSurface(base, event, TIMINGS);
        assert.deepEqual(result.state, base);
        assert.deepEqual(result.effects, []);
      }
    });
  });

  describe("surface transitions: closing", () => {
    test("closing a stacked surface releases it immediately", () => {
      const { effects, state } = walk({ surfaceIds: [1, 2], phase: "open" }, [
        close(2),
      ]);
      assert.deepEqual(state.surfaceIds, [1]);
      assert.equal(state.phase, "open");
      assert.deepEqual(effects[0], [{ surfaceIds: [2], type: EFFECT.RELEASE }]);
    });

    test("closing the last surface: anticipation → collapse body → restore header → idle + release", () => {
      const { effects, states } = walk({ surfaceIds: [1], phase: "open" }, [
        close(1),
        ADVANCE,
        ADVANCE,
        ADVANCE,
      ]);

      assert.deepEqual(
        states.map((s) => [s.phase, s.surfaceLifecycle, s.surfaceIds.length]),
        [
          ["closing_anticipation", "closing", 1],
          ["collapsing_body", "closing", 1],
          ["restoring_header", "closing", 1],
          ["idle", "idle", 0],
        ],
      );
      assert.deepEqual(
        effects.slice(0, 3).map((list) => list[0].delayMs),
        [T.ANTICIPATION_LEAD_MS, COLLAPSE_MS, T.HEADER_RESTORE_MS],
      );
      assert.deepEqual(effects[3], [{ surfaceIds: [1], type: EFFECT.RELEASE }]);
    });

    test("close-all takes every surface through the same close choreography", () => {
      const { effects, state } = walk(
        { surfaceIds: [1, 2, 3], phase: "open" },
        [CLOSE_ALL, ADVANCE, ADVANCE, ADVANCE],
      );
      assert.equal(state.phase, "idle");
      assert.deepEqual(state.surfaceIds, []);
      assert.deepEqual(effects[3], [
        { surfaceIds: [1, 2, 3], type: EFFECT.RELEASE },
      ]);
    });

    test("closing an unknown surface or closing all of nothing changes nothing", () => {
      const base = createSurfaceTransitionState({
        surfaceIds: [1],
        phase: "open",
      });
      assert.deepEqual(transitionSurface(base, close(9), TIMINGS).effects, []);
      assert.deepEqual(
        transitionSurface(createSurfaceTransitionState(), CLOSE_ALL, TIMINGS)
          .effects,
        [],
      );
    });

    test("advance is a no-op in resting phases", () => {
      for (const input of [{}, { surfaceIds: [1], phase: "open" }]) {
        const base = createSurfaceTransitionState(input);
        const result = transitionSurface(base, ADVANCE, TIMINGS);
        assert.deepEqual(result.state, base);
        assert.deepEqual(result.effects, []);
      }
    });
  });

  describe("surface transition runner", () => {
    beforeEach(() => mock.timers.enable({ apis: ["setTimeout"] }));
    afterEach(() => mock.timers.reset());

    test("advances through scheduled phases on the timeline", () => {
      const phases: any[] = [];
      const mounted: any[] = [];
      const runner = runSurfaceTransition({
        timings: TIMINGS,
        event: open(1),
        onEffect: (effect) =>
          effect.type === EFFECT.MOUNT && mounted.push(effect.surfaceId),
        onTransition: (state) => phases.push(state.phase),
      });

      assert.deepEqual(phases, ["dismissing_action"]);
      mock.timers.tick(OPEN_HOLD_MS - 1);
      assert.deepEqual(mounted, []);
      mock.timers.tick(1);
      assert.deepEqual(mounted, [1]);
      mock.timers.tick(T.BODY_ENTER_MS);
      assert.deepEqual(phases, ["dismissing_action", "expanding_body", "open"]);
      assert.equal(runner.getState().phase, "open");
    });

    test("finish fast-forwards pending phases synchronously and emits their effects", () => {
      const released: any[] = [];
      const scheduler = createDockScheduler();
      const runner = runSurfaceTransition({
        timings: TIMINGS,
        event: close(1),
        scheduler,
        state: { surfaceIds: [1], phase: "open" },
        onEffect: (effect) =>
          effect.type === EFFECT.RELEASE &&
          released.push(...(effect.surfaceIds as any)),
      });
      assert.equal(scheduler.getSnapshot().pendingCount, 1);
      const state = runner.finish();
      assert.equal(state.phase, "idle");
      assert.deepEqual(released, [1]);
      assert.equal(
        scheduler.getSnapshot().pendingCount,
        0,
        "no timer left behind",
      );

      mock.timers.tick(10_000);
      assert.deepEqual(released, [1], "no stale timer fires after finish");
    });

    test("dispatch settles the in-flight transition before applying the next event", () => {
      const released: any[] = [];
      const runner = runSurfaceTransition({
        timings: TIMINGS,
        event: close(1),
        state: { surfaceIds: [1], phase: "open" },
        onEffect: (effect) =>
          effect.type === EFFECT.RELEASE &&
          released.push(...(effect.surfaceIds as any)),
      });
      mock.timers.tick(T.ANTICIPATION_LEAD_MS / 2);

      const state = runner.dispatch(open(2));
      assert.deepEqual(released, [1]);
      assert.deepEqual(state.surfaceIds, [2]);
      assert.equal(state.phase, "dismissing_action");
    });

    test("cancel stops the timeline and ignores later dispatches", () => {
      const phases: any[] = [];
      const runner = runSurfaceTransition({
        timings: TIMINGS,
        event: open(1),
        onTransition: (state) => phases.push(state.phase),
      });
      assert.equal(runner.cancel(), true);
      mock.timers.tick(10_000);
      assert.deepEqual(phases, ["dismissing_action"]);
      assert.equal(runner.dispatch(open(2)).surfaceIds.length, 1);
      assert.equal(runner.cancel(), false);
    });
  });
});
