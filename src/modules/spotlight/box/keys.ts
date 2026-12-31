import { isDayAllowed } from "../sentence/choices";
import { resolveSentenceDay, shiftDay, startsWeek } from "../sentence/dates";
import { getBlankNames, isFilled, missingBlank } from "../sentence/text";
import {
  stepGroup,
  stepItem,
  type SuggestionGroup,
} from "../suggestions/groups";
import type { Sentence } from "../types";
import { type BoxState, firstEmpty } from "./box";

export type BoxIntent =
  | { blank: string; type: "go" }
  | { by: number; type: "move" }
  | { index: number; type: "to" }
  | { key: string | null; type: "day" }
  | { type: "away" }
  | { type: "clear" }
  | { type: "close" }
  | { type: "complete" }
  | { type: "pick" }
  | { type: "release" }
  | { type: "run" };

export interface BoxPress {
  isComposing: boolean;
  isShift: boolean;
  key: string;
}

export interface BoxContext {
  caret?: number | null;
  completion: string;
  count: number;
  groups?: readonly SuggestionGroup[];
  now?: Date;
  sentence: Sentence | null;
}

const STEPS: Readonly<Record<string, number>> = { ArrowDown: 1, ArrowUp: -1 };

const STAR_STEPS: Readonly<Record<string, number>> = {
  ArrowDown: -1,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: 1,
};

function onEnter(
  state: BoxState,
  { count, sentence }: BoxContext,
): BoxIntent | null {
  if (!sentence)
    return count > 0 && state.highlighted >= 0 ? { type: "pick" } : null;
  const { active, hasMoved, text, values } = state;
  const missing = missingBlank(sentence, values);
  if (active && sentence.blanks[active].type !== "text") {
    const isUntouched = !hasMoved && !text;
    if (!isUntouched || active === missing)
      return count > 0 ? { type: "pick" } : null;
  }
  if (missing === null) return { type: "run" };
  return missing === active ? null : { blank: missing, type: "go" };
}

function onTab(
  state: BoxState,
  isShift: boolean,
  { completion, count, sentence }: BoxContext,
): BoxIntent | null {
  if (!isShift && completion) return { type: "complete" };
  if (!sentence) return null;
  const { active, hasMoved, text, values } = state;
  const names = getBlankNames(sentence);
  if (isShift) {
    const before = active
      ? names[names.indexOf(active) - 1]
      : names[names.length - 1];
    return before ? { blank: before, type: "go" } : null;
  }
  if (!active) {
    const empty = firstEmpty(sentence, values);
    return empty ? { blank: empty, type: "go" } : null;
  }
  if (
    sentence.blanks[active].type !== "text" &&
    (text || hasMoved) &&
    count > 0
  )
    return { type: "pick" };
  const next = names[names.indexOf(active) + 1];
  return next ? { blank: next, type: "go" } : null;
}

function onSpace(
  { active, hasMoved, text }: BoxState,
  { count, sentence }: BoxContext,
): BoxIntent | null {
  if (count === 0) return null;
  if (hasMoved) return { type: "pick" };
  if (!sentence || !active) return null;
  const { type } = sentence.blanks[active];
  if (type === "stars" || type === "switch") return { type: "pick" };
  return (type === "choice" || type === "date") && !text
    ? { type: "pick" }
    : null;
}

function onBackspace(
  { active, text, values }: BoxState,
  { sentence }: BoxContext,
): BoxIntent | null {
  if (!sentence || text) return null;
  const names = getBlankNames(sentence);
  if (!active) return { blank: names[names.length - 1], type: "go" };
  if (isFilled(values, active)) return { type: "clear" };
  const before = names[names.indexOf(active) - 1];
  return before ? { blank: before, type: "go" } : { type: "release" };
}

const DAY_STEPS: Readonly<Record<string, number>> = {
  ArrowDown: 7,
  ArrowLeft: -1,
  ArrowRight: 1,
  ArrowUp: -7,
};

function onCalendar(
  { active, cursor, text, values }: BoxState,
  key: string,
  { now = new Date(), sentence }: BoxContext,
): BoxIntent | null {
  const blank = sentence && active ? sentence.blanks[active] : null;
  if (blank?.type !== "date" || text) return null;
  if (cursor === null) {
    if (key !== "ArrowRight") return null;
    const held = resolveSentenceDay(values[active!]?.[0]?.key ?? "", now);
    return { key: held ?? resolveSentenceDay("today", now), type: "day" };
  }
  const by = DAY_STEPS[key];
  if (!by) return null;
  if (key === "ArrowLeft" && startsWeek(cursor))
    return { key: null, type: "day" };
  const next = shiftDay(cursor, by);
  return {
    key: isDayAllowed(blank, next, now) ? next : cursor,
    type: "day",
  };
}

function onSuggestions(
  { highlighted, query }: BoxState,
  { isShift, key }: BoxPress,
  { caret, groups = [], sentence }: BoxContext,
): BoxIntent | null {
  if (sentence || groups.length === 0 || isShift) return null;
  if (STEPS[key])
    return { index: stepGroup(groups, highlighted, STEPS[key]), type: "to" };
  if (key !== "ArrowLeft" && key !== "ArrowRight") return null;
  if ((caret ?? query.length) < query.length) return null;
  const index = stepItem(groups, highlighted, key === "ArrowRight" ? 1 : -1);
  return index === null ? null : { index, type: "to" };
}

export function nextIntent(
  state: BoxState,
  press: BoxPress,
  context: BoxContext,
): BoxIntent | null {
  const { isComposing, isShift, key } = press;
  if (isComposing) return null;
  const aimed =
    onCalendar(state, key, context) ?? onSuggestions(state, press, context);
  if (aimed) return aimed;
  const isStars =
    state.active !== null &&
    context.sentence?.blanks[state.active].type === "stars";
  const by = (isStars ? STAR_STEPS : STEPS)[key];
  if (by) return context.count > 0 ? { by, type: "move" } : null;
  switch (key) {
    case "Enter":
      return onEnter(state, context);
    case "Tab":
      return onTab(state, isShift, context);
    case " ":
      return onSpace(state, context);
    case "Backspace":
      return onBackspace(state, context);
    case "Escape":
      return { type: state.active ? "close" : "away" };
    default:
      return null;
  }
}
