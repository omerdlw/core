import type {
  DockHoldAction,
  DockHoldLabels,
  DockHoldOptions,
  DockHoldThing,
} from "../types";
import type { Point, Size } from "./model";

export const KEEP_TARGET = "dock:keep";

const DEFAULT_LIMIT = 7;

export const DEFAULT_LABELS: DockHoldLabels = {
  aim: "Drop it on an action, or on the dock to keep it",
  away: "Out of your hand",
  count: (count) => `${count} in your hand`,
  full: "Your hand is full",
  hand: "In your hand",
  held: "In your hand",
  keep: "Let go to hold it",
  undo: "Undo",
};

export interface DockCarry {
  element: HTMLElement | null;
  focus: HTMLElement | null;
  from: "hand" | "page";
  id: number;
  isLanding: boolean;
  offset: Point;
  size: Size;
  target: string | null;
  thing: DockHoldThing;
  via: "keyboard" | "pointer";
}

export interface DockHoldNotice {
  id: number;
  text: string;
  thing: DockHoldThing;
  undo: (() => void) | null;
}

export interface DockHoldState {
  carry: DockCarry | null;
  done: string | null;
  labels: DockHoldLabels;
  notice: DockHoldNotice | null;
  options: DockHoldOptions | null;
  pending: readonly { action: string; id: number }[];
  things: readonly DockHoldThing[];
}

export function getHoldActions(
  options: DockHoldOptions | null,
  thing: DockHoldThing,
): DockHoldAction[] {
  return (options?.actions ?? []).filter(
    ({ kinds, takes }) => takes === "one" && kinds.includes(thing.kind),
  );
}

export function getHoldLimit(options: DockHoldOptions | null): number {
  return options?.limit ?? DEFAULT_LIMIT;
}

export function getHoldText({
  carry,
  labels,
  notice,
  options,
}: DockHoldState): string | null {
  if (!carry) return notice?.text ?? null;
  if (carry.target === KEEP_TARGET) return labels.keep;
  const action = options?.actions.find(({ id }) => id === carry.target);
  if (!action) return labels.aim;
  return action.refuse?.([carry.thing]) ?? action.hint([carry.thing]);
}
