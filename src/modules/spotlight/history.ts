import { isPlainObject, isStorable, report } from "@/foundation/utils";

import { type BoxState, EMPTY_BOX, reopen } from "./box/box";
import type {
  Sentence,
  SentenceEntry,
  SentenceStatus,
  SentenceValue,
  SentenceValues,
} from "./types";

const STORAGE_KEY = "spotlight";

const MOST_ENTRIES = 30;

const STATUSES: readonly SentenceStatus[] = [
  "done",
  "failed",
  "running",
  "undoing",
  "undone",
];

export interface SpotlightMemory {
  box: BoxState;
  entries: readonly SentenceEntry[];
  owner: string | null;
}

const NOTHING: SpotlightMemory = { box: EMPTY_BOX, entries: [], owner: null };

const isText = (value: unknown) =>
  value === undefined || value === null || typeof value === "string";

function isValue(value: unknown): value is SentenceValue {
  return (
    isPlainObject(value) &&
    typeof value.key === "string" &&
    typeof value.label === "string" &&
    [value.detail, value.icon, value.kind, value.picture].every(isText) &&
    (value.data === undefined || isPlainObject(value.data)) &&
    isStorable(value.data)
  );
}

const isValues = (value: unknown): value is SentenceValues =>
  isPlainObject(value) &&
  Object.values(value).every(
    (held) => Array.isArray(held) && held.every(isValue),
  );

function isEntry(value: unknown): value is SentenceEntry {
  return (
    isPlainObject(value) &&
    typeof value.id === "string" &&
    typeof value.sentenceId === "string" &&
    STATUSES.some((status) => status === value.status) &&
    isValues(value.values) &&
    isText(value.reason) &&
    isStorable(value.result) &&
    isStorable(value.undo)
  );
}

function isBox(value: unknown): value is BoxState {
  return (
    isPlainObject(value) &&
    (value.active === null || typeof value.active === "string") &&
    (value.sentenceId === null || typeof value.sentenceId === "string") &&
    typeof value.query === "string" &&
    typeof value.text === "string" &&
    isValues(value.values)
  );
}

export const keepRecent = (entries: readonly SentenceEntry[]) =>
  entries.slice(-MOST_ENTRIES);

export function ownerKeeps(previous: string | null, next: string | null) {
  return previous === null || previous === next;
}

export function readMemory(): SpotlightMemory {
  try {
    const stored: unknown = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "null",
    );
    if (!isPlainObject(stored) || !Array.isArray(stored.entries))
      return NOTHING;
    return {
      box: isBox(stored.box)
        ? {
            ...EMPTY_BOX,
            active: stored.box.active,
            highlighted: stored.box.query || stored.box.sentenceId ? 0 : -1,
            query: stored.box.query,
            sentenceId: stored.box.sentenceId,
            text: stored.box.text,
            values: stored.box.values,
          }
        : EMPTY_BOX,
      entries: keepRecent(stored.entries.filter(isEntry)),
      owner: typeof stored.owner === "string" ? stored.owner : null,
    };
  } catch {
    return NOTHING;
  }
}

export function writeMemory({ box, entries, owner }: SpotlightMemory): void {
  try {
    if (entries.length === 0 && box === EMPTY_BOX) {
      window.sessionStorage.removeItem(STORAGE_KEY);
      return;
    }
    window.sessionStorage.setItem(
      STORAGE_KEY,
      JSON.stringify({ box, entries: entries.filter(isEntry), owner }),
    );
  } catch (error) {
    report("Spotlight storage", error, "warn");
  }
}

export function wakeMemory(
  { box, entries, owner }: SpotlightMemory,
  sentences: readonly Sentence[],
  interrupted: string,
): SpotlightMemory {
  const find = (id: string | null) =>
    sentences.find((sentence) => sentence.id === id);
  const fits = (id: string | null, names: readonly string[]) => {
    const sentence = find(id);
    return (
      sentence !== undefined &&
      names.every((name) => Object.hasOwn(sentence.blanks, name))
    );
  };
  const names = [
    ...Object.keys(box.values),
    ...(box.active ? [box.active] : []),
  ];
  const drafted = find(box.sentenceId);
  const draft =
    drafted && fits(box.sentenceId, names) ? reopen(box, drafted) : EMPTY_BOX;
  return {
    box: box.sentenceId === null ? box : draft,
    entries: entries
      .filter(({ sentenceId, values }) => fits(sentenceId, Object.keys(values)))
      .map((entry) => {
        if (entry.status === "running")
          return { ...entry, reason: interrupted, status: "failed" };
        return entry.status === "undoing"
          ? { ...entry, status: "done" }
          : entry;
      }),
    owner,
  };
}
