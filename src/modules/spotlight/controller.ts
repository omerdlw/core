import { createStore, isStorable, report } from "@/foundation/utils";

import { type BoxEvent, boxReducer, type BoxState, EMPTY_BOX } from "./box/box";
import { DEFAULT_LABELS } from "./constants";
import {
  keepRecent,
  ownerKeeps,
  readMemory,
  wakeMemory,
  writeMemory,
} from "./history";
import { resolveSentenceDay } from "./sentence/dates";
import { missingBlank } from "./sentence/text";
import type {
  Sentence,
  SentenceEntry,
  SentenceOutcome,
  SentenceUndone,
  SentenceValue,
  SentenceValues,
  SpotlightLabels,
  SpotlightOptions,
} from "./types";

export interface SpotlightState {
  about: SentenceValue | null;
  box: BoxState;
  entries: readonly SentenceEntry[];
  isReady: boolean;
  labels: SpotlightLabels;
  leadsWithRecent: boolean;
  owner: string | null;
  problem: string | null;
  sentences: readonly Sentence[];
}

export type SpotlightRun = "left" | "refused" | "started";

const NO_SENTENCES: readonly Sentence[] = Object.freeze([]);

export const IDLE_SPOTLIGHT: SpotlightState = Object.freeze({
  about: null,
  box: EMPTY_BOX,
  entries: Object.freeze([]),
  isReady: false,
  labels: DEFAULT_LABELS,
  leadsWithRecent: false,
  owner: null,
  problem: null,
  sentences: NO_SENTENCES,
});

const isSame = (a: SentenceValue | null, b: SentenceValue | null) =>
  a === b || (a !== null && b !== null && a.key === b.key);

function settleDays(
  sentence: Sentence,
  values: SentenceValues,
): SentenceValues {
  return Object.fromEntries(
    Object.entries(values).map(([name, held]) => [
      name,
      sentence.blanks[name].type === "date"
        ? held.map((value) => ({
            ...value,
            key: resolveSentenceDay(value.key) ?? "none",
          }))
        : held,
    ]),
  );
}

export type SpotlightController = ReturnType<typeof createSpotlight>;

