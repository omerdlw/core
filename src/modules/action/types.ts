import type { ReactNode } from "react";

import type { ModuleRuntime } from "@/core/kernel";

export type ActionSurface = "dock" | "spotlight";

export type ActionSource = ActionSurface | "shortcut" | "call";

export interface ActionRunContext {
  readonly event?: Event | null;
  readonly source: ActionSource;
}

export type ActionCheck = boolean | (() => boolean);

export interface ActionConfig {
  danger?: boolean;
  description?: string | null;
  enabled?: ActionCheck;
  group?: string | null;
  icon?: ReactNode;
  id: string;
  in?: readonly ActionSurface[];
  keywords?: readonly string[];
  label: string;
  order?: number;
  run: (context: ActionRunContext) => unknown;
  shortcut?: string | readonly string[] | null;
  when?: ActionCheck;
}

export interface Action extends Readonly<ActionConfig> {
  readonly in: readonly ActionSurface[];
  readonly with: (overrides: Partial<ActionConfig>) => Action;
}

export interface ActionEntry {
  readonly danger: boolean;
  readonly description: string | null;
  readonly group: string | null;
  readonly icon: ReactNode;
  readonly id: string;
  readonly in: readonly ActionSurface[];
  readonly keywords: readonly string[];
  readonly label: string;
  readonly order: number;
  readonly shortcuts: readonly string[];
  readonly isEnabled: () => boolean;
  readonly isVisible: () => boolean;
  readonly run: (context: ActionRunContext) => unknown;
}

export interface ActionState {
  readonly entries: readonly ActionEntry[];
}

export interface ActionActions {
  readonly register: (entries: readonly ActionEntry[]) => () => void;
  readonly run: (
    id: string,
    context?: Partial<ActionRunContext>,
  ) => Promise<boolean>;
}

export type ActionRuntime = ModuleRuntime<ActionState, ActionActions>;
