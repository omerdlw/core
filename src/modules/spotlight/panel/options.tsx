"use client";

import {
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
  type RefObject,
  useEffect,
  useRef,
} from "react";

import { formatShortcut } from "@/modules/action";
import { type ResolvedTheme, ThemeIcon } from "@/react/theme";

import { drawStars } from "../sentence/choices";
import { describeSentence, isFilled, parseSentence } from "../sentence/text";
import { findGroup, type SuggestionGroup } from "../suggestions/groups";
import type {
  ActionSuggestion,
  SentenceSuggestion,
  SentenceValue,
  SpotlightThemeSlot,
} from "../types";
import type { SpotlightPanelModel } from "./use-panel";

const ICON_SIZE = 18;

type Theme = ResolvedTheme<SpotlightThemeSlot>;

export interface PartProps {
  model: SpotlightPanelModel;
  theme: Theme;
}

export const keepFocus = (event: MouseEvent) => event.preventDefault();

export const optionId = (id: string, index: number) => `${id}-option-${index}`;

export const dayId = (id: string) => `${id}-day`;

const pointer = (act: () => void) => (event: PointerEvent) => {
  if (event.pointerType !== "touch") act();
};

function Mark({
  icon,
  picture,
  theme,
}: {
  icon?: ReactNode;
  picture?: string | null;
  theme: Theme;
}) {
  if (picture)
    return (
      <img
        alt=""
        className={theme.slots.optionPicture}
        draggable={false}
        src={picture}
      />
    );
  if (!icon) return null;
  return (
    <span aria-hidden className={theme.slots.optionIcon}>
      {typeof icon === "string" ? (
        <ThemeIcon icon={icon} size={ICON_SIZE} />
      ) : (
        icon
      )}
    </span>
  );
}

function SuggestionText({
  suggestion: { sentence, values },
  theme,
}: {
  suggestion: SentenceSuggestion;
  theme: Theme;
}) {
  return parseSentence(sentence).map((part, index) => {
    if (part.type === "text")
      return (
        <span className={theme.slots.word} key={index}>
          {part.text}
        </span>
      );
    if (isFilled(values, part.name))
      return (
        <span className={theme.slots.optionValue} key={index}>
          {values[part.name].map(({ label }) => label).join(", ")}
        </span>
      );
    return part.blank.optional ? null : (
      <span className={theme.slots.optionBlank} key={index}>
        {part.blank.placeholder}
      </span>
    );
  });
}

function SentenceRow({
  suggestion,
  theme,
}: {
  suggestion: SentenceSuggestion;
  theme: Theme;
}) {
  const { sentence, subject } = suggestion;
  return (
    <>
      <Mark
        icon={subject?.icon ?? sentence.icon}
        picture={subject?.picture}
        theme={theme}
      />
      <span className={theme.slots.optionText}>
        <SuggestionText suggestion={suggestion} theme={theme} />
      </span>
      {subject?.detail ? (
        <span className={theme.slots.optionDetail}>{subject.detail}</span>
      ) : null}
    </>
  );
}

function ActionRow({
  suggestion: { action },
  theme,
}: {
  suggestion: ActionSuggestion;
  theme: Theme;
}) {
  return (
    <>
      <Mark icon={action.icon} theme={theme} />
      <span className={theme.slots.optionLabel}>{action.label}</span>
      {action.description ? (
        <span className={theme.slots.optionDetail}>{action.description}</span>
      ) : null}
      {action.shortcuts[0] ? (
        <kbd className={theme.slots.optionShortcut}>
          {formatShortcut(action.shortcuts[0])}
        </kbd>
      ) : null}
    </>
  );
}

function useReveal(index: number, isPointing: RefObject<boolean>) {
  const ref = useRef<HTMLUListElement | null>(null);
  useEffect(() => {
    if (index >= 0 && !isPointing.current)
      ref.current
        ?.querySelector(":scope > [data-highlighted]")
        ?.scrollIntoView?.({ block: "nearest" });
  }, [index, isPointing]);
  return ref;
}

