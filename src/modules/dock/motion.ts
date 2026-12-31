import { cssTransition } from "@/foundation/utils";
import { lookOf, useModuleMotion } from "@/react/theme";

import { dockTheme } from "./constants";
import type { DockMotion, DockSurfaceTimings } from "./types";

export const DOCK_IMMEDIATE_SURFACE_TIMINGS: DockSurfaceTimings = Object.freeze(
  {
    anticipation: 0,
    collapseBody: 0,
    dismissAction: 0,
    expandBody: 0,
    restoreHeader: 0,
  },
);

export const DOCK_COMPOSITOR_STYLE = Object.freeze({
  willChange: "transform, opacity",
  WebkitBackfaceVisibility: "hidden",
  WebkitFontSmoothing: "antialiased",
  backfaceVisibility: "hidden",
  transform: "translateZ(0)",
} as const);

export const DOCK_SURFACE_DRAG_CONSTRAINTS = Object.freeze({
  top: 0,
  bottom: 0,
} as const);

function staggerDelay(
  index: number,
  { base, cap, exponent = 1 }: { base: number; cap: number; exponent?: number },
): number {
  return Math.min(cap, base * Math.pow(Math.max(0, index), exponent));
}

export function useDockMotion(): DockMotion {
  return useModuleMotion(dockTheme);
}

export function useDockSurfaceTimings(): DockSurfaceTimings {
  return DOCK_IMMEDIATE_SURFACE_TIMINGS;
}

export function getDockBackdropTransition(
  motion: DockMotion,
  {
    expanded = false,
    isSurface = false,
  }: {
    expanded?: boolean;
    isSurface?: boolean;
  } = {},
) {
  return isSurface || expanded
    ? motion.transitions.expand
    : motion.transitions.stack;
}

export function getDockActionMotionProps(
  motion: DockMotion,
  {
    disabled = false,
    reduceMotion = false,
  }: {
    disabled?: boolean;
    reduceMotion?: boolean;
  } = {},
) {
  const canMove = !disabled && !reduceMotion;
  return {
    press: canMove ? lookOf(motion.variants.press.tap) : undefined,
    timing: motion.transitions.press,
  };
}

export function getDockMediaVolumeFillTransition(
  motion: DockMotion,
  { isDragging = false }: { isDragging?: boolean } = {},
) {
  return isDragging
    ? "none"
    : cssTransition("width", motion.transitions.mediaVolume);
}

export function getDockMediaVolumeThumbAnimateProps(
  motion: DockMotion,
  { isDragging = false }: { isDragging?: boolean } = {},
) {
  return isDragging
    ? motion.variants.mediaVolumeThumb.dragging
    : motion.variants.mediaVolumeThumb.idle;
}

export function getDockMediaVolumeThumbPositionTransition(
  motion: DockMotion,
  { isDragging = false }: { isDragging?: boolean } = {},
) {
  return isDragging
    ? "none"
    : cssTransition("left", motion.transitions.mediaVolume);
}

export function getDockLayoutTransition(motion: DockMotion) {
  return motion.transitions.layout;
}

export function getDockCardDelay(motion: DockMotion, position = 0) {
  const { timings } = motion;
  const safePosition = Math.max(0, Number(position) || 0);
  if (safePosition === 0) return 0;
  return staggerDelay(safePosition, {
    base: timings.expandStagger,
    cap: timings.expandStaggerCap,
    exponent: timings.staggerExponent,
  });
}
