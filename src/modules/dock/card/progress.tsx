"use client";

import { animate, type AnimateOptions } from "@omerdlw/motion";
import { m, useReducedMotion } from "@omerdlw/motion/react";
import { type ReactNode, useLayoutEffect, useRef } from "react";

import { useDockMotion } from "../motion";
import { useDockTheme } from "../theme";

const BOX = 36;
const CENTER = BOX / 2;
const STROKE = 3;
const RADIUS = (BOX - STROKE) / 2;
const INDETERMINATE_ARC = 0.28;
const MARKS = { done: "M12 18.5l4 4 8-9", failed: "M18 12v7M18 23.5v.5" };
const START_ANGLE = -90;
const SPIN_MS = 1100;
const FALLBACK_TRANSITION: AnimateOptions = {
  duration: 0.4,
  ease: [0.25, 0.1, 0.35, 1],
};
const RING_STYLE = {
  rotate: `${START_ANGLE}deg`,
  transformOrigin: `${CENTER}px ${CENTER}px`,
};
/** The path counts as one unit long, so the dash offset is the share left out. */
const DASH_STYLE = { strokeDasharray: "1px 1px" };

/** Turns while there is no value, and finds its start again when one arrives. */
function useSpin(isSpinning: boolean, transition: AnimateOptions) {
  const ref = useRef<SVGGElement | null>(null);
  useLayoutEffect(() => {
    const ring = ref.current;
    if (!ring || !isSpinning || typeof ring.animate !== "function") return;
    const spin = ring.animate(
      [{ rotate: `${START_ANGLE}deg` }, { rotate: `${START_ANGLE + 360}deg` }],
      { duration: SPIN_MS, iterations: Infinity },
    );
    return () => {
      const from = getComputedStyle(ring).rotate;
      spin.cancel();
      if (from && from !== "none") {
        animate(ring, { rotate: [from, `${START_ANGLE}deg`] }, transition);
      }
    };
  }, [isSpinning, transition]);
  return ref;
}

export type DockProgressStatus = "done" | "failed" | "pending";

export interface DockProgressProps {
  children?: ReactNode;
  label?: string;
  status?: DockProgressStatus;
  value?: number | null;
}

export function DockProgress({
  children = null,
  label,
  status = "pending",
  value = null,
}: DockProgressProps) {
  const theme = useDockTheme();
  const { scene } = useDockMotion();
  const transition = scene.progress ?? FALLBACK_TRANSITION;
  const isPending = status === "pending";
  const isIndeterminate = isPending && value === null;
  const isReduced = useReducedMotion();
  const ringRef = useSpin(isIndeterminate && !isReduced, transition);
  const amount = isPending ? (value ?? INDETERMINATE_ARC) : 1;
  return (
    <span
      role="progressbar"
      aria-label={label}
      aria-valuemax={100}
      aria-valuemin={0}
      aria-valuenow={isIndeterminate ? undefined : Math.round(amount * 100)}
      className={theme.slots.progress}
      data-indeterminate={isIndeterminate ? "" : undefined}
      data-status={status}
      style={theme.styles.progress}
    >
      <svg
        aria-hidden="true"
        className={theme.slots.progressRing}
        fill="none"
        strokeLinecap="round"
        strokeWidth={STROKE}
        viewBox={`0 0 ${BOX} ${BOX}`}
      >
        <circle
          className={theme.slots.progressTrack}
          cx={CENTER}
          cy={CENTER}
          r={RADIUS}
        />
        <g ref={ringRef} style={RING_STYLE}>
          <m.circle
            className={theme.slots.progressValue}
            cx={CENTER}
            cy={CENTER}
            r={RADIUS}
            pathLength={1}
            style={DASH_STYLE}
            enter={false}
            animate={{
              opacity: amount > 0 ? 1 : 0,
              strokeDashoffset: 1 - amount,
            }}
            timing={transition}
          />
        </g>
        {isPending ? null : (
          <m.path
            className={theme.slots.progressValue}
            d={MARKS[status]}
            strokeLinejoin="round"
            pathLength={1}
            style={DASH_STYLE}
            enter={{ opacity: 0, strokeDashoffset: 1 }}
            animate={{ opacity: 1, strokeDashoffset: 0 }}
            timing={transition}
          />
        )}
      </svg>
      {isPending ? children : null}
    </span>
  );
}
