"use client";

import { type Dispatch, useEffect, useReducer, useState } from "react";

import { normalizePath } from "@/foundation/utils";

import {
  DOCK_CONTINUITY_EVENTS,
  DOCK_CONTINUITY_MAX_ENTRIES,
} from "../constants";
import type {
  DockContinuityAction,
  DockContinuityEntry,
  DockContinuityRememberOptions,
  DockContinuityState,
} from "../types";

const FOCUS_KEY_ATTRIBUTE = "data-dock-focus-key";

function normalizeContinuitySnapshot(
  snapshot: unknown,
): Record<string, unknown> {
  if (
    snapshot == null ||
    typeof snapshot !== "object" ||
    Array.isArray(snapshot)
  )
    return {};
  return { ...snapshot };
}

function createDockContinuityState(): DockContinuityState {
  return { entries: [] };
}

function createDockContinuityEntry({
  focusKey = null,
  pathname = "",
  scrollY = 0,
  snapshot = null,
  updatedAt = Date.now(),
}: {
  focusKey?: string | null;
  pathname?: string;
  scrollY?: number;
  snapshot?: unknown;
  updatedAt?: number;
} = {}): DockContinuityEntry | null {
  const path = normalizePath(pathname || "");
  if (!path) return null;

  const numericScrollY = Number(scrollY);
  return {
    focusKey: typeof focusKey === "string" && focusKey ? focusKey : null,
    path,
    scrollY: Number.isFinite(numericScrollY) ? Math.max(0, numericScrollY) : 0,
    snapshot: normalizeContinuitySnapshot(snapshot),
    updatedAt: Number.isFinite(Number(updatedAt))
      ? Number(updatedAt)
      : Date.now(),
  };
}

function clearContinuity(
  currentState: DockContinuityState,
): DockContinuityState {
  return currentState.entries.length
    ? createDockContinuityState()
    : currentState;
}

function removeContinuityEntry(
  currentState: DockContinuityState,
  action: DockContinuityAction,
): DockContinuityState {
  const path = normalizePath(action.path || "");
  const entries = currentState.entries.filter((entry) => entry.path !== path);
  return entries.length === currentState.entries.length
    ? currentState
    : { ...currentState, entries };
}

function recordContinuityEntry(
  currentState: DockContinuityState,
  action: DockContinuityAction,
): DockContinuityState {
  const recordedEntry = action.entry;
  if (!recordedEntry?.path) return currentState;

  const maxEntries = Math.max(
    1,
    Number(action.maxEntries) || DOCK_CONTINUITY_MAX_ENTRIES,
  );

  const nextEntries = currentState.entries.filter(
    (entry) => entry.path !== recordedEntry.path,
  );
  nextEntries.push(recordedEntry);
  if (nextEntries.length > maxEntries)
    nextEntries.splice(0, nextEntries.length - maxEntries);

  return { ...currentState, entries: nextEntries };
}

function dockContinuityReducer(
  state: DockContinuityState | null | undefined,
  action: DockContinuityAction | null | undefined,
): DockContinuityState {
  const currentState = state || createDockContinuityState();

  switch (action?.type) {
    case DOCK_CONTINUITY_EVENTS.CLEAR:
      return clearContinuity(currentState);
    case DOCK_CONTINUITY_EVENTS.REMOVE:
      return removeContinuityEntry(currentState, action);
    case DOCK_CONTINUITY_EVENTS.RECORD:
      return recordContinuityEntry(currentState, action);
    default:
      return currentState;
  }
}

function resolveDockContinuityEntry(
  state: DockContinuityState | null | undefined,
  pathname: string,
): DockContinuityEntry | null {
  const path = normalizePath(pathname || "");
  return state?.entries?.find((entry) => entry.path === path) || null;
}

function createContinuityActions(
  dispatch: Dispatch<DockContinuityAction>,
  initial: { maxEntries: number; state: DockContinuityState },
) {
  let { maxEntries, state } = initial;

  const actions = {
    clear: () => dispatch({ type: DOCK_CONTINUITY_EVENTS.CLEAR }),
    get: (pathname: string) => resolveDockContinuityEntry(state, pathname),
    remember: (
      pathname: string,
      options: DockContinuityRememberOptions = {},
    ) => {
      const entry = createDockContinuityEntry({
        pathname,
        scrollY:
          options.scrollY ??
          (typeof window === "undefined" ? 0 : window.scrollY),
        ...options,
      });
      if (!entry) return null;
      dispatch({
        entry,
        maxEntries,
        type: DOCK_CONTINUITY_EVENTS.RECORD,
      });
      return entry;
    },
    remove: (pathname: string) =>
      dispatch({ path: pathname, type: DOCK_CONTINUITY_EVENTS.REMOVE }),
    restore: (
      pathname: string,
      {
        focusKey = null,
        restoreScroll = true,
      }: { focusKey?: string | null; restoreScroll?: boolean } = {},
    ) => {
      const entry = resolveDockContinuityEntry(state, pathname);
      if (typeof window === "undefined") return entry;

      restoreContinuityView(entry, focusKey, restoreScroll);

      return entry;
    },
  };

  return {
    actions,
    sync: (next: { maxEntries: number; state: DockContinuityState }) => {
      ({ maxEntries, state } = next);
    },
  };
}

export type DockContinuityActions = ReturnType<
  typeof createContinuityActions
>["actions"];

export function useDockContinuity({
  maxEntries = DOCK_CONTINUITY_MAX_ENTRIES,
}: {
  maxEntries?: number;
} = {}) {
  const [state, dispatch] = useReducer(
    dockContinuityReducer,
    undefined,
    createDockContinuityState,
  );
  const [{ actions, sync }] = useState(() =>
    createContinuityActions(dispatch, { maxEntries, state }),
  );

  useEffect(() => {
    sync({ maxEntries, state });
  }, [maxEntries, state, sync]);

  return {
    actions,
    entries: state.entries,
  };
}

function escapeFocusKey(key: string) {
  return typeof CSS !== "undefined" && CSS.escape
    ? CSS.escape(key)
    : key.replace(/"/g, '\\"');
}

function restoreContinuityView(
  entry: DockContinuityEntry | null,
  focusKey: string | null,
  restoreScroll: boolean,
) {
  const targetFocusKey = focusKey || entry?.focusKey;

  requestAnimationFrame(() => {
    if (restoreScroll && entry)
      window.scrollTo({ top: entry.scrollY, behavior: "auto" });

    if (!targetFocusKey || typeof document === "undefined") return;

    const target = document.querySelector<HTMLElement>(
      `[${FOCUS_KEY_ATTRIBUTE}="${escapeFocusKey(targetFocusKey)}"]`,
    );

    if (!target || typeof target.focus !== "function") return;
    try {
      target.focus({ preventScroll: true });
    } catch {
      target.focus();
    }
  });
}
