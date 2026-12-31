"use client";

import {
  type KeyboardEvent,
  useEffect,
  useEffectEvent,
  useId,
  useRef,
  useState,
} from "react";

import { report } from "@/foundation/utils";
import { useActionEntries, useRunAction } from "@/modules/action";
import { useStore } from "@/react/hooks";

import { type BoxIntent, nextIntent } from "../box/keys";
import type { SpotlightRun, SpotlightState } from "../controller";
import { useSpotlightController } from "../hooks";
import { getLocalChoices, narrow, toDayValue } from "../sentence/choices";
import { getLocale } from "../sentence/dates";
import { describeSentence, foldQuery, restOf } from "../sentence/text";
import {
  matchActions,
  toActionSuggestion,
  withActions,
} from "../suggestions/commands";
import { groupSuggestions } from "../suggestions/groups";
import { completionOf, readQuery, suggest } from "../suggestions/suggest";
import type {
  Sentence,
  SentenceValue,
  SpotlightPanelProps,
  SpotlightSuggestion,
} from "../types";

const TYPING_MS = 200;
const NONE: readonly never[] = [];

interface Lookup<T> {
  found: T | null;
  hasFailed: boolean;
  isPending: boolean;
}

interface Answer<T> {
  found: T | null;
  key: string;
  scope: string;
}

