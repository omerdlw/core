import { foldQuery, restOf, startValues } from "../sentence/text";
import type {
  Sentence,
  SentenceSuggestion,
  SentenceValue,
  SpotlightSuggestion,
} from "../types";
import { groupKey } from "./groups";

const MOST = 6;

const MOST_ABOUT_ONE = 4;

const MOST_SUBJECTS = 5;

const PARTIAL_MIN = 2;

export interface SentenceQuery {
  isPartial: boolean;
  matches: readonly Sentence[];
  rest: string;
}

const wordsOf = (sentence: Sentence) => sentence.words.map(foldQuery);

export function readQuery(
  query: string,
  sentences: readonly Sentence[],
): SentenceQuery {
  const typed = query.trim().replace(/\s+/g, " ");
  const folded = foldQuery(query);
  let verb = "";
  for (const word of sentences.flatMap(wordsOf))
    if (
      word.length > verb.length &&
      (folded === word || folded.startsWith(`${word} `))
    )
      verb = word;
  if (verb)
    return {
      isPartial: false,
      matches: sentences.filter((sentence) => wordsOf(sentence).includes(verb)),
      rest: typed.split(" ").slice(verb.split(" ").length).join(" "),
    };

  const matches =
    folded.length < PARTIAL_MIN
      ? []
      : sentences.filter((sentence) =>
          wordsOf(sentence).some((word) => word.startsWith(folded)),
        );
  return { isPartial: matches.length > 0, matches, rest: typed };
}

function suggestion(
  sentence: Sentence,
  subject: SentenceValue | null = null,
  text = "",
): SentenceSuggestion {
  return {
    key: `${sentence.id}:${subject?.key ?? ""}`,
    sentence,
    subject,
    text,
    values: startValues(
      sentence,
      subject && sentence.subject
        ? { [sentence.subject.blank]: [subject] }
        : {},
    ),
  };
}

const takes = (sentence: Sentence, subject: SentenceValue) =>
  sentence.subject?.kinds.includes(subject.kind ?? "") ?? false;

const about = (sentences: readonly Sentence[], subject: SentenceValue) =>
  sentences
    .filter((sentence) => takes(sentence, subject))
    .map((sentence) => suggestion(sentence, subject));

function overSubjects(
  sentences: readonly Sentence[],
  subjects: readonly SentenceValue[],
  isGrouped: boolean,
): { others: SentenceSuggestion[]; top: SentenceSuggestion[] } {
  const found = subjects
    .slice(0, MOST_SUBJECTS)
    .map((subject) => about(sentences, subject))
    .filter((group) => group.length > 0);
  if (isGrouped) return { others: [], top: found.flat() };
  const [top = [], ...others] = found;
  return { others: others.map(([first]) => first), top };
}

const unique = (suggestions: readonly SentenceSuggestion[]) => [
  ...new Map(suggestions.map((one) => [one.key, one])).values(),
];

function group(
  suggestions: readonly SentenceSuggestion[],
  favored: readonly string[],
) {
  const groups = new Map<string, SentenceSuggestion[]>();
  for (const one of unique(suggestions)) {
    const key = groupKey(one);
    const held = groups.get(key);
    if (held) held.push(one);
    else groups.set(key, [one]);
  }
  const rank = ({ sentence }: SentenceSuggestion) => {
    const at = favored.indexOf(sentence.id);
    return at < 0 ? favored.length : at;
  };
  return [...groups.values()]
    .slice(0, MOST)
    .flatMap((items) => [...items].sort((a, b) => rank(a) - rank(b)));
}

function nearness(sentence: Sentence, query: string): number {
  let best = 0;
  for (const typed of foldQuery(query).split(" "))
    for (const word of wordsOf(sentence)) {
      let shared = 0;
      while (shared < typed.length && typed[shared] === word[shared])
        shared += 1;
      best = Math.max(best, shared);
    }
  return best;
}

export function suggest({
  about: page = null,
  favored = [],
  named = [],
  query,
  recent = null,
  sentences,
  subjects,
}: {
  about?: SentenceValue | null;
  favored?: readonly string[];
  named?: readonly SentenceValue[];
  query: string;
  recent?: SentenceValue | null;
  sentences: readonly Sentence[];
  subjects: readonly SentenceValue[];
}): { isFallback: boolean; suggestions: SentenceSuggestion[] } {
  const plain = sentences.filter((sentence) => !sentence.subject);
  const known = [page, recent].find(
    (subject) =>
      subject && sentences.some((sentence) => takes(sentence, subject)),
  );
  const isGrouped = sentences.some((sentence) => sentence.short);
  const answer = (suggestions: readonly SentenceSuggestion[]) => ({
    isFallback: false,
    suggestions: isGrouped
      ? group(suggestions, favored)
      : unique(suggestions).slice(0, MOST),
  });
  const most = isGrouped ? Infinity : MOST_ABOUT_ONE;

  if (!query.trim())
    return answer(
      known
        ? [
            ...about(sentences, known).slice(0, most),
            ...plain.map((sentence) => suggestion(sentence)),
            ...about(sentences, known),
          ]
        : sentences.map((sentence) => suggestion(sentence)),
    );

  const { isPartial, matches, rest } = readQuery(query, sentences);
  const found: SentenceSuggestion[] = [];
  const started = matches.flatMap((sentence) => [
    ...(known && takes(sentence, known) ? [suggestion(sentence, known)] : []),
    suggestion(sentence),
  ]);

  if (matches.length === 0 || isPartial) {
    const { others, top } = overSubjects(sentences, subjects, isGrouped);
    const verbs = started.slice(0, others.length + top.length > 0 ? 2 : MOST);
    found.push(...verbs, ...top.slice(0, most), ...others, ...top.slice(most));
  } else {
    const whole = foldQuery(query);
    const same = named.filter(({ label }) => startsWith(label, whole));
    const { others, top } = overSubjects(sentences, same, isGrouped);
    const names = isGrouped ? top : [...top.slice(0, 1), ...others].slice(0, 2);
    const room = isGrouped ? Infinity : MOST - names.length;
    if (rest) {
      const over = overSubjects(matches, subjects, isGrouped);
      const typed = matches
        .filter((sentence) => !sentence.subject)
        .map((sentence) => suggestion(sentence, null, rest));
      found.push(
        ...[...over.top, ...typed, ...over.others].slice(0, room),
        ...names,
      );
    } else {
      found.push(...started.slice(0, room), ...names);
    }
  }
  if (found.length > 0) return answer(found);

  const near = matches.length > 0 ? matches : sentences;
  return {
    isFallback: true,
    suggestions: [...near]
      .sort((a, b) => nearness(b, query) - nearness(a, query))
      .slice(0, 3)
      .map((sentence) => suggestion(sentence)),
  };
}

const startsWith = (label: string, whole: string) =>
  foldQuery(label).startsWith(whole);

export function completionOf(
  query: string,
  suggestion: SpotlightSuggestion,
): string {
  if ("action" in suggestion) return restOf(query, suggestion.action.label);
  const { sentence, subject } = suggestion;
  const { isPartial, rest } = readQuery(query, [sentence]);
  if (subject) {
    const whole = restOf(query, subject.label);
    if (whole) return whole;
    const trailing = /\s$/.test(query) ? " " : "";
    const afterVerb = rest ? restOf(rest + trailing, subject.label) : "";
    if (afterVerb) return afterVerb;
  }
  if (!isPartial) return "";
  const word = sentence.words.find((one) => restOf(query, one));
  return word ? restOf(query, word) : "";
}
