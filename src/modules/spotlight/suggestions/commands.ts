import type { ActionEntry } from "@/modules/action";

import { foldQuery } from "../sentence/text";
import type { ActionSuggestion, SentenceSuggestion } from "../types";
import { groupSuggestions } from "./groups";

const MOST = 6;

const MOST_NEAR = 2;

const NEAR_MIN = 2;

export interface ActionMatches {
  exact: readonly ActionEntry[];
  near: readonly ActionEntry[];
}

const startsWord = (text: string, query: string) =>
  ` ${text}`.includes(` ${query}`);

export function matchActions(
  entries: readonly ActionEntry[],
  query: string,
): ActionMatches {
  const typed = foldQuery(query);
  const exact: ActionEntry[] = [];
  const near: ActionEntry[] = [];
  if (!typed) return { exact, near };
  for (const entry of entries) {
    if (!entry.isEnabled()) continue;
    const names = [entry.label, ...entry.keywords].map(foldQuery);
    if (names.includes(typed)) exact.push(entry);
    else if (
      typed.length >= NEAR_MIN &&
      names.some((name) => startsWord(name, typed))
    )
      near.push(entry);
  }
  return { exact, near };
}

export const toActionSuggestion = (action: ActionEntry): ActionSuggestion => ({
  action,
  key: `action:${action.id}`,
});

export function withActions(
  sentences: readonly SentenceSuggestion[],
  { exact, near }: ActionMatches,
): (ActionSuggestion | SentenceSuggestion)[] {
  const last = near.slice(0, sentences.length > 0 ? MOST_NEAR : MOST);
  const kept = groupSuggestions(sentences)
    .slice(0, Math.max(MOST - exact.length - last.length, 0))
    .flatMap(({ items }) =>
      items.map(({ suggestion }) => suggestion as SentenceSuggestion),
    );
  return [
    ...exact.map(toActionSuggestion),
    ...kept,
    ...last.map(toActionSuggestion),
  ];
}