function useLookup<T>({
  key,
  load,
  scope,
  wait,
}: {
  key: string | null;
  load: (signal: AbortSignal) => Promise<T> | T;
  scope: string;
  wait: number;
}): Lookup<T> {
  const [answer, setAnswer] = useState<Answer<T> | null>(null);
  const read = useEffectEvent(async (signal: AbortSignal) => load(signal));

  useEffect(() => {
    if (key === null) return;
    const controller = new AbortController();
    const { signal } = controller;
    const settle = (found: T | null) => {
      if (!signal.aborted) setAnswer({ found, key, scope });
    };
    const timer = setTimeout(() => {
      read(signal).then(settle, (error: unknown) => {
        if (!signal.aborted) report("Spotlight lookup", error);
        settle(null);
      });
    }, wait);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [key, scope, wait]);

  const known = answer?.scope === scope && key !== null ? answer : null;
  const isCurrent = known?.key === key;
  return {
    found: known?.found ?? null,
    hasFailed: isCurrent && known !== null && known.found === null,
    isPending: key !== null && !isCurrent,
  };
}

function getRecent({ entries, sentences }: SpotlightState) {
  for (const { sentenceId, status, values } of [...entries].reverse()) {
    const sentence = sentences.find(({ id }) => id === sentenceId);
    const [value] = sentence?.subject
      ? (values[sentence.subject.blank] ?? [])
      : [];
    if (value && status !== "failed") return { sentenceId, value };
  }
  return null;
}

function getFavored({ entries }: SpotlightState): string[] {
  const used = new Map<string, number>();
  for (const { sentenceId, status } of entries)
    if (status !== "failed")
      used.set(sentenceId, (used.get(sentenceId) ?? 0) + 1);
  return [...used].sort(([, a], [, b]) => b - a).map(([id]) => id);
}

function useSuggestions(state: SpotlightState) {
  const { find } = useSpotlightController().actions;
  const entries = useActionEntries("spotlight");
  const { about, box, leadsWithRecent, owner, sentences } = state;
  const isFree = box.sentenceId === null;
  const { matches, rest } = readQuery(box.query, sentences);
  const hasVerb = matches.length > 0 && rest !== box.query.trim();
  const whole = foldQuery(box.query);
  const lookup = useLookup({
    key: isFree && whole ? whole : null,
    load: async (signal) => {
      const [subjects, named] = await Promise.all([
        rest ? find(rest, signal) : NONE,
        hasVerb || !rest ? find(box.query.trim(), signal) : NONE,
      ]);
      return { named, subjects };
    },
    scope: `free:${owner}`,
    wait: TYPING_MS,
  });

  const recent = getRecent(state);
  const pair = [about, recent?.value ?? null];
  const [first, second] = leadsWithRecent ? [pair[1], pair[0]] : pair;
  const isSame = recent?.value.key === (first ?? second)?.key;
  const last = whole || !isSame ? null : recent?.sentenceId;
  const ordered = last
    ? [
        ...sentences.filter(({ id }) => id !== last),
        ...sentences.filter(({ id }) => id === last),
      ]
    : sentences;
  const { isFallback, suggestions } = suggest({
    about: first,
    favored: getFavored(state),
    named: lookup.found?.named,
    query: box.query,
    recent: second,
    sentences: ordered,
    subjects: lookup.found?.subjects ?? NONE,
  });
  const commands = matchActions(entries, box.query);
  const hasActions = commands.exact.length + commands.near.length > 0;
  const told =
    isFallback && (hasActions || lookup.isPending) ? NONE : suggestions;
  let shown: readonly SpotlightSuggestion[] = withActions(told, commands);
  if (!whole && sentences.length === 0) shown = entries.map(toActionSuggestion);
  return {
    hasEntries: entries.length > 0,
    isFallback: isFallback && !hasActions,
    lookup,
    suggestions: isFree ? shown : NONE,
  };
}

function useChoices(
  { box, labels, owner }: SpotlightState,
  sentence: Sentence | null,
) {
  const blank = sentence && box.active ? sentence.blanks[box.active] : null;
  const { values } = box;
  const isSearch = blank?.type === "search";
  const isOpen = isSearch || blank?.type === "choice";
  const others = Object.entries(values).filter(([name]) => name !== box.active);
  const scope = `${owner}:${sentence?.id}:${box.active}:${JSON.stringify(others)}`;
  const text = foldQuery(box.text);
  const lookup = useLookup<readonly SentenceValue[]>({
    key: isOpen ? (isSearch ? text : "") : null,
    load: (signal) => {
      if (blank?.type === "search")
        return blank.find(box.text.trim(), { signal, values });
      return blank?.type === "choice"
        ? blank.options({ signal, values })
        : NONE;
    },
    scope,
    wait: isSearch && text ? TYPING_MS : 0,
  });
  const found = lookup.found ?? NONE;
  const choices = !blank
    ? NONE
    : isSearch
      ? found
      : blank.type === "choice"
        ? narrow(found, box.text)
        : getLocalChoices(blank, box.text, labels, new Date(), getLocale());
  return { blank, choices, lookup };
}

export type SpotlightPanelModel = ReturnType<typeof usePanel>;

export function usePanel({ close, minimize, sheet }: SpotlightPanelProps) {
  const { actions, store } = useSpotlightController();
  const state = useStore(store);
  const { box, entries, isReady, labels, problem } = state;
  const inputRef = useRef<HTMLInputElement | null>(null);
  const id = useId();
  const isWaiting = useRef(false);
  const isPointing = useRef(false);

  const sentence = actions.findSentence(box.sentenceId);
  const runAction = useRunAction();
  const {
    hasEntries,
    isFallback,
    lookup: free,
    suggestions,
  } = useSuggestions(state);
  const { blank, choices, lookup: own } = useChoices(state, sentence);
  const lookup = sentence ? own : free;
  const count = sentence ? choices.length : suggestions.length;
  const highlighted = Math.min(box.highlighted, count - 1);

  const suggested = suggestions[highlighted] as SpotlightSuggestion | undefined;
  const chosen = choices[highlighted] as SentenceValue | undefined;
  const typed = sentence ? box.text : box.query;
  const completes = blank?.type === "search" || blank?.type === "choice";
  let completion = "";
  if (!sentence)
    completion = suggested ? completionOf(box.query, suggested) : "";
  else if (completes && chosen) completion = restOf(box.text, chosen.label);

  const groups = sentence ? NONE : groupSuggestions(suggestions);

  const focus = () => inputRef.current?.focus({ preventScroll: true });

  const type = (text: string) => {
    isWaiting.current = false;
    actions.send({ sentence, text, type: "type" });
  };

  const take = (suggestion: SpotlightSuggestion) => {
    isWaiting.current = false;
    if ("action" in suggestion) {
      const { action } = suggestion;
      if (!action.isEnabled()) return;
      actions.send({ type: "reset" });
      ((entries.length > 0 && minimize) || close)?.();
      void runAction(action.id, { source: "spotlight" });
      return;
    }
    actions.send({ suggestion, type: "take" });
    focus();
  };

  const pick = (value: SentenceValue) => {
    isWaiting.current = false;
    if (sentence) actions.send({ sentence, type: "pick", value });
    focus();
  };

  const go = (name: string | null) => {
    isWaiting.current = false;
    if (sentence) actions.send({ blank: name, sentence, type: "go" });
    focus();
  };

  const toggle = (name: string, value: SentenceValue) => {
    if (!sentence) return;
    isWaiting.current = false;
    actions.send({ blank: name, sentence, type: "go" });
    actions.send({ sentence, type: "pick", value });
    focus();
  };

  const leave = (outcome: SpotlightRun) => {
    if (outcome === "left") (minimize ?? close)?.();
  };

  const run = async () => {
    focus();
    leave(await actions.run());
  };

  const retry = async (entryId: string) => {
    focus();
    leave(await actions.retry(entryId));
  };

  const point = (index: number) => {
    if (index === highlighted && box.cursor === null) return;
    isPointing.current = true;
    actions.send({ index, type: "point" });
  };

  const day = (key: string | null) => actions.send({ key, type: "day" });

  const undoLast = () => {
    const last = [...entries]
      .reverse()
      .find(
        (entry) =>
          entry.status === "done" &&
          entry.undo !== undefined &&
          actions.findSentence(entry.sentenceId)?.undo,
      );
    if (last) void actions.undo(last.id);
    return Boolean(last);
  };

  const pickHighlighted = () => {
    if (sentence && box.cursor) pick(toDayValue(box.cursor, getLocale()));
    else if (chosen) pick(chosen);
    else if (suggested) take(suggested);
  };

  const pickWaited = useEffectEvent(pickHighlighted);
  const isSettled = !lookup.isPending;
  useEffect(() => {
    if (!isSettled || !isWaiting.current) return;
    isWaiting.current = false;
    pickWaited();
  }, [isSettled]);

  const follow = (intent: BoxIntent) => {
    switch (intent.type) {
      case "move":
        return actions.send({
          by: intent.by,
          count,
          stops: blank?.type === "stars",
          type: "move",
        });
      case "to":
        return actions.send({ index: intent.index, type: "to" });
      case "day":
        return day(intent.key);
      case "pick":
        return pickHighlighted();
      case "complete":
        return type(typed + completion);
      case "go":
        return go(intent.blank);
      case "clear":
        return sentence && actions.send({ sentence, type: "clear" });
      case "release":
        return actions.send({ type: "release" });
      case "close":
        return go(null);
      case "run":
        return void run();
      case "away":
        return undefined;
    }
  };

  const onKeyDown = (event: KeyboardEvent<HTMLInputElement>) => {
    isPointing.current = false;
    const isUndo =
      (event.metaKey || event.ctrlKey) &&
      !event.shiftKey &&
      event.key.toLowerCase() === "z";
    if (isUndo && !typed) {
      if (!event.repeat && undoLast()) event.preventDefault();
      return;
    }
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    const isComposing =
      event.nativeEvent.isComposing || event.nativeEvent.keyCode === 229;
    const picksTyped =
      event.key === "Enter" ||
      (event.key === "Tab" && !event.shiftKey && !completion && blank !== null);
    if (
      picksTyped &&
      !isComposing &&
      lookup.isPending &&
      !box.hasMoved &&
      typed.trim()
    ) {
      event.preventDefault();
      if (!event.repeat) isWaiting.current = true;
      return;
    }
    isWaiting.current = false;
    const intent = nextIntent(
      { ...box, highlighted },
      { isComposing, isShift: event.shiftKey, key: event.key },
      {
        caret: event.currentTarget.selectionStart,
        completion,
        count,
        groups,
        sentence,
      },
    );
    if (!intent || intent.type === "away") return;
    event.preventDefault();
    event.stopPropagation();
    if (event.repeat && (intent.type === "pick" || intent.type === "run"))
      return;
    follow(intent);
  };

  const said = sentence ? describeSentence(sentence, box.values) : "";
  const isTyping = typed.trim() !== "";
  let spoken = said;
  if (problem) spoken = problem;
  else if (blank && !lookup.isPending)
    spoken = `${said}. ${labels.choices(blank.label, count)}`;
  else if (!sentence && isTyping && !lookup.isPending)
    spoken = isFallback
      ? labels.fallback
      : labels.choices(labels.suggestions, count);

  let note: string | null = null;
  if (lookup.isPending && count === 0) note = labels.searching;
  else if (lookup.hasFailed) note = labels.failed;
  else if (!sentence && isFallback && isTyping)
    note = count > 0 ? labels.fallback : labels.noChoices;
  else if (
    count === 0 &&
    blank &&
    blank.type !== "text" &&
    (blank.type !== "search" || box.text.trim())
  )
    note = labels.noChoices;

  return {
    blank,
    box,
    choices,
    completion,
    day,
    entries,
    findSentence: actions.findSentence,
    go,
    groups,
    highlighted,
    id,
    inputRef,
    isEmpty: !isReady || (state.sentences.length === 0 && !hasEntries),
    isPointing,
    labels,
    note,
    onKeyDown,
    pick,
    point,
    problem,
    remove: toggle,
    retry,
    run,
    sentence,
    sheet,
    spoken,
    suggestions,
    take,
    toggle,
    type,
    typed,
    undo: actions.undo,
  };
}
