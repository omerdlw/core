"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import type { NavigationTrip } from "@/core/navigator";
import { isSamePathname, pathOf } from "@/core/navigator";
import { report } from "@/foundation/utils";
import {
  useArrival,
  useNavigationState,
  useOptionalNavigation,
} from "@/modules/navigation";
import { usePathname } from "@/react/router";
import { useMotionTokens } from "@/react/theme";

import type {
  Scene,
  SceneBox,
  SceneContext,
  SceneDelta,
  SceneHandoff,
  SceneOptions,
  ScenePlayback,
  SceneSettings,
  SceneStep,
} from "./types";

const STOPPERS = ["revert", "cancel", "kill", "stop"] as const;
const SHARED_ATTRIBUTE = "data-scene-shared";
const PART_ATTRIBUTE = "data-scene-part";
const SETTINGS_KEY = Symbol.for("@omerdlw/core/scene/settings");
export const SCENE_PHASE = Object.freeze({
  ENTERED: "entered",
  ENTERING: "entering",
  EXITED: "exited",
  EXITING: "exiting",
});
const PHASE_ATTRIBUTE = "scenePhase";
const NO_PARTS: readonly never[] = Object.freeze([]);

function stop(target: unknown): void {
  if (!target || typeof target !== "object") return;
  for (const name of STOPPERS) {
    const method = (target as Record<string, unknown>)[name];
    if (typeof method === "function") {
      (method as () => void).call(target);
      return;
    }
  }
}

function isThenable(value: unknown): value is PromiseLike<unknown> {
  return (
    (typeof value === "object" || typeof value === "function") &&
    value !== null &&
    typeof (value as { then?: unknown }).then === "function"
  );
}

function settle(playback: ScenePlayback): Promise<unknown> {
  if (!playback) return Promise.resolve();
  if (Array.isArray(playback)) {
    return Promise.all(playback.map((item: ScenePlayback) => settle(item)));
  }
  if (isThenable(playback)) {
    return new Promise((resolve) => {
      playback.then(resolve, resolve);
    });
  }
  const finished = (playback as { finished?: unknown }).finished;
  if (isThenable(finished)) {
    return new Promise((resolve) => {
      finished.then(resolve, resolve);
    });
  }
  return Promise.resolve();
}

function stopAll(playback: ScenePlayback): void {
  if (!playback) return;
  if (Array.isArray(playback)) {
    for (const item of playback as ScenePlayback[]) stopAll(item);
    return;
  }
  stop(playback);
}

export function play(
  playback: ScenePlayback,
  signal: AbortSignal,
): Promise<unknown> {
  if (signal.aborted) {
    stopAll(playback);
    return Promise.resolve();
  }
  const onAbort = () => stopAll(playback);
  signal.addEventListener("abort", onAbort, { once: true });
  return settle(playback).finally(() => {
    signal.removeEventListener("abort", onAbort);
  });
}

function selectorFor(attribute: string, value: string): string {
  return `[${attribute}=${JSON.stringify(value)}]`;
}

function boxOf(element: Element): SceneBox {
  const rect = element.getBoundingClientRect();
  return { height: rect.height, width: rect.width, x: rect.left, y: rect.top };
}

function measureShared(
  document: Document,
  from: string,
): SceneHandoff | undefined {
  const boxes: Record<string, SceneBox> = {};
  for (const element of document.querySelectorAll(`[${SHARED_ATTRIBUTE}]`)) {
    const key = element.getAttribute(SHARED_ATTRIBUTE);
    if (key) boxes[key] = boxOf(element);
  }
  return Object.keys(boxes).length > 0 ? { boxes, from } : undefined;
}

export function deltaBetween(from: SceneBox, to: SceneBox): SceneDelta {
  return {
    scaleX: to.width > 0 ? from.width / to.width : 1,
    scaleY: to.height > 0 ? from.height / to.height : 1,
    x: from.x - to.x,
    y: from.y - to.y,
  };
}

type GlobalWithSettings = typeof globalThis & {
  [SETTINGS_KEY]?: Readonly<SceneSettings>;
};

const globalScope = globalThis as GlobalWithSettings;

export function getSceneSettings(): Readonly<SceneSettings> {
  return (globalScope[SETTINGS_KEY] ??= Object.freeze({
    enter: null,
    exit: null,
  }));
}

export function configureScene(input: Partial<SceneSettings>): () => void {
  const previous = getSceneSettings();
  const next = Object.freeze({
    enter: input.enter === undefined ? previous.enter : input.enter,
    exit: input.exit === undefined ? previous.exit : input.exit,
  });
  globalScope[SETTINGS_KEY] = next;
  return () => {
    if (globalScope[SETTINGS_KEY] === next)
      globalScope[SETTINGS_KEY] = previous;
  };
}

function leavesPage(trip: NavigationTrip): boolean {
  return !isSamePathname(pathOf(trip.to), pathOf(trip.from));
}

