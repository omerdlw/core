import { getBlankNames, isFilled, missingBlank } from "../sentence/text";
import type {
  Sentence,
  SentenceSuggestion,
  SentenceValue,
  SentenceValues,
} from "../types";

export interface BoxState {
  active: string | null;
  cursor: string | null;
  hasMoved: boolean;
  highlighted: number;
  query: string;
  sentenceId: string | null;
  text: string;
  values: SentenceValues;
}

export type BoxEvent =
  | { blank: string | null; sentence: Sentence; type: "go" }
  | { by: number; count: number; stops?: boolean; type: "move" }
  | { index: number; type: "point" }
  | { index: number; type: "to" }
  | { key: string | null; type: "day" }
  | { sentence: Sentence; type: "clear" }
  | { sentence: Sentence; type: "pick"; value: SentenceValue }
  | { sentence: Sentence | null; text: string; type: "type" }
  | { state: BoxState; type: "restore" }
  | { suggestion: SentenceSuggestion; type: "take" }
  | { type: "release" }
  | { type: "reset" };

export const EMPTY_BOX: BoxState = Object.freeze({
  active: null,
  cursor: null,
  hasMoved: false,
  highlighted: -1,
  query: "",
  sentenceId: null,
  text: "",
  values: Object.freeze({}),
});

export const STAR_COUNT = 10;

const REST = {
  cursor: null,
  hasMoved: false,
  highlighted: 0,
  text: "",
} as const;

function withValue(
  sentence: Sentence,
  values: SentenceValues,
  name: string,
  value: readonly SentenceValue[],
): SentenceValues {
  const next = { ...values };
  if (value.length > 0) next[name] = value;
  else delete next[name];
  let changed = [name];
  while (changed.length > 0) {
    const from = changed;
    changed = Object.entries(sentence.blanks).flatMap(([other, { after }]) =>
      after && from.includes(after) && isFilled(next, other) ? [other] : [],
    );
    for (const other of changed) delete next[other];
  }
  return next;
}

export function starIndex(text: string): number | null {
  const stars = Number(text.trim().replace(",", ".") || Number.NaN);
  const index = stars * 2 - 1;
  return Number.isInteger(index) && index >= 0 && index < STAR_COUNT
    ? index
    : null;
}

function enter(
  state: BoxState,
  sentence: Sentence,
  name: string | null,
): BoxState {
  const type = name === null ? null : sentence.blanks[name].type;
  const held = name === null ? undefined : state.values[name]?.[0];
  return {
    ...state,
    ...REST,
    active: name,
    highlighted:
      type === "stars" ? (starIndex(held?.key ?? "") ?? STAR_COUNT - 1) : 0,
    text: type === "text" ? (held?.label ?? "") : "",
  };
}

function write(state: BoxState, sentence: Sentence, text: string): BoxState {
  const name = state.active;
  const blank = name === null ? null : sentence.blanks[name];
  if (blank?.type === "stars") {
    const index = starIndex(text);
    if (text && index === null) return state;
    return {
      ...state,
      hasMoved: index !== null,
      highlighted: index ?? state.highlighted,
      text,
    };
  }
  if (!name || blank?.type !== "text") return { ...state, ...REST, text };
  const kept = text.slice(0, blank.maxLength);
  const label = kept.trim();
  return {
    ...state,
    ...REST,
    text: kept,
    values: withValue(
      sentence,
      state.values,
      name,
      label ? [{ key: label, label }] : [],
    ),
  };
}

export const reopen = (state: BoxState, sentence: Sentence): BoxState =>
  state.active === null
    ? state
    : write(enter(state, sentence, state.active), sentence, state.text);

export function firstEmpty(
  sentence: Sentence,
  values: SentenceValues,
): string | null {
  return (
    getBlankNames(sentence).find((name) => !isFilled(values, name)) ?? null
  );
}

function pick(
  state: BoxState,
  sentence: Sentence,
  value: SentenceValue,
): BoxState {
  const name = state.active;
  if (!name) return state;
  const blank = sentence.blanks[name];
  const held = state.values[name] ?? [];
  const has = held.some(({ key }) => key === value.key);
  if (blank.type === "search" && blank.many) {
    const next = has
      ? held.filter(({ key }) => key !== value.key)
      : [...held, value];
    return {
      ...state,
      ...REST,
      values: withValue(sentence, state.values, name, next),
    };
  }
  const isOff = blank.type === "switch" && has;
  const values =
    has && !isOff
      ? state.values
      : withValue(sentence, state.values, name, isOff ? [] : [value]);
  return enter({ ...state, values }, sentence, missingBlank(sentence, values));
}

export function boxReducer(state: BoxState, event: BoxEvent): BoxState {
  switch (event.type) {
    case "type": {
      const { sentence, text } = event;
      if (!sentence)
        return {
          ...state,
          ...REST,
          highlighted: text.trim() ? 0 : -1,
          query: text,
        };
      if (state.active) return write(state, sentence, text);
      const name = firstEmpty(sentence, state.values);
      return name ? write(enter(state, sentence, name), sentence, text) : state;
    }
    case "move": {
      if (event.count === 0) return state;
      if (event.stops)
        return {
          ...state,
          hasMoved: true,
          highlighted: Math.min(
            Math.max(state.highlighted + event.by, 0),
            event.count - 1,
          ),
          text: "",
        };
      const at =
        state.highlighted < 0 && event.by < 0
          ? event.count - 1
          : state.highlighted + event.by;
      return {
        ...state,
        cursor: null,
        hasMoved: true,
        highlighted: ((at % event.count) + event.count) % event.count,
      };
    }
    case "point":
      return {
        ...state,
        cursor: null,
        hasMoved: state.hasMoved || state.sentenceId !== null,
        highlighted: event.index,
      };
    case "to":
      return {
        ...state,
        cursor: null,
        hasMoved: true,
        highlighted: event.index,
      };
    case "day":
      return { ...state, cursor: event.key, hasMoved: true };
    case "take": {
      const { sentence, text, values } = event.suggestion;
      const taken = enter(
        { ...state, sentenceId: sentence.id, values },
        sentence,
        missingBlank(sentence, values),
      );
      return text && taken.active ? write(taken, sentence, text) : taken;
    }
    case "pick":
      return pick(state, event.sentence, event.value);
    case "go":
      return enter(state, event.sentence, event.blank);
    case "clear": {
      if (!state.active) return state;
      const held = state.values[state.active] ?? [];
      const values = withValue(
        event.sentence,
        state.values,
        state.active,
        held.slice(0, -1),
      );
      return enter({ ...state, values }, event.sentence, state.active);
    }
    case "release":
      return {
        ...EMPTY_BOX,
        highlighted: state.query.trim() ? 0 : -1,
        query: state.query,
      };
    case "restore":
      return event.state;
    case "reset":
      return EMPTY_BOX;
  }
}
