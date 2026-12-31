/**
 * happy-dom has no Web Animations, so the engine writes every end state at
 * once. A test that watches something leave imports this: each animation then
 * takes as long as it was asked to, and draws nothing.
 */
import "./dom.ts";

const STEP_MS = 4;

class TimedAnimation {
  onfinish: (() => void) | null = null;
  playbackRate = 1;
  playState: "running" | "paused" | "finished" | "idle" = "running";
  private elapsed = 0;
  private stamp = performance.now();
  private readonly end: number;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor({ delay = 0, duration = 0 }: KeyframeAnimationOptions) {
    this.end = delay + Number(duration);
    this.timer = setInterval(() => {
      if (this.currentTime >= this.end) this.finish();
    }, STEP_MS);
    this.timer.unref?.();
  }

  get currentTime(): number {
    if (this.playState !== "running") return this.elapsed;
    const since = (performance.now() - this.stamp) * this.playbackRate;
    return this.elapsed + since;
  }

  set currentTime(value: number) {
    this.elapsed = value;
    this.stamp = performance.now();
  }

  pause() {
    this.elapsed = this.currentTime;
    this.playState = "paused";
  }

  finish() {
    if (this.playState === "finished") return;
    clearInterval(this.timer);
    this.elapsed = this.end;
    this.playState = "finished";
    this.onfinish?.();
  }

  cancel() {
    clearInterval(this.timer);
    this.playState = "idle";
  }
}

(Element.prototype as { animate: unknown }).animate = function animate(
  _keyframes: unknown,
  options: KeyframeAnimationOptions,
) {
  return new TimedAnimation(options);
};

// A browser computes an opacity for every element; happy-dom leaves it empty
// unless a rule gives one, and the engine would fade from nothing to nothing.
const initial = document.createElement("style");
initial.textContent = "div, section, span, button, li, ul { opacity: 1; }";
document.head.append(initial);
