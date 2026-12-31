import type { SentenceValue, SpotlightSuggestion } from "../types";

export interface GroupItem {
  index: number;
  suggestion: SpotlightSuggestion;
}

export interface SuggestionGroup {
  items: readonly GroupItem[];
  key: string;
  subject: SentenceValue | null;
}

const subjectOf = (suggestion: SpotlightSuggestion) =>
  "action" in suggestion || !suggestion.sentence.short
    ? null
    : suggestion.subject;

export function groupKey(suggestion: SpotlightSuggestion): string {
  const subject = subjectOf(suggestion);
  return subject ? `subject:${subject.key}` : suggestion.key;
}

export function groupSuggestions(
  suggestions: readonly SpotlightSuggestion[],
): SuggestionGroup[] {
  const groups: (SuggestionGroup & { items: GroupItem[] })[] = [];
  suggestions.forEach((suggestion, index) => {
    const key = groupKey(suggestion);
    const last = groups.at(-1);
    if (last?.key === key) last.items.push({ index, suggestion });
    else
      groups.push({
        items: [{ index, suggestion }],
        key,
        subject: subjectOf(suggestion),
      });
  });
  return groups;
}

export const findGroup = (
  groups: readonly SuggestionGroup[],
  index: number,
): number =>
  groups.findIndex(({ items }) => items.some((item) => item.index === index));

const kindOf = (suggestion: SpotlightSuggestion) =>
  "action" in suggestion ? suggestion.action.id : suggestion.sentence.id;

export function stepGroup(
  groups: readonly SuggestionGroup[],
  index: number,
  by: number,
): number {
  if (groups.length === 0) return index;
  const at = findGroup(groups, index);
  const from = at < 0 && by < 0 ? 0 : at;
  const next = groups[(from + by + groups.length) % groups.length];
  const held = groups[at]?.items.find((item) => item.index === index);
  const same =
    held &&
    next.items.find(
      (item) => kindOf(item.suggestion) === kindOf(held.suggestion),
    );
  return (same ?? next.items[0]).index;
}

export function stepItem(
  groups: readonly SuggestionGroup[],
  index: number,
  by: number,
): number | null {
  const items = groups[findGroup(groups, index)]?.items ?? [];
  const at = items.findIndex((item) => item.index === index);
  return items[at + by]?.index ?? null;
}
