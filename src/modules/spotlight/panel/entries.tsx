"use client";

import { m, Presence } from "@omerdlw/motion/react";
import { useLayoutEffect, useRef } from "react";

import { formatShortcut } from "@/modules/action";
import {
  ThemeButton,
  ThemeSpinner,
  useOptionalModuleMotion,
  viewProps,
} from "@/react/theme";

import { spotlightTheme } from "../constants";
import { describeSentence } from "../sentence/text";
import type { SentenceEntry } from "../types";
import type { PartProps } from "./options";

const SPINNER_SIZE = 14;

function Entry({
  entry,
  isNext,
  model,
  theme,
}: PartProps & { entry: SentenceEntry; isNext: boolean }) {
  const { findSentence, labels, retry, undo } = model;
  const sentence = findSentence(entry.sentenceId);
  if (!sentence) return null;
  const { id, reason, status } = entry;
  const isBusy = status === "running" || status === "undoing";
  const result =
    status === "done" || status === "undoing"
      ? sentence.render?.(entry.result)
      : null;
  return (
    <>
      <p className={theme.slots.entryHead}>
        {describeSentence(sentence, entry.values)}
      </p>
      {result ? <div className={theme.slots.entryBody}>{result}</div> : null}
      <div className={theme.slots.entryFoot}>
        {isBusy ? (
          <span className={theme.slots.entryStatus}>
            <ThemeSpinner size={SPINNER_SIZE} />
            {status === "running" ? labels.running : labels.undoing}
          </span>
        ) : null}
        {status === "undone" ? (
          <span className={theme.slots.entryStatus}>{labels.undone}</span>
        ) : null}
        {reason ? (
          <span className={theme.slots.entryReason}>{reason}</span>
        ) : null}
        {status === "failed" ? (
          <ThemeButton
            className={theme.slots.entryAction}
            onClick={() => void retry(id)}
          >
            {labels.retry}
          </ThemeButton>
        ) : null}
        {isNext ? (
          <kbd aria-hidden className={theme.slots.entryKey}>
            {formatShortcut("mod+z")}
          </kbd>
        ) : null}
        {status === "done" && entry.undo !== undefined && sentence.undo ? (
          <ThemeButton
            className={theme.slots.entryAction}
            onClick={() => {
              model.inputRef.current?.focus({ preventScroll: true });
              void undo(id);
            }}
          >
            {labels.undo}
          </ThemeButton>
        ) : null}
      </div>
    </>
  );
}

export function EntriesView({ model, theme }: PartProps) {
  const { entries, labels } = model;
  const spotlightMotion = useOptionalModuleMotion(spotlightTheme);
  const ref = useRef<HTMLOListElement | null>(null);
  const last = entries.at(-1);
  const next = [...entries]
    .reverse()
    .find(
      (entry) =>
        entry.status === "done" &&
        entry.undo !== undefined &&
        model.findSentence(entry.sentenceId)?.undo,
    );
  useLayoutEffect(() => {
    const list = ref.current;
    if (!list) return;
    list.scrollTop = list.scrollHeight;
    if (list.clientHeight > 0 || typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      if (list.clientHeight === 0) return;
      list.scrollTop = list.scrollHeight;
      observer.disconnect();
    });
    observer.observe(list);
    return () => observer.disconnect();
  }, [last?.id, last?.status]);
  return (
    <ol
      aria-label={labels.history}
      className={theme.slots.entries}
      hidden={entries.length === 0}
      ref={ref}
      role="log"
    >
      <Presence propagate={false} initial={false}>
        {entries.map((entry) => (
          <m.li
            className={theme.slots.entry}
            data-status={entry.status}
            key={entry.id}
            {...viewProps(spotlightMotion?.entry)}
          >
            <Entry
              entry={entry}
              isNext={entry === next}
              model={model}
              theme={theme}
            />
          </m.li>
        ))}
      </Presence>
    </ol>
  );
}