function createSceneContext<P extends string>(
  root: HTMLElement,
  order: readonly P[],
  signal: AbortSignal,
  trip: NavigationTrip | null,
): SceneContext<P> {
  const boxes = trip?.payload.scene?.boxes ?? null;
  const shared = (key: string) =>
    root.querySelector<HTMLElement>(selectorFor(SHARED_ATTRIBUTE, key));
  return {
    delta(key, element) {
      const from = boxes?.[key];
      const target = element ?? shared(key);
      return from && target ? deltaBetween(from, boxOf(target)) : null;
    },
    from: (key) => boxes?.[key] ?? null,
    order,
    part: (name) =>
      root.querySelector<HTMLElement>(selectorFor(PART_ATTRIBUTE, name)),
    parts: (name) =>
      Array.from(
        root.querySelectorAll<HTMLElement>(selectorFor(PART_ATTRIBUTE, name)),
      ),
    root,
    shared,
    signal,
    trip,
  };
}

interface Running {
  readonly done: Promise<unknown>;
  readonly playback: ScenePlayback;
}

function run<P extends string>(
  step: SceneStep<P>,
  context: SceneContext<P>,
): Running {
  let playback: ScenePlayback;
  try {
    playback = step(context);
  } catch (error) {
    report("Scene step", error);
    return { done: Promise.resolve(), playback: undefined };
  }
  return { done: play(playback, context.signal), playback };
}

function markPhase(root: HTMLElement, phase: string): void {
  root.dataset[PHASE_ATTRIBUTE] = phase;
}

function linkedController(parent?: AbortSignal): AbortController {
  const controller = new AbortController();
  if (parent?.aborted) controller.abort(parent.reason);
  else
    parent?.addEventListener("abort", () => controller.abort(parent.reason), {
      once: true,
    });
  return controller;
}

export function useScene<P extends string = string>(
  options: SceneOptions<P> = {},
): Scene<P> {
  const settings = getSceneSettings();
  const enter =
    options.enter === undefined
      ? (settings.enter as SceneStep<P> | null)
      : options.enter;
  const exit =
    options.exit === undefined
      ? (settings.exit as SceneStep<P> | null)
      : options.exit;
  const order = options.parts ?? NO_PARTS;
  const exitOn = options.exitOn ?? leavesPage;
  const { reduced } = useMotionTokens();
  const still = reduced || options.disabled === true;
  const navigation = useOptionalNavigation();
  const pathname = usePathname();
  const arrival = useArrival();
  const [root, setRoot] = useState<HTMLElement | null>(null);
  const entering = useRef<AbortController | null>(null);
  const exiting = useRef<AbortController | null>(null);
  const exited = useRef<{ playback: ScenePlayback; trip: number } | null>(null);
  const activeTrip = useNavigationState((state) => state.active?.id ?? null);

  const restore = useEffectEvent(() => {
    const left = exited.current;
    exited.current = null;
    if (left) stopAll(left.playback);
  });

  const startEnter = useEffectEvent((element: HTMLElement) => {
    restore();
    if (still || !enter) {
      markPhase(element, SCENE_PHASE.ENTERED);
      return;
    }
    const controller = new AbortController();
    entering.current = controller;
    markPhase(element, SCENE_PHASE.ENTERING);
    void run(
      enter,
      createSceneContext(element, order, controller.signal, arrival),
    ).done.then(() => {
      if (entering.current === controller) {
        entering.current = null;
        if (!controller.signal.aborted) markPhase(element, SCENE_PHASE.ENTERED);
      }
    });
  });

  useLayoutEffect(() => {
    if (!root) return;
    startEnter(root);
    return () => {
      entering.current?.abort();
      entering.current = null;
    };
  }, [root]);

  const startExit = useEffectEvent((trip: NavigationTrip) => {
    if (!root || !exit || still || !exitOn(trip)) return;
    entering.current?.abort();
    entering.current = null;
    restore();
    const controller = linkedController(trip.signal);
    exiting.current = controller;
    markPhase(root, SCENE_PHASE.EXITING);
    const running = run(
      exit,
      createSceneContext(root, order, controller.signal, trip),
    );
    return running.done.finally(() => {
      if (exiting.current !== controller) return;
      exiting.current = null;
      if (controller.signal.aborted) {
        markPhase(root, SCENE_PHASE.ENTERED);
        return;
      }
      exited.current = { playback: running.playback, trip: trip.id };
      markPhase(root, SCENE_PHASE.EXITED);
    });
  });

  const hasExit = Boolean(exit);
  useEffect(() => {
    if (!hasExit) return;
    return navigation.hold((trip) => startExit(trip));
  }, [hasExit, navigation]);

  const resume = useEffectEvent((active: number | null) => {
    const left = exited.current;
    if (!root || !left || active === left.trip) return;
    startEnter(root);
  });
  useEffect(() => resume(activeTrip), [activeTrip]);

  const measure = useEffectEvent(() =>
    typeof document === "undefined"
      ? undefined
      : measureShared(document, pathname),
  );
  useEffect(() => navigation.provide("scene", () => measure()), [navigation]);

  return {
    part: (name) => ({ [PART_ATTRIBUTE]: name }),
    ref: setRoot,
    shared: (key) => ({ [SHARED_ATTRIBUTE]: key }),
  };
}
