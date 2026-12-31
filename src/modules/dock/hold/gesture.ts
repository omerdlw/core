import { isEditableDockTarget } from "../stack/focus";
import type { DockHoldThing } from "../types";
import { type DockHoldController } from "./controller";
import { type DockCarry, getHoldActions, KEEP_TARGET } from "./state";

const THRESHOLD = 6;
const PRESS_MS = 280;
const PRESS_SLOP = 8;
const CLICK_GUARD_MS = 50;
const claimed = new WeakSet<Event>();

function hasModifier(event: KeyboardEvent | PointerEvent): boolean {
  return event.altKey || event.ctrlKey || event.metaKey || event.shiftKey;
}

function claim(event: Event): boolean {
  if (claimed.has(event)) return false;
  claimed.add(event);
  return true;
}

function onWindowBlur(run: () => void, options: AddEventListenerOptions): void {
  window.addEventListener(
    "blur",
    (event) => {
      if (event.target === window) run();
    },
    options,
  );
}

function swallowClick(isReleased: boolean): void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const expire = () => setTimeout(() => listeners.abort(), CLICK_GUARD_MS);
  window.addEventListener(
    "click",
    (event) => {
      event.preventDefault();
      event.stopImmediatePropagation();
      listeners.abort();
    },
    options,
  );
  if (isReleased) {
    expire();
    return;
  }
  window.addEventListener("pointerup", expire, options);
  window.addEventListener("pointercancel", expire, options);
  window.addEventListener("pointerdown", () => listeners.abort(), options);
}

function trackKeys(hold: DockHoldController): void {
  const listeners = new AbortController();
  const options = { capture: true, signal: listeners.signal };
  const { carry, options: settings } = hold.store.getSnapshot();
  if (!carry) return;
  const targets = getHoldActions(settings, carry.thing).map(({ id }) => id);
  if (hold.canKeep()) targets.push(KEEP_TARGET);
  let index = 0;
  const end = (finish: () => void) => {
    listeners.abort();
    finish();
  };
  const step = (by: number) => {
    index = (index + by + targets.length) % targets.length;
    hold.aimAt(targets[index]);
  };
  if (targets.length > 0) requestAnimationFrame(() => step(0));
  window.addEventListener(
    "keydown",
    (event) => {
      if (!hold.isLive()) {
        listeners.abort();
        return;
      }
      if (event.key === "Tab") {
        end(hold.cancel);
        return;
      }
      event.preventDefault();
      event.stopImmediatePropagation();
      if (event.key === "Escape") end(hold.cancel);
      else if (event.key === "Enter") end(hold.drop);
      else if (targets.length === 0) return;
      else if (event.key === "ArrowRight" || event.key === "ArrowDown") step(1);
      else if (event.key === "ArrowLeft" || event.key === "ArrowUp") step(-1);
    },
    options,
  );
  window.addEventListener("pointerdown", () => end(hold.cancel), options);
  onWindowBlur(() => end(hold.cancel), options);
}

export function liftWithKeys(
  hold: DockHoldController,
  element: HTMLElement,
  thing: DockHoldThing,
  from: DockCarry["from"],
): boolean {
  if (!hold.lift(thing, { element, from, point: null, via: "keyboard" }))
    return false;
  trackKeys(hold);
  return true;
}

