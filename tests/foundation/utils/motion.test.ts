import { generator } from "@omerdlw/motion";
import assert from "node:assert/strict";
import { describe, test } from "node:test";

import {
  defineMotion,
  retime,
  retimeModuleMotion,
} from "../../../src/foundation/utils/tempo.ts";
import { cssTransition } from "../../../src/foundation/utils/transform.ts";
import { dockMotion } from "../../support/motion/dock.ts";
import { REDUCED_MOTION_TRANSITION } from "../../support/motion/reduced.ts";

const CUSTOM_SAMPLES = [undefined, 0, 1, 2, 3, 5, 9, -2, "14", 0.5];

const TIME_KEYS = ["duration", "delay"];

const isPlain = (value: unknown): value is Record<string, unknown> =>
  !!value && typeof value === "object" && !Array.isArray(value);

const isTransition = (value: Record<string, unknown>) =>
  value.type === "spring" ||
  typeof value.stiffness === "number" ||
  typeof value.damping === "number" ||
  TIME_KEYS.some((key) => typeof value[key] === "number");

function walkPairs(
  base: unknown,
  next: unknown,
  onTransition: (base: any, next: any, path: string) => void,
  path = "motion",
) {
  if (typeof base === "function") {
    assert.equal(typeof next, "function", path);
    for (const sample of [
      ...CUSTOM_SAMPLES,
      { y: -10, scale: 0.94, position: 2 },
    ]) {
      const call = (fn: any) => {
        try {
          return { value: fn(sample) };
        } catch (error) {
          return { error: String(error) };
        }
      };
      const was = call(base);
      const now = call(next);
      if ("error" in was) {
        assert.deepEqual(now, was, path);
        continue;
      }
      walkPairs(
        was.value,
        (now as any).value,
        onTransition,
        `${path}(${JSON.stringify(sample)})`,
      );
    }
    return;
  }
  if (isPlain(base) && isTransition(base)) {
    onTransition(base, next, path);
    return;
  }
  if (isPlain(base)) {
    assert.ok(isPlain(next), path);
    assert.deepEqual(Object.keys(next).sort(), Object.keys(base).sort(), path);
    for (const key of Object.keys(base)) {
      walkPairs(base[key], (next as any)[key], onTransition, `${path}.${key}`);
    }
    return;
  }
  assert.deepEqual(next, base, path);
}

const STARTERS = {
  dock: dockMotion,
};

describe("defineMotion", () => {
  test("defaults to tempo 1 and the user's reduced-motion setting", () => {
    const tokens = defineMotion({ easings: { enter: [0.2, 0, 0, 1] } });
    assert.equal(tokens.tempo, 1);
    assert.equal(tokens.reducedMotion, "user");
    assert.deepEqual(tokens.easings.enter, [0.2, 0, 0, 1]);
    assert.ok(Object.isFrozen(tokens));
  });

  test("a tempo must be a positive number", () => {
    for (const tempo of [0, -1, Number.NaN, Number.POSITIVE_INFINITY]) {
      assert.throws(
        () => defineMotion({ tempo }),
        /tempo must be a positive number/,
      );
    }
  });
});

