"use client";

import type { AnimateOptions, Controls } from "@omerdlw/motion";
import { useReducedMotion, useValue } from "@omerdlw/motion/react";
import {
  type PointerEvent as ReactPointerEvent,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
} from "react";

import { landOnPixel } from "../stack/landing";
import type { Point } from "./places";

const DRAG_THRESHOLD = 6;
const VELOCITY_WINDOW_MS = 80;
const LIFTED_Z_INDEX = "50";
const FLIGHT = { power: 0.25, timeConstant: 0.16 };

export type ResidentRelease = "fly" | "home" | "stay";

export interface ResidentDragListener {
  onCancel: () => void;
  onDrop: (offset: Point, velocity: Point) => ResidentRelease;
  onMove: (offset: Point) => void;
  onStart: (element: HTMLElement) => void;
}

interface Sample extends Point {
  at: number;
}

function getVelocity(samples: readonly Sample[], now: number): Point {
  const recent = samples.filter(({ at }) => now - at <= VELOCITY_WINDOW_MS);
  const first = recent[0];
  const last = recent.at(-1);
  const seconds = first && last ? (last.at - first.at) / 1000 : 0;
  if (!first || !last || seconds <= 0) return { x: 0, y: 0 };
  return {
    x: (last.x - first.x) / seconds,
    y: (last.y - first.y) / seconds,
  };
}

function trackPointer(
  down: PointerEvent,
  {
    onCancel,
    onDrop,
    onMove,
    onStart,
  }: {
    onCancel: () => void;
    onDrop: (offset: Point, velocity: Point) => void;
    onMove: (offset: Point) => void;
    onStart: () => void;
  },
): () => void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  let samples: Sample[] = [];
  let isDragging = false;

  const getOffset = (event: PointerEvent): Point => ({
    x: event.clientX - down.clientX,
    y: event.clientY - down.clientY,
  });
  const end = (): boolean => {
    const wasDragging = isDragging;
    isDragging = false;
    listeners.abort();
    return wasDragging;
  };
  const cancel = () => {
    if (end()) onCancel();
  };

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== down.pointerId) return;
      const offset = getOffset(event);
      if (!isDragging) {
        if (Math.hypot(offset.x, offset.y) < DRAG_THRESHOLD) return;
        isDragging = true;
        onStart();
      }
      const at = event.timeStamp;
      samples = samples.filter(
        (sample) => at - sample.at <= VELOCITY_WINDOW_MS,
      );
      samples.push({ ...offset, at });
      onMove(offset);
    },
    options,
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== down.pointerId) return;
      if (end())
        onDrop(getOffset(event), getVelocity(samples, event.timeStamp));
    },
    options,
  );
  window.addEventListener(
    "pointercancel",
    (event) => {
      if (event.pointerId === down.pointerId) cancel();
    },
    options,
  );
  window.addEventListener("blur", cancel, options);
  window.addEventListener(
    "dragstart",
    (event) => event.preventDefault(),
    options,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || !isDragging) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    },
    options,
  );
  return cancel;
}

export function useResidentDrag(
  elementRef: RefObject<HTMLElement | null>,
  transition: AnimateOptions,
  listener: ResidentDragListener,
) {
  const x = useValue(0);
  const y = useValue(0);
  const isReduced = useReducedMotion();
  const runs = useRef<Controls[]>([]);
  const release = useRef<(() => void) | null>(null);
  const hasDragged = useRef(false);
  const live = useRef(listener);
  useLayoutEffect(() => {
    live.current = listener;
  });

  const lift = (isLifted: boolean) => {
    if (elementRef.current)
      elementRef.current.style.zIndex = isLifted ? LIFTED_Z_INDEX : "";
  };

  const stop = () => {
    x.stop();
    y.stop();
    runs.current = [];
  };

  const goHome = () => {
    stop();
    if (isReduced) {
      x.jump(0);
      y.jump(0);
      lift(false);
      return;
    }
    const current = [x, y].map((value) =>
      value.animate(
        0,
        landOnPixel(
          transition,
          Math.abs(value.get()),
          window.devicePixelRatio || 1,
        ),
      ),
    );
    runs.current = current;
    void Promise.all(current.map((run) => run.finished)).then(() => {
      if (runs.current !== current) return;
      runs.current = [];
      lift(false);
    });
  };

  const flyFrom = (offset: Point) => {
    stop();
    lift(true);
    x.jump(offset.x);
    y.jump(offset.y);
    goHome();
  };

  const onPointerDown = (event: ReactPointerEvent) => {
    hasDragged.current = false;
    if (event.button !== 0 || !event.isPrimary) return;
    release.current?.();
    let from: Point = { x: 0, y: 0 };
    release.current = trackPointer(event.nativeEvent, {
      onCancel: () => {
        live.current.onCancel();
        goHome();
      },
      onDrop: (offset, velocity) => {
        const next = live.current.onDrop(offset, velocity);
        if (next === "home") goHome();
        if (next !== "fly" || isReduced) return;
        runs.current = [
          x.coast({ ...FLIGHT, velocity: velocity.x }),
          y.coast({ ...FLIGHT, velocity: velocity.y }),
        ];
      },
      onMove: (offset) => {
        x.jump(from.x + offset.x);
        y.jump(from.y + offset.y);
        live.current.onMove(offset);
      },
      onStart: () => {
        stop();
        from = { x: x.get(), y: y.get() };
        hasDragged.current = true;
        lift(true);
        if (elementRef.current) live.current.onStart(elementRef.current);
      },
    });
  };

  const consumeDrag = (): boolean => {
    const wasDragged = hasDragged.current;
    hasDragged.current = false;
    return wasDragged;
  };

  useEffect(
    () => () => {
      release.current?.();
      release.current = null;
      x.stop();
      y.stop();
    },
    [x, y],
  );

  return { consumeDrag, flyFrom, goHome, onPointerDown, x, y };
}
