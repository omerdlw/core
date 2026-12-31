import { type AnimateOptions, frame, generator } from "@omerdlw/motion";

/** How long a speed taken over from the move before is felt, in seconds. */
const CARRY_SECONDS = 0.4;

/**
 * The way to a new size for a side that may already be moving. Started from
 * rest, the dock would stand still for a frame whenever its content arrives
 * late or it is closed while it opens, so the speed it had runs out along the
 * new way. `left` is what the new move has still to go, `seconds` its age.
 */
export function createGlide({
  from,
  speed,
  to,
}: {
  from: number;
  /** In pixels a second. */
  speed: number;
  to: number;
}): (left: number, seconds: number) => number {
  const isTowards = speed * (to - from) > 0;
  return (left, seconds) => {
    const fading = Math.max(0, 1 - seconds / CARRY_SECONDS);
    const size = to + left + speed * seconds * fading * fading;
    if (!isTowards) return size;
    // The speed of a longer way must not carry it past the end and back.
    return speed > 0 ? Math.min(size, to) : Math.max(size, to);
  };
}

/**
 * The moment the screen shows this frame. A clock read when the code gets to
 * run is late in a busy frame: the dock would go too far in that one and hardly
 * move in the next.
 */
const getFrameTime = (): number => {
  const time =
    typeof document === "undefined" ? null : document.timeline?.currentTime;
  return typeof time === "number" ? time : performance.now();
};

export interface FrameRun {
  readonly finished: Promise<void>;
  /** Seconds since it set off. */
  readonly time: number;
  stop(): void;
}

/** Runs from 1 down to 0, in step with the screen. */
export function runOnFrames(
  transition: AnimateOptions,
  isTakingOver: boolean,
  onUpdate: (left: number, seconds: number) => void,
): FrameRun {
  const track = generator(transition, 1, 0);
  const delay = typeof transition.delay === "number" ? transition.delay : 0;
  // A move that takes over from another counts from the last frame of that one,
  // or the dock would stand still for a frame. One from rest counts from now.
  const start = isTakingOver
    ? getFrameTime()
    : Math.max(getFrameTime(), performance.now());
  let time = 0;
  let done = () => {};
  const finished = new Promise<void>((resolve) => (done = resolve));
  const cancel = frame("update", () => {
    time = Math.max(0, getFrameTime() - start) / 1000;
    if (time >= delay + track.duration) {
      cancel();
      onUpdate(0, time);
      done();
    } else {
      onUpdate(time < delay ? 1 : track.at(time - delay).value, time);
    }
  });
  return {
    finished,
    get time() {
      return time;
    },
    stop: () => {
      cancel();
      done();
    },
  };
}