describe("retime", () => {
  test("tempo 1 hands back the very same tree", () => {
    assert.equal(retime(dockMotion, { reduced: false, tempo: 1 }), dockMotion);
    assert.equal(
      retimeModuleMotion(dockMotion, { reduced: false, tempo: 1 }),
      dockMotion,
    );
  });

  test("a tween's time stretches; its curve and its targets do not", () => {
    const tree = {
      visible: {
        opacity: 1,
        transform: "translate3d(0px, 0px, 0) scale(1)",
        transition: {
          delay: 0.1,
          duration: 0.4,
          ease: [0.2, 0, 0, 1],
          properties: { opacity: { duration: 0.2, ease: "linear" } },
        },
      },
    };
    assert.deepEqual(retime(tree, { reduced: false, tempo: 2 }), {
      visible: {
        opacity: 1,
        transform: "translate3d(0px, 0px, 0) scale(1)",
        transition: {
          delay: 0.2,
          duration: 0.8,
          ease: [0.2, 0, 0, 1],
          properties: { opacity: { duration: 0.4, ease: "linear" } },
        },
      },
    });
  });

  test("a spring takes tempo× as long at the same damping ratio", () => {
    const spring = {
      type: "spring" as const,
      stiffness: 420,
      damping: 34,
      mass: 0.35,
    };
    const slow = retime(spring, { reduced: false, tempo: 1.6 });
    const ratio = (s: typeof spring) =>
      s.damping / (2 * Math.sqrt(s.stiffness * s.mass));
    const period = (s: typeof spring) =>
      2 * Math.PI * Math.sqrt(s.mass / s.stiffness);
    assert.equal(slow.mass, spring.mass);
    assert.ok(Math.abs(ratio(slow) - ratio(spring)) < 1e-12);
    assert.ok(Math.abs(period(slow) / period(spring) - 1.6) < 1e-12);
  });

  test("a duration spring takes tempo× as long and keeps its bounce", () => {
    assert.deepEqual(
      retime({ duration: 0.4, bounce: 0.2 }, { reduced: false, tempo: 2 }),
      { duration: 0.8, bounce: 0.2 },
    );
  });

  test("functions are retimed on what they return", () => {
    const variants = {
      visible: (i: number) => ({
        transition: { delay: i * 0.1, duration: 0.3 },
      }),
    };
    const slow = retime(variants, { reduced: false, tempo: 3 });
    assert.deepEqual(slow.visible(2), {
      transition: { delay: 0.2 * 3, duration: 0.3 * 3 },
    });
  });

  test("reduced motion collapses every transition to the reduced one", () => {
    const tree = {
      spring: { type: "spring", stiffness: 300, damping: 20 },
      visible: {
        opacity: 1,
        transition: { delay: 0.3, duration: 1.2, ease: [0, 0, 1, 1] },
      },
    };
    assert.deepEqual(retime(tree, { reduced: true, tempo: 2 }), {
      spring: REDUCED_MOTION_TRANSITION,
      visible: {
        opacity: 1,
        transition: REDUCED_MOTION_TRANSITION,
      },
    });
  });

  test("reduced motion uses the app's still transition when it gives one", () => {
    const still = { duration: 0.08, ease: "linear" };
    assert.deepEqual(
      retime(
        { enter: { duration: 1 }, timings: 1 },
        { reduced: true, still, tempo: 1 },
      ),
      { enter: still, timings: 1 },
    );
    assert.deepEqual(
      retimeModuleMotion(
        { timings: { hold: 0.5 } },
        { reduced: true, still, tempo: 1 },
      ),
      { timings: { hold: 0.08 } },
    );
  });

  test("a module's timings are seconds: stretched by tempo, capped when reduced", () => {
    const motion = {
      timings: { hold: 0.5, lead: 0.05 },
      other: { range: [0, 180] },
    };
    assert.deepEqual(retimeModuleMotion(motion, { reduced: false, tempo: 2 }), {
      other: { range: [0, 180] },
      timings: { hold: 1, lead: 0.1 },
    });
    assert.deepEqual(retimeModuleMotion(motion, { reduced: true, tempo: 2 }), {
      other: { range: [0, 180] },
      timings: { hold: 0, lead: 0 },
    });
  });

  function assertStretched(base: any, next: any, tempo: number, path: string) {
    assert.deepEqual(Object.keys(next).sort(), Object.keys(base).sort(), path);
    for (const key of Object.keys(base)) {
      const was = base[key];
      const now = next[key];
      const at = `${path}.${key}`;
      if (TIME_KEYS.includes(key)) assert.equal(now, was * tempo, at);
      else if (key === "stiffness")
        assert.equal(now, was / (tempo * tempo), at);
      else if (key === "damping") assert.equal(now, was / tempo, at);
      else if (isPlain(was) && isTransition(was))
        assertStretched(was, now, tempo, at);
      else assert.deepEqual(now, was, at);
    }
  }

  const withoutTimings = ({
    timings: _timings,
    ...rest
  }: Record<string, unknown>) => rest;

  for (const [name, motion] of Object.entries(STARTERS)) {
    test(`at tempo 2 the ${name} starter takes exactly twice as long, and moves the same`, () => {
      const slow = retimeModuleMotion(motion, {
        reduced: false,
        tempo: 2,
      }) as any;
      let transitions = 0;
      walkPairs(
        withoutTimings(motion as any),
        withoutTimings(slow),
        (base, next, path) => {
          transitions += 1;
          assertStretched(base, next, 2, path);
        },
      );
      assert.ok(transitions > 0);
      for (const [key, seconds] of Object.entries(
        (motion as any).timings ?? {},
      )) {
        assert.equal(
          slow.timings[key],
          (seconds as number) * 2,
          `timings.${key}`,
        );
      }
    });

    test(`with reduced motion every ${name} transition is the reduced one`, () => {
      const reduced = retimeModuleMotion(motion, {
        reduced: true,
        tempo: 1,
      }) as any;
      walkPairs(
        withoutTimings(motion as any),
        withoutTimings(reduced),
        (_base, next, path) => {
          assert.deepEqual(next, REDUCED_MOTION_TRANSITION, path);
        },
      );
      for (const seconds of Object.values(reduced.timings ?? {})) {
        assert.ok((seconds as number) <= REDUCED_MOTION_TRANSITION.duration);
      }
    });
  }
});

describe("cssTransition", () => {
  test("writes one property's CSS transition from a tween", () => {
    assert.equal(
      cssTransition("width", { duration: 0.28, ease: [0.25, 1, 0.5, 1] }),
      "width 280ms cubic-bezier(0.25, 1, 0.5, 1)",
    );
    assert.equal(
      cssTransition("left", { duration: 0.08, delay: 0.1, ease: "linear" }),
      "left 80ms linear 100ms",
    );
  });
});

describe("springs written as a time", () => {
  // Themes used to say `visualDuration`; the engine's `duration` is 1.2× that.
  test("a duration spring is the spring of 1.2 times the visual time", () => {
    const visual = 0.48;
    const stiffness = ((2 * Math.PI) / (1.2 * visual)) ** 2;
    const byTime = generator({ bounce: 0, duration: 1.2 * visual }, 0, 1);
    const byForce = generator(
      { damping: 2 * Math.sqrt(stiffness), stiffness },
      0,
      1,
    );
    for (const time of [0.05, 0.2, 0.4]) {
      assert.ok(
        Math.abs(byTime.at(time).value - byForce.at(time).value) < 0.002,
      );
    }
  });
});
