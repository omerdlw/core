import { STAR_COUNT, starIndex } from "../box/box";
import type { SentenceBlank, SentenceValue, SpotlightLabels } from "../types";
import { formatDay, readTypedDay, resolveSentenceDay } from "./dates";
import { fold, foldQuery } from "./text";

export function narrow(
  choices: readonly SentenceValue[],
  text: string,
): readonly SentenceValue[] {
  const wanted = foldQuery(text);
  if (!wanted) return choices;
  const found = choices.filter(({ label }) => fold(label).includes(wanted));
  const first = found.filter(({ label }) => fold(label).startsWith(wanted));
  return [...first, ...found.filter((choice) => !first.includes(choice))];
}

export function toDayValue(key: string, locale: string): SentenceValue {
  return { key, label: formatDay(key, locale) };
}

export const isDayAllowed = (
  blank: SentenceBlank,
  key: string,
  now: Date,
): boolean =>
  blank.type === "date" &&
  (!blank.past || key <= (resolveSentenceDay("today", now) ?? ""));

export function getLocalChoices(
  blank: SentenceBlank,
  text: string,
  labels: SpotlightLabels,
  now: Date,
  locale: string,
): readonly SentenceValue[] {
  if (blank.type === "stars")
    return Array.from({ length: STAR_COUNT }, (_, index) => ({
      key: String((index + 1) / 2),
      label: labels.stars((index + 1) / 2),
    }));
  if (blank.type === "switch") return [{ key: "on", label: blank.label }];
  if (blank.type !== "date") return [];
  const typed = readTypedDay(text, now, locale);
  if (typed)
    return isDayAllowed(blank, typed, now) ? [toDayValue(typed, locale)] : [];
  return narrow(
    [
      { key: "today", label: labels.today },
      { key: "yesterday", label: labels.yesterday },
      ...(blank.none ? [{ key: "none", label: blank.none }] : []),
    ],
    text,
  );
}

export function drawStars(key: string): string {
  const index = starIndex(key);
  if (index === null) return key;
  const halves = index + 1;
  return `${"★".repeat(Math.floor(halves / 2))}${halves % 2 ? "½" : ""}`;
}
