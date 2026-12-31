import { defineThemeSpec } from "@/react/theme";

import type {
  SpotlightLabels,
  SpotlightMotion,
  SpotlightThemeSlot,
} from "./types";

export const spotlightTheme = defineThemeSpec<
  SpotlightThemeSlot,
  SpotlightMotion
>("spotlight");

export const SPOTLIGHT_ACTION_ID = "spotlight.open";

export const DEFAULT_SPOTLIGHT_SHORTCUT = "mod+k";

export const HIDDEN = {
  border: 0,
  clip: "rect(0, 0, 0, 0)",
  height: 1,
  margin: -1,
  overflow: "hidden",
  padding: 0,
  position: "absolute",
  whiteSpace: "nowrap",
  width: 1,
} as const;

export const DEFAULT_LABELS: SpotlightLabels = {
  box: "What do you want to do?",
  choices: (label, count) =>
    `${label}, ${count} ${count === 1 ? "choice" : "choices"}`,
  clear: (label) => `Remove ${label}`,
  days: "Pick a day",
  failed: "That didn't work. Please try again",
  fallback: "Nothing fits that. You can do these",
  history: "Done so far",
  interrupted: "The page closed before this finished",
  missing: (label) => `${label} is still empty`,
  nextMonth: "Next month",
  noChoices: "Nothing found",
  placeholder: "What do you want to do?",
  previousMonth: "Previous month",
  retry: "Try again",
  run: "Do it",
  running: "Working on it",
  searching: "Searching",
  stars: (stars) => `${stars} ${stars === 1 ? "star" : "stars"}`,
  suggestions: "Suggestions",
  today: "Today",
  undo: "Undo",
  undone: "Undone",
  undoing: "Undoing",
  yesterday: "Yesterday",
};