export function createSpotlight() {
  const store = createStore<SpotlightState>(IDLE_SPOTLIGHT, {
    freezeSnapshots: false,
  });
  const get = store.getSnapshot;
  let options: SpotlightOptions | null = null;
  let owner: string | null | undefined;

  const set = (patch: Partial<SpotlightState>) => {
    const before = get();
    store.setState(patch);
    const { box, entries } = get();
    if (
      owner !== undefined &&
      (box !== before.box || entries !== before.entries)
    )
      writeMemory({ box, entries, owner });
  };

  const findSentence = (id: string | null) =>
    get().sentences.find((sentence) => sentence.id === id) ?? null;

  const setEntry = (id: string, patch: Partial<SentenceEntry>) =>
    set({
      entries: get().entries.map((entry) =>
        entry.id === id ? { ...entry, ...patch } : entry,
      ),
    });

  const setOwner = (next: string | null | undefined) => {
    if (next === undefined || next === owner) return;
    const isFirst = owner === undefined;
    const { box, entries, labels, sentences } = get();
    const memory = isFirst
      ? wakeMemory(readMemory(), sentences, labels.interrupted)
      : { box, entries, owner: owner ?? null };
    const keeps = ownerKeeps(memory.owner, next);
    owner = next;
    store.setState({
      box: keeps ? memory.box : EMPTY_BOX,
      entries: keeps ? memory.entries : [],
      isReady: true,
      owner,
      problem: null,
    });
    writeMemory({ box: get().box, entries: get().entries, owner });
  };

  const configure = (next: SpotlightOptions | null) => {
    options = next;
    if (!next) {
      store.setState({ about: null, sentences: NO_SENTENCES });
      return;
    }
    const { about, labels } = get();
    const wanted = next.about ?? null;
    const isSamePage = isSame(about, wanted);
    store.setState({
      about: isSamePage ? about : wanted,
      ...(isSamePage ? {} : { leadsWithRecent: false }),
      labels: next.labels ? { ...DEFAULT_LABELS, ...next.labels } : labels,
      sentences: next.sentences ?? NO_SENTENCES,
    });
    setOwner(next.owner);
  };

  const send = (event: BoxEvent) =>
    set({ box: boxReducer(get().box, event), problem: null });

  const perform = async (
    sentence: Sentence,
    { id, values }: Pick<SentenceEntry, "id" | "values">,
  ): Promise<SpotlightRun> => {
    let outcome: SentenceOutcome;
    try {
      outcome = await sentence.run({ id, values });
    } catch (error) {
      report(`Sentence "${sentence.id}"`, error);
      outcome = { reason: get().labels.failed, status: "failed" };
    }
    if (!get().entries.some((entry) => entry.id === id)) return "started";
    if (outcome.status === "left") {
      set({ entries: get().entries.filter((entry) => entry.id !== id) });
      return "left";
    }
    if (outcome.status === "failed") {
      setEntry(id, { reason: outcome.reason, status: "failed" });
      return "started";
    }
    const { result, undo } = outcome;
    if (!isStorable(result) || !isStorable(undo))
      report(
        "Spotlight storage",
        new Error(
          `Sentence "${sentence.id}" gave a result that is not plain data. It will be gone after a reload.`,
        ),
        "warn",
      );
    setEntry(id, { reason: undefined, result, status: "done", undo });
    return "started";
  };

  const run = async (): Promise<SpotlightRun> => {
    const { box, entries, labels } = get();
    const sentence = findSentence(box.sentenceId);
    if (!sentence || owner === undefined) return "refused";
    const missing = missingBlank(sentence, box.values);
    if (missing) {
      send({ blank: missing, sentence, type: "go" });
      set({ problem: labels.missing(sentence.blanks[missing].label) });
      return "refused";
    }
    const values = settleDays(sentence, box.values);
    const problem = sentence.check?.(values) ?? null;
    if (problem) {
      set({ problem });
      return "refused";
    }
    if (sentence.needsAccount && owner === null) {
      options?.onSignIn?.();
      return "refused";
    }
    const id = crypto.randomUUID();
    set({
      box: EMPTY_BOX,
      entries: keepRecent([
        ...entries,
        { id, sentenceId: sentence.id, status: "running", values },
      ]),
      leadsWithRecent: true,
      problem: null,
    });
    return perform(sentence, { id, values });
  };

  const retry = async (id: string): Promise<SpotlightRun> => {
    const entry = get().entries.find((one) => one.id === id);
    const sentence = findSentence(entry?.sentenceId ?? null);
    if (entry?.status !== "failed" || !sentence) return "refused";
    if (sentence.needsAccount && owner === null) {
      options?.onSignIn?.();
      return "refused";
    }
    setEntry(id, { reason: undefined, status: "running" });
    return perform(sentence, entry);
  };

  const undo = async (id: string): Promise<void> => {
    const entry = get().entries.find((one) => one.id === id);
    const sentence = findSentence(entry?.sentenceId ?? null);
    if (entry?.status !== "done" || entry.undo === undefined || !sentence?.undo)
      return;
    setEntry(id, { reason: undefined, status: "undoing" });
    let answer: SentenceUndone;
    try {
      answer = await sentence.undo(entry.undo);
    } catch (error) {
      report(`Sentence "${sentence.id}" undo`, error);
      answer = { reason: get().labels.failed, status: "failed" };
    }
    if (answer.status === "undone")
      setEntry(id, { status: "undone", undo: undefined });
    else
      setEntry(id, {
        reason: answer.reason,
        status: "done",
        ...(answer.status === "changed" ? { undo: undefined } : {}),
      });
  };

  const find = async (query: string, signal: AbortSignal) =>
    (await options?.find?.(query, signal)) ?? [];

  return {
    actions: { configure, find, findSentence, retry, run, send, undo },
    store,
  };
}