function GroupRow({
  group,
  model,
  theme,
}: PartProps & { group: SuggestionGroup }) {
  const { highlighted, id, point, take } = model;
  const [first] = group.items;
  const isActive = group.items.some(({ index }) => index === highlighted);
  const { subject } = group;
  const chips = useRef<HTMLSpanElement | null>(null);
  useEffect(() => {
    chips.current
      ?.querySelector("[aria-selected=true]")
      ?.scrollIntoView?.({ block: "nearest", inline: "nearest" });
  }, [highlighted]);
  if (!subject) return null;
  return (
    <li
      aria-label={isActive ? subject.label : undefined}
      aria-selected={isActive ? undefined : false}
      className={theme.slots.group}
      data-highlighted={isActive || undefined}
      id={isActive ? undefined : optionId(id, first.index)}
      onClick={() => take(first.suggestion)}
      onPointerMove={pointer(() => {
        if (!isActive) point(first.index);
      })}
      role={isActive ? "group" : "option"}
    >
      <Mark icon={subject.icon} picture={subject.picture} theme={theme} />
      <span className={theme.slots.groupText}>
        <span className={theme.slots.groupTitle}>{subject.label}</span>
        {isActive ? (
          <span className={theme.slots.groupActions} ref={chips}>
            {model.sheet}
            {group.items.map(({ index, suggestion }) =>
              "action" in suggestion ? null : (
                <span
                  aria-label={describeSentence(
                    suggestion.sentence,
                    suggestion.values,
                  )}
                  aria-selected={index === highlighted}
                  className={theme.slots.groupAction}
                  data-highlighted={index === highlighted || undefined}
                  data-kind="chip"
                  id={optionId(id, index)}
                  key={suggestion.key}
                  onClick={(event) => {
                    event.stopPropagation();
                    take(suggestion);
                  }}
                  onPointerMove={pointer(() => point(index))}
                  role="option"
                >
                  {suggestion.sentence.short}
                </span>
              ),
            )}
          </span>
        ) : (
          <span className={theme.slots.groupMeta}>{subject.detail}</span>
        )}
      </span>
    </li>
  );
}

export function Suggestions({ model, theme }: PartProps) {
  const {
    groups,
    highlighted,
    id,
    isPointing,
    labels,
    point,
    suggestions,
    take,
  } = model;
  const ref = useReveal(findGroup(groups, highlighted), isPointing);
  return (
    <ul
      aria-label={labels.suggestions}
      className={theme.slots.options}
      id={`${id}-list`}
      onMouseDown={keepFocus}
      ref={ref}
      role="listbox"
    >
      {model.sheet}
      {groups.map((group) => {
        if (group.subject)
          return (
            <GroupRow
              group={group}
              key={group.key}
              model={model}
              theme={theme}
            />
          );
        const [{ index }] = group.items;
        const suggestion = suggestions[index];
        const isActive = index === highlighted;
        return (
          <li
            aria-selected={isActive}
            className={theme.slots.option}
            data-highlighted={isActive || undefined}
            data-danger={
              ("action" in suggestion && suggestion.action.danger) || undefined
            }
            id={optionId(id, index)}
            key={suggestion.key}
            onClick={() => take(suggestion)}
            onPointerMove={pointer(() => point(index))}
            role="option"
          >
            {"action" in suggestion ? (
              <ActionRow suggestion={suggestion} theme={theme} />
            ) : (
              <SentenceRow suggestion={suggestion} theme={theme} />
            )}
          </li>
        );
      })}
    </ul>
  );
}

export function Choices({ model, theme }: PartProps) {
  const { blank, box, choices, highlighted, id, isPointing, pick, point } =
    model;
  const ref = useReveal(box.cursor ? -1 : highlighted, isPointing);
  const held = box.values[box.active ?? ""] ?? [];
  return (
    <ul
      aria-label={blank?.label}
      aria-multiselectable={
        (blank?.type === "search" && blank.many) || undefined
      }
      className={theme.slots.options}
      id={`${id}-list`}
      onMouseDown={keepFocus}
      ref={ref}
      role="listbox"
    >
      {model.sheet}
      {choices.map((choice, index) => {
        const isActive = index === highlighted && !box.cursor;
        return (
          <li
            aria-selected={isActive}
            className={theme.slots.option}
            data-held={held.some(({ key }) => key === choice.key) || undefined}
            data-highlighted={isActive || undefined}
            id={optionId(id, index)}
            key={choice.key}
            onClick={() => pick(choice)}
            onPointerMove={pointer(() => point(index))}
            role="option"
          >
            <Mark icon={choice.icon} picture={choice.picture} theme={theme} />
            <span className={theme.slots.optionLabel}>{choice.label}</span>
            {choice.detail ? (
              <span className={theme.slots.optionDetail}>{choice.detail}</span>
            ) : null}
          </li>
        );
      })}
    </ul>
  );
}

export const showValue = (type: string, value: SentenceValue) =>
  type === "stars" ? drawStars(value.key) : value.label;
