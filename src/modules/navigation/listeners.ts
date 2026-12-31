import type {
  NavigationSettings,
  NavigationState,
  Navigator,
} from "@/core/navigator";
import {
  NAVIGATION_PHASE,
  NAVIGATION_PREFETCH_ATTRIBUTE,
  NAVIGATION_REASON,
  NAVIGATION_SOURCE,
} from "@/core/navigator";
import {
  internalLinkOf,
  isSameLocation,
  isSamePathname,
  readWindowLocation,
} from "@/core/navigator";

interface RestingLink {
  href: string;
  timer: ReturnType<typeof setTimeout>;
}

function wantedHref(
  target: EventTarget | null,
  settings: () => NavigationSettings,
): string | null {
  const { intent } = settings();
  if (!intent) return null;
  const link = internalLinkOf(target);
  if (!link || link.getAttribute(NAVIGATION_PREFETCH_ATTRIBUTE) === "false")
    return null;
  const href = link.getAttribute("href")!;
  return intent.match(href) ? href : null;
}

export function watchIntent(
  navigator: Pick<Navigator, "prefetch">,
  settings: () => NavigationSettings,
  doc: Document = document,
): () => void {
  let resting: RestingLink | null = null;

  const stop = () => {
    if (resting) clearTimeout(resting.timer);
    resting = null;
  };

  const onOver = (event: Event) => {
    const { pointerType } = event as PointerEvent;
    if (pointerType && pointerType !== "mouse") return;
    const href = wantedHref(event.target, settings);
    if (!href) return stop();
    if (resting?.href === href) return;
    stop();
    const { intent } = settings();
    const delay = intent ? Math.max(0, intent.delayMs) : 0;
    resting = {
      href,
      timer: setTimeout(() => {
        resting = null;
        navigator.prefetch(href);
      }, delay),
    };
  };

  const onNow = (event: Event) => {
    const href = wantedHref(event.target, settings);
    if (href) navigator.prefetch(href);
  };

  doc.addEventListener("pointerover", onOver, { passive: true });
  doc.addEventListener("pointerdown", onNow, { passive: true });
  doc.addEventListener("focusin", onNow, { passive: true });
  return () => {
    stop();
    doc.removeEventListener("pointerover", onOver);
    doc.removeEventListener("pointerdown", onNow);
    doc.removeEventListener("focusin", onNow);
  };
}

type PopAction = "cancel" | "ignore" | "depart";

function classifyPop(
  to: string,
  { active, location }: NavigationState,
): PopAction {
  const isByHistory = active?.source === NAVIGATION_SOURCE.HISTORY;
  if (isByHistory && active.phase === NAVIGATION_PHASE.LEAVING) {
    return isSameLocation(to, active.from) ? "cancel" : "depart";
  }
  /* The page on show never left: the trip under way will not arrive any more. */
  if (
    isByHistory &&
    isSamePathname(to, location) &&
    !isSamePathname(to, active.to)
  ) {
    return "cancel";
  }
  return isSamePathname(to, location) ? "ignore" : "depart";
}

export function watchHistory(
  navigator: Pick<Navigator, "cancel" | "depart" | "holdsHistory" | "store">,
  win: Window = window,
): () => void {
  let replaying = false;
  let heard: Event | null = null;

  /*
   * Chrome calls the listeners for a step in the order they were added, capture or
   * not. When this one, added just before, is called before the capture listener, so
   * was the router, which is on its way: the step can't be held back from it, and a
   * second one would have it save the scroll position of the page to come as 0.
   */
  const onHeard = (event: PopStateEvent) => {
    heard = event;
  };

  const onPopState = (event: PopStateEvent) => {
    if (replaying) return;
    const to = readWindowLocation();
    if (!to) return;

    const action = classifyPop(to, navigator.store.getSnapshot());
    if (action === "cancel") {
      navigator.cancel(NAVIGATION_REASON.RETURNED);
      return;
    }
    if (action === "ignore") return;

    if (!navigator.holdsHistory()) {
      navigator.depart(to);
      return;
    }

    if (heard === event) {
      navigator.depart(to, { replay: () => {} });
      return;
    }

    event.stopImmediatePropagation();
    const state = event.state as unknown;
    navigator.depart(to, {
      replay: () => {
        replaying = true;
        try {
          win.dispatchEvent(new PopStateEvent("popstate", { state }));
        } finally {
          replaying = false;
        }
      },
    });
  };

  win.addEventListener("popstate", onHeard);
  win.addEventListener("popstate", onPopState, { capture: true });
  return () => {
    win.removeEventListener("popstate", onHeard);
    win.removeEventListener("popstate", onPopState, { capture: true });
  };
}
