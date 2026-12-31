"use client";

import { ThemeButton, ThemeIcon } from "@/react/theme";

import { HIDDEN } from "../constants";
import { isFilled, parseSentence } from "../sentence/text";
import type { SentenceBlank } from "../types";
import {
  dayId,
  keepFocus,
  optionId,
  type PartProps,
  showValue,
} from "./options";

const REMOVE_SIZE = 12;

const RUN_SIZE = 16;

function Blank({
  blank,
  model,
  name,
  order,
  theme,
}: PartProps & { blank: SentenceBlank; name: string; order: number }) {
  const { box, go, labels, remove, toggle } = model;
  const isActive = box.active === name;
  const values = box.values[name] ?? [];
  const isMany = blank.type === "search" && blank.many;
  if (blank.type === "text" && isActive) return null;
  const isSwitch = blank.type === "switch";
  const open = () =>
    isSwitch ? toggle(name, { key: "on", label: blank.label }) : go(name);
  if (!isFilled(box.values, name))
    return isActive && !isSwitch ? null : (
      <button
        aria-label={blank.label}
        aria-pressed={isSwitch ? false : undefined}
        className={theme.slots.chip}
        data-active={isActive || undefined}
        data-empty=""
        data-optional={blank.optional || undefined}
        onClick={open}
        onMouseDown={keepFocus}
        style={{ order }}
        tabIndex={-1}
        type="button"
      >
        {blank.placeholder}
      </button>
    );
  return (
    <span className={theme.slots.chips} style={{ order }}>
      {values.map((value) => (
        <span
          className={theme.slots.chip}
          data-active={isActive || undefined}
          key={value.key}
        >
          <button
            aria-label={`${blank.label}: ${value.label}`}
            onClick={open}
            onMouseDown={keepFocus}
            tabIndex={-1}
            type="button"
          >
            {showValue(blank.type, value)}
          </button>
          {isMany || isSwitch ? (
            <button
              aria-label={labels.clear(value.label)}
              className={theme.slots.chipRemove}
              onClick={() => remove(name, value)}
              onMouseDown={keepFocus}
              tabIndex={-1}
              type="button"
            >
              <ThemeIcon icon="close" size={REMOVE_SIZE} />
            </button>
          ) : null}
        </span>
      ))}
    </span>
  );
}

export function BoxView({ model, theme }: PartProps) {
  const {
    blank,
    box,
    choices,
    completion,
    highlighted,
    id,
    inputRef,
    labels,
    onKeyDown,
    problem,
    run,
    sentence,
    suggestions,
    type,
    typed,
  } = model;
  const parts = sentence ? parseSentence(sentence) : [];
  const at = parts.findIndex(
    (part) => part.type === "blank" && part.name === box.active,
  );
  const placeholder = sentence
    ? blank &&
      blank.type !== "switch" &&
      !isFilled(box.values, box.active ?? "")
      ? blank.placeholder
      : ""
    : labels.placeholder;
  const isOpen =
    blank?.type !== "switch" && (sentence ? choices : suggestions).length > 0;
  return (
    <div className={theme.slots.bar} data-sentence={sentence?.id}>
      <div
        className={theme.slots.sentence}
        onMouseDown={(event) => {
          if (event.target === inputRef.current) return;
          event.preventDefault();
          inputRef.current?.focus({ preventScroll: true });
        }}
      >
        {sentence
          ? parts.map((part, index) =>
              part.type === "text" ? (
                part.text.trim() ? (
                  <span
                    className={theme.slots.word}
                    key={index}
                    style={{ order: index * 2 }}
                  >
                    {part.text.trim()}
                  </span>
                ) : null
              ) : (
                <Blank
                  blank={part.blank}
                  key={part.name}
                  model={model}
                  name={part.name}
                  order={index * 2}
                  theme={theme}
                />
              ),
            )
          : null}
        <span
          className={theme.slots.inputBox}
          data-inline={at >= 0 || undefined}
          style={{ order: at >= 0 ? at * 2 + 1 : parts.length * 2 }}
        >
          <span aria-hidden className={theme.slots.completion}>
            <span data-typed="">{typed || placeholder}</span>
            {completion}
          </span>
          <input
            aria-activedescendant={
              box.cursor
                ? dayId(id)
                : isOpen && highlighted >= 0
                  ? optionId(id, highlighted)
                  : undefined
            }
            aria-autocomplete="both"
            aria-controls={isOpen ? `${id}-list` : undefined}
            aria-describedby={`${id}-said`}
            aria-expanded={isOpen}
            aria-invalid={problem ? true : undefined}
            aria-label={blank?.label ?? labels.box}
            autoCapitalize="off"
            autoComplete="off"
            autoCorrect="off"
            className={theme.slots.input}
            data-dock-autofocus=""
            enterKeyHint={sentence && !box.active ? "go" : "next"}
            maxLength={blank?.type === "text" ? blank.maxLength : 200}
            onChange={(event) => type(event.target.value)}
            onKeyDown={onKeyDown}
            placeholder={placeholder}
            ref={inputRef}
            role="combobox"
            size={1}
            spellCheck={false}
            type="text"
            value={typed}
          />
        </span>
      </div>
      {sentence ? (
        <ThemeButton
          aria-label={labels.run}
          className={theme.slots.run}
          onClick={() => void run()}
          onMouseDown={keepFocus}
        >
          <ThemeIcon icon="next" size={RUN_SIZE} />
        </ThemeButton>
      ) : null}
      <span id={`${id}-said`} role="status" style={HIDDEN}>
        {model.spoken}
      </span>
    </div>
  );
}
