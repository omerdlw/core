import type { ActionActions, ActionState, ActionSurface } from "./types";

export const ACTION_SURFACE = Object.freeze({
  DOCK: "dock",
  SPOTLIGHT: "spotlight",
} as const satisfies Record<string, ActionSurface>);

export const DEFAULT_SURFACES: readonly ActionSurface[] = Object.freeze([
  ACTION_SURFACE.SPOTLIGHT,
]);

export const EMPTY_ACTION_STATE: ActionState = Object.freeze({
  entries: Object.freeze([]),
});

export const INERT_ACTION_ACTIONS: ActionActions = Object.freeze({
  register: () => () => {},
  run: () => Promise.resolve(false),
});
