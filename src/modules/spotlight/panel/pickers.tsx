"use client";

import { useState } from "react";

import { isDayAllowed, toDayValue } from "../sentence/choices";
import {
  getLocale,
  getMonthDays,
  parseDayKey,
  WEEK_START,
} from "../sentence/dates";
import { Choices, dayId, keepFocus, optionId, type PartProps } from "./options";

const WEEK = 7;

const SUNDAY = new Date(2024, 0, 7);

function Stars({ model, theme }: PartProps) {
  const { blank, choices, highlighted, id, pick } = model;
  const [pointed, setPointed] = useState<number | null>(null);
  const shown = pointed ?? highlighted;
  return (
    <ul
      aria-label={blank?.label}
      aria-orientation="horizontal"
      className={theme.slots.stars}
      id={`${id}-list`}
      onMouseDown={keepFocus}
      onPointerLeave={() => setPointed(null)}
      role="listbox"
    >
      {choices.map((choice, index) => (
        <li
          aria-label={choice.label}
          aria-selected={index === highlighted}
          className={theme.slots.star}
          data-half={index % 2 === 0 ? "left" : "right"}
          data-lit={index <= shown || undefined}
          id={optionId(id, index)}
          key={choice.key}
          onClick={() => pick(choice)}
          onPointerEnter={(event) => {
            if (event.pointerType !== "touch") setPointed(index);
          }}
          role="option"
        >
          <span aria-hidden>★</span>
        </li>
      ))}
    </ul>
  );
}

function Calendar({ model, theme }: PartProps) {
  const { blank, box, day: aim, id, labels, pick } = model;
  const held = box.values[box.active ?? ""]?.[0]?.key ?? "";
  const [turned, setMonth] = useState(() => parseDayKey(held) ?? new Date());
  const month = (box.cursor ? parseDayKey(box.cursor) : null) ?? turned;
  const now = new Date();
  const locale = getLocale();
  const { days, offset } = getMonthDays(month, WEEK_START);
  const weekday = new Intl.DateTimeFormat(locale, { weekday: "narrow" });
  const long = new Intl.DateTimeFormat(locale, { dateStyle: "long" });
  const step = (by: number) => {
    setMonth(new Date(month.getFullYear(), month.getMonth() + by, 1));
    if (box.cursor) aim(null);
  };
  const after = getMonthDays(
    new Date(month.getFullYear(), month.getMonth() + 1, 1),
    WEEK_START,
  ).days[0];
  if (!blank) return null;
  return (
    <div
      aria-label={labels.days}
      className={theme.slots.calendar}
      onMouseDown={keepFocus}
      role="group"
    >
      <div className={theme.slots.calendarHeader}>
        <button
          aria-label={labels.previousMonth}
          className={theme.slots.calendarStep}
          onClick={() => step(-1)}
          tabIndex={-1}
          type="button"
        >
          <span aria-hidden>‹</span>
        </button>
        <span className={theme.slots.calendarMonth}>
          {new Intl.DateTimeFormat(locale, {
            month: "long",
            year: "numeric",
          }).format(month)}
        </span>
        <button
          aria-label={labels.nextMonth}
          className={theme.slots.calendarStep}
          disabled={!isDayAllowed(blank, after, now)}
          onClick={() => step(1)}
          tabIndex={-1}
          type="button"
        >
          <span aria-hidden>›</span>
        </button>
      </div>
      <div className={theme.slots.calendarGrid}>
        {model.sheet}
        {Array.from({ length: WEEK }, (_, index) => (
          <span aria-hidden className={theme.slots.calendarWeekday} key={index}>
            {weekday.format(
              new Date(
                SUNDAY.getFullYear(),
                SUNDAY.getMonth(),
                SUNDAY.getDate() + WEEK_START + index,
              ),
            )}
          </span>
        ))}
        {days.map((key, index) => {
          const day = parseDayKey(key);
          return (
            <button
              aria-label={day ? long.format(day) : key}
              aria-pressed={key === held}
              className={theme.slots.calendarDay}
              data-highlighted={key === box.cursor || undefined}
              data-kind="day"
              disabled={!isDayAllowed(blank, key, now)}
              id={key === box.cursor ? dayId(id) : undefined}
              key={key}
              onClick={() => pick(toDayValue(key, locale))}
              style={index === 0 ? { gridColumnStart: offset + 1 } : undefined}
              tabIndex={-1}
              type="button"
            >
              {index + 1}
            </button>
          );
        })}
      </div>
    </div>
  );
}

export function Picker({ model, theme }: PartProps) {
  const { blank, box } = model;
  if (!blank || blank.type === "text" || blank.type === "switch") return null;
  if (blank.type === "stars") return <Stars model={model} theme={theme} />;
  if (blank.type !== "date" || box.text)
    return <Choices model={model} theme={theme} />;
  return (
    <div className={theme.slots.date}>
      <Choices model={model} theme={theme} />
      <Calendar key={box.active} model={model} theme={theme} />
    </div>
  );
}
