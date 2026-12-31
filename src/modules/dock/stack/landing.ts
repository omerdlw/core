import {
  type AnimateOptions,
  bezier,
  type Ease as Curve,
} from "@omerdlw/motion";

const FRAME_RATE = 60;
const SAMPLES = 480;

type Ease = (progress: number) => number;

function toEase(curve: Curve | undefined): Ease | null {
  if (curve === undefined) return null;
  if (typeof curve === "function") return curve;
  return bezier(...curve);
}

export function withLandingSpeed(ease: Ease, floor: number): Ease {
  if (floor >= 1) return (progress) => progress;
  const step = 1 / SAMPLES;
  let start = 1;
  for (let index = SAMPLES / 2; index < SAMPLES; index += 1) {
    const at = index * step;
    const value = ease(at);
    const slope = (ease(at + step) - value) / step;
    if (value >= 0.5 && slope < floor) {
      start = at;
      break;
    }
  }
  if (start >= 1) return ease;
  const from = ease(start);
  return (progress) =>
    progress <= start
      ? ease(progress)
      : Math.min(1, from + floor * (progress - start));
}

export function landOnPixel(
  transition: AnimateOptions,
  distance: number,
  pixelRatio: number,
): AnimateOptions {
  // A spring settles on the pixel by itself.
  if ("bounce" in transition || "stiffness" in transition) return transition;
  const { duration, ease } = transition as { duration?: number; ease?: Curve };
  if (typeof duration !== "number" || duration <= 0 || distance <= 0) {
    return transition;
  }
  const base = toEase(ease);
  if (!base) return transition;
  const floor = (FRAME_RATE / Math.max(pixelRatio, 1)) * (duration / distance);
  return { ...transition, ease: withLandingSpeed(base, floor) };
}
