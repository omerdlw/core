import type { AnimateOptions, Controls } from "@omerdlw/motion";
import { value } from "@omerdlw/motion/values";

import { clamp } from "@/foundation/utils";

import { clampToFloor, fitScale, type Point, type Size } from "./model";
import type { DockCarry } from "./state";

const LANDING_LIMIT_MS = 700;
const TILT_MAX = 14;
const TILT_REST_MS = 60;
const EASE = [0.25, 0.1, 0.35, 1] as const;

export interface DockHoldFeel {
  aimed: Size;
  carried: Size;
  drop: AnimateOptions;
  hand: Size;
  home: AnimateOptions;
  isReduced: boolean;
  pick: AnimateOptions;
}

const DEFAULT_FEEL: DockHoldFeel = {
  aimed: { height: 120, width: 200 },
  carried: { height: 160, width: 280 },
  drop: { duration: 0.24, ease: EASE },
  hand: { height: 90, width: 120 },
  home: { duration: 0.3, ease: EASE },
  isReduced: false,
  pick: { duration: 0.2, ease: EASE },
};

export const centerOf = (rect: DOMRect): Point => ({
  x: rect.left + rect.width / 2,
  y: rect.top + rect.height / 2,
});

export function createHoldFlight(getCarry: () => DockCarry | null) {
  const values = {
    floor: value(Number.POSITIVE_INFINITY),
    opacity: value(1),
    scale: value(1),
    tilt: value(0),
    x: value(0),
    y: value(0),
  };
  let feel = DEFAULT_FEEL;
  let runs: Controls[] = [];
  let tiltTimer: ReturnType<typeof setTimeout> | undefined;

  const getCenter = (): Point => {
    const carry = getCarry();
    const scale = values.scale.get();
    const offset = carry?.offset ?? { x: 0, y: 0 };
    return clampToFloor(
      {
        x: values.x.get() + offset.x * scale,
        y: values.y.get() + offset.y * scale,
      },
      (carry?.size.height ?? 0) * scale,
      values.floor.get(),
    );
  };

  const stop = () => {
    for (const run of runs) run.stop();
    runs = [];
  };

  const land = async (
    carry: DockCarry,
    center: Point,
    scale: number,
    opacity: number,
    transition: AnimateOptions,
  ) => {
    const current = getCenter();
    stop();
    clearTimeout(tiltTimer);
    values.tilt.set(0);
    values.y.jump(current.y - carry.offset.y * values.scale.get());
    values.floor.jump(Number.POSITIVE_INFINITY);
    if (feel.isReduced) {
      runs = [values.opacity.animate(0, { duration: 0.12, ease: EASE })];
    } else
      runs = [
        values.x.animate(center.x - carry.offset.x * scale, transition),
        values.y.animate(center.y - carry.offset.y * scale, transition),
        values.scale.animate(scale, transition),
        values.opacity.animate(opacity, {
          delay: opacity === 0 ? 0.12 : 0,
          duration: 0.16,
          ease: EASE,
        }),
      ];
    let limit: ReturnType<typeof setTimeout> | undefined;
    await Promise.race([
      Promise.all(runs.map((run) => run.finished)),
      new Promise((resolve) => {
        limit = setTimeout(resolve, LANDING_LIMIT_MS);
      }),
    ]);
    clearTimeout(limit);
    stop();
  };

  const resize = (carry: DockCarry, isAimed: boolean) => {
    const scale = fitScale(carry.size, isAimed ? feel.aimed : feel.carried);
    if (feel.isReduced) values.scale.jump(scale);
    else values.scale.animate(scale, feel.pick);
  };

  return {
    dispose: () => {
      stop();
      clearTimeout(tiltTimer);
    },
    getCenter,
    getFeel: () => feel,
    glideTo: ({ x, y }: Point) => {
      if (feel.isReduced) {
        values.x.jump(x);
        values.y.jump(y);
        return;
      }
      values.x.animate(x, feel.pick);
      values.y.animate(y, feel.pick);
    },
    land,
    moveTo: (point: Point, isAimed: boolean) => {
      const step = point.x - values.x.get();
      values.x.set(point.x);
      values.y.set(point.y);
      if (feel.isReduced) return;
      values.tilt.set(isAimed ? 0 : clamp(step * 1.2, -TILT_MAX, TILT_MAX));
      clearTimeout(tiltTimer);
      tiltTimer = setTimeout(() => values.tilt.set(0), TILT_REST_MS);
    },
    resize,
    setFeel: (next: Partial<DockHoldFeel>) => {
      feel = { ...DEFAULT_FEEL, ...next };
    },
    setFloor: (floor: number) => {
      if (
        feel.isReduced ||
        floor === Number.POSITIVE_INFINITY ||
        // Nothing to travel from: the floor was not there yet.
        !Number.isFinite(values.floor.get()) ||
        floor >= values.floor.get()
      )
        values.floor.jump(floor);
      else runs.push(values.floor.animate(floor, feel.drop));
    },
    takeOff: (point: Point, floor: number) => {
      stop();
      values.x.jump(point.x);
      values.y.jump(point.y);
      values.scale.jump(1);
      values.opacity.jump(1);
      values.tilt.jump(0);
      values.floor.jump(floor);
    },
    values,
  };
}
