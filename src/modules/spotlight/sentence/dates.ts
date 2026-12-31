import { fold, foldQuery } from "./text";

const DAY = /^(\d{4})-(\d{2})-(\d{2})$/;

const MONTH_MIN = 3;

const WEEK = 7;

export const WEEK_START = 1;

const pad = (value: number) => String(value).padStart(2, "0");

export const toDayKey = (date: Date) =>
  `${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}`;

function makeDay(year: number, month: number, day: number): Date | null {
  const date = new Date(year, month, day);
  return date.getMonth() === month && date.getDate() === day ? date : null;
}

const daysBefore = (now: Date, days: number) =>
  new Date(now.getFullYear(), now.getMonth(), now.getDate() - days);

export function parseDayKey(key: string): Date | null {
  const found = DAY.exec(key);
  return found
    ? makeDay(Number(found[1]), Number(found[2]) - 1, Number(found[3]))
    : null;
}

export function resolveSentenceDay(
  key: string,
  now: Date = new Date(),
): string | null {
  if (key === "today") return toDayKey(now);
  if (key === "yesterday") return toDayKey(daysBefore(now, 1));
  return parseDayKey(key) ? key : null;
}

function getMonthNames(locale: string): string[] {
  const format = new Intl.DateTimeFormat(locale, { month: "long" });
  return Array.from({ length: 12 }, (_, month) =>
    fold(format.format(new Date(2024, month, 1))),
  );
}

export function readTypedDay(
  text: string,
  now: Date,
  locale: string,
): string | null {
  const typed = foldQuery(text).replaceAll(",", "");
  if (DAY.test(typed)) return parseDayKey(typed) ? typed : null;

  const words = typed.split(" ");
  const month = getMonthNames(locale).findIndex((name) =>
    words.some((word) => word.length >= MONTH_MIN && name.startsWith(word)),
  );
  const numbers = words.filter((word) => /^\d+$/.test(word)).map(Number);
  if (month < 0 || words.length !== numbers.length + 1) return null;
  const [day, year] = numbers;
  if (day === undefined || numbers.length > 2) return null;
  if (year !== undefined && year < 1000) return null;

  const date = makeDay(year ?? now.getFullYear(), month, day);
  if (date && (year !== undefined || date <= now)) return toDayKey(date);
  const last = makeDay(now.getFullYear() - 1, month, day);
  return year === undefined && last ? toDayKey(last) : null;
}

export function getMonthDays(
  month: Date,
  weekStart: number,
): { days: readonly string[]; offset: number } {
  const first = new Date(month.getFullYear(), month.getMonth(), 1);
  const count = new Date(
    month.getFullYear(),
    month.getMonth() + 1,
    0,
  ).getDate();
  return {
    days: Array.from({ length: count }, (_, day) =>
      toDayKey(new Date(month.getFullYear(), month.getMonth(), day + 1)),
    ),
    offset: (first.getDay() - weekStart + WEEK) % WEEK,
  };
}

export function shiftDay(key: string, by: number): string {
  const day = parseDayKey(key);
  return day ? toDayKey(daysBefore(day, -by)) : key;
}

export const startsWeek = (key: string): boolean =>
  parseDayKey(key)?.getDay() === WEEK_START;

export function getLocale(): string {
  return document.documentElement.lang || "en";
}

export function formatDay(key: string, locale: string): string {
  const day = parseDayKey(key);
  return day
    ? new Intl.DateTimeFormat(locale, { dateStyle: "medium" }).format(day)
    : key;
}
