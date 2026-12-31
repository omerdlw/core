import type { ReactNode, RefCallback } from "react";

export interface DockHoldThing {
  key: string;
  kind: string;
  title: string;
  picture?: string | null;
  icon?: string | null;
  data?: Record<string, unknown>;
}

export type DockHoldOutcome =
  | {
      status: "done";
      message: string;
      undo?: () => void | Promise<void>;
    }
  | { status: "handed" }
  | { status: "failed" };

export interface DockHoldAction {
  id: string;
  icon: string;
  doneIcon?: string;
  kinds: readonly string[];
  takes: "one" | "many";
  label: string | ((things: readonly DockHoldThing[]) => string);
  hint: (things: readonly DockHoldThing[]) => string;
  refuse?: (things: readonly DockHoldThing[]) => string | null;
  run: (
    things: readonly DockHoldThing[],
  ) => DockHoldOutcome | Promise<DockHoldOutcome>;
}

export interface DockHoldLabels {
  aim: string;
  away: string;
  count: (count: number) => string;
  full: string;
  hand: string;
  held: string;
  keep: string;
  undo: string;
}

export interface DockHoldOptions {
  actions: readonly DockHoldAction[];
  owner: string | null | undefined;
  labels?: Partial<DockHoldLabels>;
  liftKey?: string;
  limit?: number;
  onLift?: (thing: DockHoldThing) => void;
  render?: (thing: DockHoldThing, place: "carried" | "hand") => ReactNode;
}

export type DockHoldAdded = "already" | "full" | "held" | "off" | "unsafe";

export interface DockHold {
  things: readonly DockHoldThing[];
  hold: (thing: DockHoldThing) => DockHoldAdded;
  release: (keys: readonly string[]) => void;
}

export interface DockHoldable {
  handleRef: RefCallback<HTMLElement>;
  ref: RefCallback<HTMLElement>;
}
