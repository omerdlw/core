"use client";

import type { DockShell, DockShellSize } from "./use-shell";

export const DOCK_SEQUENCE_PHASE = Object.freeze({
  ENTERING: "entering",
  IDLE: "idle",
  LEAVING: "leaving",
  RESIZING: "resizing",
} as const);

export type DockSequencePhase =
  (typeof DOCK_SEQUENCE_PHASE)[keyof typeof DOCK_SEQUENCE_PHASE];

const DEFAULT_ENTER_AT = 0.85;
const GUARD_MS = 900;

export interface DockSequenceState {
  key: string;
  phase: DockSequencePhase;
  leavingKey: string | null;
  isHeaderShown: boolean;
}

export interface DockSceneSequence {
  subscribe: (listener: () => void) => () => void;
  getSnapshot: () => DockSequenceState;
  sync: (key: string, isOn: boolean) => void;
  configure: (options: { enterAt?: number; shell: DockShell }) => void;
  run: () => void;
  move: (size: DockShellSize, holdShrinkUntil: number) => void;
  onLayerLeft: (key: string) => void;
  onLayerShown: (key: string) => void;
  onShellSettled: () => void;
  dispose: () => void;
}

export function getShellProgress(
  from: DockShellSize,
  to: DockShellSize,
  now: DockShellSize,
): number {
  const height = Math.abs(to.height - from.height);
  const width = Math.abs(to.width - from.width);
  if (height < 1 && width < 1) return 1;
  const [start, end, value] =
    height >= width
      ? [from.height, to.height, now.height]
      : [from.width, to.width, now.width];
  return Math.min(1, Math.max(0, (value - start) / (end - start)));
}

export function getNextSequenceState(
  previous: DockSequenceState | null,
  key: string,
): DockSequenceState {
  if (!previous) {
    return {
      isHeaderShown: true,
      key,
      leavingKey: null,
      phase: DOCK_SEQUENCE_PHASE.IDLE,
    };
  }
  const wasShown =
    previous.phase === DOCK_SEQUENCE_PHASE.IDLE ||
    previous.phase === DOCK_SEQUENCE_PHASE.ENTERING;
  return {
    isHeaderShown: false,
    key,
    leavingKey: wasShown ? previous.key : null,
    phase: wasShown
      ? DOCK_SEQUENCE_PHASE.LEAVING
      : DOCK_SEQUENCE_PHASE.RESIZING,
  };
}

export function getSequenceHolds(
  state: DockSequenceState,
  isOn: boolean,
): { heldKey: string | null; headerHeldKey: string | null } {
  if (!isOn) return { headerHeldKey: null, heldKey: null };
  const isHolding =
    state.phase === DOCK_SEQUENCE_PHASE.LEAVING ||
    state.phase === DOCK_SEQUENCE_PHASE.RESIZING;
  return {
    headerHeldKey: state.isHeaderShown ? null : state.key,
    heldKey: isHolding ? state.key : null,
  };
}

export function createDockSceneSequence(initialKey: string): DockSceneSequence {
  let state = getNextSequenceState(null, initialKey);
  let isOn = false;
  let enterAt = DEFAULT_ENTER_AT;
  let shell: DockShell | null = null;
  let pending: { size: DockShellSize; hold: number } | null = null;
  let started: DockSequenceState | null = null;
  let stop: (() => void) | null = null;
  const listeners = new Set<() => void>();

  const notify = () => {
    for (const listener of listeners) listener();
  };

  const halt = () => {
    stop?.();
    stop = null;
  };

  const set = (next: DockSequenceState) => {
    if (next === state) return;
    state = next;
    run();
    notify();
  };

  const advance = (
    key: string,
    from: DockSequencePhase,
    to: DockSequencePhase,
  ) => {
    if (state.key !== key || state.phase !== from) return;
    set({
      ...state,
      isHeaderShown: to === DOCK_SEQUENCE_PHASE.IDLE || state.isHeaderShown,
      phase: to,
    });
  };

  const guard = (from: DockSequencePhase, to: DockSequencePhase) => {
    const { key } = state;
    const timer = setTimeout(() => advance(key, from, to), GUARD_MS);
    return () => clearTimeout(timer);
  };

  const resize = () => {
    if (!shell) return;
    const target = shell;
    const { key } = state;
    const from = { height: target.height.get(), width: target.width.get() };
    const waiting = pending;
    pending = null;
    if (waiting) target.moveTo(waiting.size, waiting.hold);
    const check = () => {
      const to = target.getTarget();
      const now = { height: target.height.get(), width: target.width.get() };
      if (!to || getShellProgress(from, to, now) >= enterAt) {
        advance(
          key,
          DOCK_SEQUENCE_PHASE.RESIZING,
          DOCK_SEQUENCE_PHASE.ENTERING,
        );
      }
    };
    const stopHeight = target.height.on(check);
    const stopWidth = target.width.on(check);
    stop = () => {
      stopHeight();
      stopWidth();
    };
    check();
  };

  function run() {
    if (started === state) return;
    halt();
    started = state;
    if (state.phase === DOCK_SEQUENCE_PHASE.LEAVING) {
      stop = guard(DOCK_SEQUENCE_PHASE.LEAVING, DOCK_SEQUENCE_PHASE.RESIZING);
    } else if (state.phase === DOCK_SEQUENCE_PHASE.RESIZING) {
      resize();
    } else if (state.phase === DOCK_SEQUENCE_PHASE.ENTERING) {
      stop = guard(DOCK_SEQUENCE_PHASE.ENTERING, DOCK_SEQUENCE_PHASE.IDLE);
    }
  }

  return {
    configure: (options) => {
      shell = options.shell;
      enterAt = options.enterAt ?? DEFAULT_ENTER_AT;
    },
    dispose: () => {
      halt();
      listeners.clear();
    },
    getSnapshot: () => state,
    move: (size, hold) => {
      if (isOn && state.phase === DOCK_SEQUENCE_PHASE.LEAVING) {
        pending = { hold, size };
        return;
      }
      shell?.moveTo(size, hold);
    },
    onLayerLeft: (left) => {
      if (left === state.leavingKey) {
        advance(
          state.key,
          DOCK_SEQUENCE_PHASE.LEAVING,
          DOCK_SEQUENCE_PHASE.RESIZING,
        );
      }
    },
    onLayerShown: (shown) => {
      if (shown !== state.key || state.phase === DOCK_SEQUENCE_PHASE.IDLE)
        return;
      set({ ...state, isHeaderShown: true, phase: DOCK_SEQUENCE_PHASE.IDLE });
    },
    onShellSettled: () =>
      advance(
        state.key,
        DOCK_SEQUENCE_PHASE.RESIZING,
        DOCK_SEQUENCE_PHASE.ENTERING,
      ),
    run,
    subscribe: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    sync: (key, on) => {
      isOn = on;
      if (state.key === key) return;
      state = on
        ? getNextSequenceState(state, key)
        : getNextSequenceState(null, key);
    },
  };
}
