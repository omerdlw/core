import type { ReactNode } from "react";

import type { ActionEntry } from "@/modules/action";
import type { LazySurface } from "@/modules/dock";
import type { MotionViews } from "@/react/theme";

export interface SentenceValue {
  data?: Record<string, unknown>;
  detail?: string;
  icon?: string;
  key: string;
  kind?: string;
  label: string;
  picture?: string | null;
}

export type SentenceValues = Readonly<Record<string, readonly SentenceValue[]>>;

export interface SentenceLookup {
  signal: AbortSignal;
  values: SentenceValues;
}

export type SentenceBlank = {
  after?: string;
  initial?: () => readonly SentenceValue[];
  label: string;
  optional?: boolean;
  placeholder: string;
} & (
  | { maxLength: number; type: "text" }
  | { none?: string; past?: boolean; type: "date" }
  | {
      find: (
        query: string,
        lookup: SentenceLookup,
      ) => Promise<readonly SentenceValue[]>;
      many?: boolean;
      type: "search";
    }
  | {
      options: (
        lookup: SentenceLookup,
      ) => readonly SentenceValue[] | Promise<readonly SentenceValue[]>;
      type: "choice";
    }
  | { type: "stars" }
  | { type: "switch" }
);

export type SentenceOutcome =
  | { reason: string; status: "failed" }
  | { result: unknown; status: "done"; undo?: unknown }
  | { status: "left" };

export type SentenceUndone =
  { reason: string; status: "changed" | "failed" } | { status: "undone" };

export interface Sentence {
  blanks: Readonly<Record<string, SentenceBlank>>;
  check?: (values: SentenceValues) => string | null;
  icon: string;
  id: string;
  needsAccount?: boolean;
  render?: (result: unknown) => ReactNode;
  run: (context: {
    id: string;
    values: SentenceValues;
  }) => Promise<SentenceOutcome>;
  short?: string;
  subject?: { blank: string; kinds: readonly string[] };
  text: string;
  undo?: (data: unknown) => Promise<SentenceUndone>;
  words: readonly string[];
}

export type SentencePart =
  | { blank: SentenceBlank; name: string; type: "blank" }
  | { text: string; type: "text" };

export interface SentenceSuggestion {
  key: string;
  sentence: Sentence;
  subject: SentenceValue | null;
  text: string;
  values: SentenceValues;
}

export interface ActionSuggestion {
  action: ActionEntry;
  key: string;
}

export type SpotlightSuggestion = ActionSuggestion | SentenceSuggestion;

export type SentenceStatus =
  "done" | "failed" | "running" | "undoing" | "undone";

export interface SentenceEntry {
  id: string;
  reason?: string;
  result?: unknown;
  sentenceId: string;
  status: SentenceStatus;
  undo?: unknown;
  values: SentenceValues;
}

export interface SpotlightLabels {
  box: string;
  choices: (label: string, count: number) => string;
  clear: (label: string) => string;
  days: string;
  failed: string;
  fallback: string;
  history: string;
  interrupted: string;
  missing: (label: string) => string;
  nextMonth: string;
  noChoices: string;
  placeholder: string;
  previousMonth: string;
  retry: string;
  run: string;
  running: string;
  searching: string;
  stars: (stars: number) => string;
  suggestions: string;
  today: string;
  undo: string;
  undone: string;
  undoing: string;
  yesterday: string;
}

export interface SpotlightOptions {
  about?: SentenceValue | null;
  find?: (
    query: string,
    signal: AbortSignal,
  ) => Promise<readonly SentenceValue[]>;
  labels?: Partial<SpotlightLabels>;
  onSignIn?: () => void;
  owner: string | null | undefined;
  sentences?: readonly Sentence[];
}

export interface SpotlightActionOptions {
  icon?: ReactNode;
  label?: string;
  order?: number;
  shortcut?: string | readonly string[] | null;
  surface: Pick<LazySurface<never>, "open" | "preload" | "shows">;
}

export interface SpotlightBox {
  entries: readonly SentenceEntry[];
  isDrafting: boolean;
  retry: (id: string) => Promise<"left" | "refused" | "started">;
  run: () => Promise<"left" | "refused" | "started">;
  undo: (id: string) => Promise<void>;
}

export type SpotlightThemeSlot =
  | "bar"
  | "calendar"
  | "calendarDay"
  | "calendarGrid"
  | "calendarHeader"
  | "calendarMonth"
  | "calendarStep"
  | "calendarWeekday"
  | "chip"
  | "chipRemove"
  | "chips"
  | "completion"
  | "date"
  | "entries"
  | "entry"
  | "entryAction"
  | "entryBody"
  | "entryFoot"
  | "entryHead"
  | "entryKey"
  | "entryReason"
  | "entryStatus"
  | "group"
  | "groupAction"
  | "groupActions"
  | "groupMeta"
  | "groupText"
  | "groupTitle"
  | "input"
  | "inputBox"
  | "note"
  | "option"
  | "optionBlank"
  | "optionDetail"
  | "optionIcon"
  | "optionLabel"
  | "optionPicture"
  | "optionShortcut"
  | "optionText"
  | "optionValue"
  | "options"
  | "problem"
  | "root"
  | "run"
  | "sentence"
  | "star"
  | "stars"
  | "view"
  | "word";

export interface SpotlightMotion {
  entry: MotionViews;
  view?: MotionViews;
}

export interface SpotlightPanelProps {
  close?: (() => void) | null;
  face?: ReactNode;
  minimize?: (() => void) | null;
  sheet?: ReactNode;
}
