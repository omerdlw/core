"use client";

import type { AnimateOptions } from "@omerdlw/motion";
import { useReducedMotion, useValue } from "@omerdlw/motion/react";
import type { MotionValue } from "@omerdlw/motion/values";
import { type RefObject, useEffect, useLayoutEffect, useRef } from "react";

import { HEIGHT_EPSILON } from "../constants";
import { createGlide, type FrameRun, runOnFrames } from "./glide";
import { landOnPixel } from "./landing";

export interface DockShellSize {
  width: number;
  height: number;
}

export interface DockShell {
  width: MotionValue<number>;
  height: MotionValue<number>;
  moveTo: (size: DockShellSize, holdShrinkUntil?: number) => void;
  getTarget: () => DockShellSize | null;
}

export const DOCK_MOVING_ATTRIBUTE = "data-dock-resizing";

export function toEvenPixel(value: number): number {
  return Math.round(value / 2) * 2;
}

export function snapShellSize(size: DockShellSize): DockShellSize {
  return { height: Math.round(size.height), width: toEvenPixel(size.width) };
}

export function isSameShellSize(
  left: DockShellSize | null,
  right: DockShellSize,
): boolean {
  return Boolean(
    left &&
    Math.abs(left.width - right.width) <= HEIGHT_EPSILON &&
    Math.abs(left.height - right.height) <= HEIGHT_EPSILON,
  );
}

const SIDES = ["width", "height"] as const;

interface ShellRun {
  controls: FrameRun;
  /** In pixels a second. */
  speed: number;
}

export function useDockShell({
  elementRef,
  onSettle,
  transition,
}: {
  elementRef: RefObject<HTMLElement | null>;
  onSettle: (size: DockShellSize) => void;
  transition: AnimateOptions;
}): DockShell {
  const width = useValue(0);
  const height = useValue(0);
  const prefersReducedMotion = useReducedMotion();
  const target = useRef<DockShellSize | null>(null);
  const runs = useRef<Partial<Record<keyof DockShellSize, ShellRun>>>({});
  const live = useRef({ onSettle, prefersReducedMotion, transition });
  useLayoutEffect(() => {
    live.current = { onSettle, prefersReducedMotion, transition };
  });

  const mark = (isMoving: boolean) => {
    elementRef.current?.toggleAttribute(DOCK_MOVING_ATTRIBUTE, isMoving);
  };

  const settle = (size: DockShellSize) => {
    mark(false);
    live.current.onSettle(size);
  };

  const pending = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearPending = () => {
    if (pending.current === null) return;
    clearTimeout(pending.current);
    pending.current = null;
  };

  const stop = () => {
    for (const run of Object.values(runs.current)) run.controls.stop();
    runs.current = {};
  };

  const travel = (side: keyof DockShellSize, to: number) => {
    const value = side === "width" ? width : height;
    const from = value.get();
    const before = runs.current[side];
    const speed = before?.speed ?? 0;
    const glide = createGlide({ from, speed, to });
    const ratio =
      typeof window === "undefined" ? 1 : window.devicePixelRatio || 1;
    before?.controls.stop();
    let last = 0;
    const run: ShellRun = {
      controls: runOnFrames(
        landOnPixel(live.current.transition, Math.abs(from - to), ratio),
        before !== undefined,
        (left, seconds) => {
          const size = glide(left * (from - to), seconds);
          if (seconds > last) {
            run.speed = (size - value.get()) / (seconds - last);
            last = seconds;
          }
          value.set(size);
        },
      ),
      speed,
    };
    runs.current[side] = run;
    void run.controls.finished.then(() => {
      if (runs.current[side] !== run) return;
      delete runs.current[side];
      value.set(to);
      if (Object.keys(runs.current).length === 0 && target.current) {
        settle(target.current);
      }
    });
  };

  const apply = (size: DockShellSize) => {
    if (isSameShellSize(target.current, size)) return;
    const previous = target.current;
    target.current = size;
    if (previous === null || live.current.prefersReducedMotion) {
      stop();
      width.jump(size.width);
      height.jump(size.height);
      settle(size);
      return;
    }
    mark(true);
    // A side already on its way to the same place keeps its run.
    for (const name of SIDES) {
      if (previous[name] !== size[name]) travel(name, size[name]);
    }
  };

  const moveTo = (next: DockShellSize, holdShrinkUntil = 0) => {
    clearPending();
    const size = snapShellSize(next);
    const wait = holdShrinkUntil - performance.now();
    if (wait > 0 && target.current && size.height < target.current.height) {
      // Only the height is held: what comes in is laid out at its new width at
      // once, and a shell that kept the old one would cut it off at the sides.
      apply({ height: target.current.height, width: size.width });
      pending.current = setTimeout(() => {
        pending.current = null;
        apply(size);
      }, wait);
      return;
    }
    apply(size);
  };

  useEffect(
    () => () => {
      if (pending.current !== null) clearTimeout(pending.current);
      stop();
    },
    [],
  );

  const getTarget = () => target.current;

  return { getTarget, height, moveTo, width };
}