export function trackPress(
  hold: DockHoldController,
  down: PointerEvent,
  element: HTMLElement,
  thing: DockHoldThing,
  from: DockCarry["from"],
): void {
  const listeners = new AbortController();
  const { signal } = listeners;
  const options = { capture: true, signal };
  const isTouch = down.pointerType === "touch";
  const isWaiting = isTouch && from === "page";
  const strip =
    from === "page"
      ? element.closest<HTMLElement>("[data-dock-scroll]")?.dataset.dockScroll
      : undefined;
  const { userSelect } = element.style;
  let isDragged = false;
  let isLifted = false;
  let timer: ReturnType<typeof setTimeout> | undefined;

  if (isTouch) element.style.userSelect = "none";

  const end = () => {
    clearTimeout(timer);
    listeners.abort();
    if (isTouch) element.style.userSelect = userSelect;
  };
  const cancel = (isReleased = false) => {
    end();
    if (!isLifted) return;
    swallowClick(isReleased);
    hold.cancel();
  };
  const lift = () => {
    isLifted = hold.lift(thing, {
      element,
      from,
      point: { x: down.clientX, y: down.clientY },
      via: "pointer",
    });
    if (isLifted) window.getSelection()?.removeAllRanges();
    else if (isTouch) end();
  };

  if (isWaiting) timer = setTimeout(lift, PRESS_MS);

  window.addEventListener(
    "pointermove",
    (event) => {
      if (event.pointerId !== down.pointerId) return;
      const distance = Math.hypot(
        event.clientX - down.clientX,
        event.clientY - down.clientY,
      );
      if (!isLifted) {
        if (isWaiting) {
          if (distance > PRESS_SLOP) end();
          return;
        }
        if (!isDragged && distance < THRESHOLD) return;
        const isSideways =
          Math.abs(event.clientX - down.clientX) >
          Math.abs(event.clientY - down.clientY);
        if (!isDragged && strip === (isSideways ? "x" : "y")) {
          end();
          return;
        }
        isDragged = true;
        lift();
      }
      if (isLifted) hold.move({ x: event.clientX, y: event.clientY });
    },
    options,
  );
  window.addEventListener(
    "pointerup",
    (event) => {
      if (event.pointerId !== down.pointerId) return;
      end();
      if (isLifted || isDragged) swallowClick(true);
      if (isLifted) hold.drop();
    },
    options,
  );
  window.addEventListener(
    "pointerdown",
    (event) => {
      if (event !== down) cancel();
    },
    options,
  );
  window.addEventListener(
    "pointercancel",
    (event) => {
      if (event.pointerId === down.pointerId) cancel(true);
    },
    options,
  );
  onWindowBlur(() => cancel(), options);
  window.addEventListener(
    "contextmenu",
    (event) => {
      if (isTouch) event.preventDefault();
      else cancel();
    },
    options,
  );
  window.addEventListener(
    "dragstart",
    (event) => event.preventDefault(),
    options,
  );
  window.addEventListener(
    "selectstart",
    (event) => event.preventDefault(),
    options,
  );
  window.addEventListener(
    "keydown",
    (event) => {
      if (event.key !== "Escape" || !isLifted) return;
      event.preventDefault();
      event.stopImmediatePropagation();
      cancel();
    },
    options,
  );
}

export function bindHoldable(
  hold: DockHoldController,
  element: HTMLElement,
  handle: HTMLElement | null,
  getThing: () => DockHoldThing | null,
): () => void {
  const grip = handle ?? element;
  const listeners = new AbortController();
  const { signal } = listeners;
  const isTyping = (event: Event) =>
    handle === null && isEditableDockTarget(event.target);

  grip.style.setProperty("-webkit-touch-callout", "none");
  grip.addEventListener(
    "pointerdown",
    (event) => {
      const thing = getThing();
      if (!thing || !hold.store.getSnapshot().options) return;
      if (event.button !== 0 || !event.isPrimary || hasModifier(event)) return;
      if (isTyping(event) || !claim(event)) return;
      trackPress(hold, event, element, thing, "page");
    },
    { signal },
  );
  grip.addEventListener(
    "touchmove",
    (event) => {
      if (event.cancelable && hold.isCarrying()) event.preventDefault();
    },
    { passive: false, signal },
  );
  grip.addEventListener(
    "keydown",
    (event) => {
      const thing = getThing();
      if (!thing || event.key.toLowerCase() !== hold.getLiftKey()) return;
      if (event.repeat || hasModifier(event)) return;
      if (isTyping(event) || !claim(event)) return;
      if (liftWithKeys(hold, element, thing, "page")) event.preventDefault();
    },
    { signal },
  );
  return () => {
    const isCarried = () => hold.store.getSnapshot().carry?.element === element;
    if (!isCarried()) {
      listeners.abort();
      return;
    }
    const unsubscribe = hold.store.subscribe(() => {
      if (isCarried()) return;
      unsubscribe();
      listeners.abort();
    });
  };
}
