import type { Sentence, SentencePart, SentenceValues } from "../types";

const MARKS = /\p{M}/gu;

const BLANK = /\{(\w+)\}/;

export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(MARKS, "")
    .toLowerCase()
    .replace(MARKS, "")
    .replaceAll("ı", "i");
}

export const foldQuery = (text: string) =>
  fold(text).trim().replace(/\s+/g, " ");

const parsed = new WeakMap<Sentence, readonly SentencePart[]>();

export function parseSentence(sentence: Sentence): readonly SentencePart[] {
  const known = parsed.get(sentence);
  if (known) return known;

  const names = new Set<string>();
  const parts = sentence.text
    .split(BLANK)
    .flatMap((piece, index): SentencePart[] => {
      if (index % 2 === 0) return piece ? [{ text: piece, type: "text" }] : [];
      const blank = Object.hasOwn(sentence.blanks, piece)
        ? sentence.blanks[piece]
        : undefined;
      if (!blank || names.has(piece))
        throw new Error(
          `Sentence "${sentence.id}" ${blank ? "repeats" : "has no"} blank "${piece}"`,
        );
      names.add(piece);
      return [{ blank, name: piece, type: "blank" }];
    });
  for (const [name, { after }] of Object.entries(sentence.blanks)) {
    if (!names.has(name))
      throw new Error(`Sentence "${sentence.id}" never uses blank "${name}"`);
    if (after !== undefined && !names.has(after))
      throw new Error(`Sentence "${sentence.id}" has no blank "${after}"`);
  }
  parsed.set(sentence, parts);
  return parts;
}

export function getBlankNames(sentence: Sentence): string[] {
  return parseSentence(sentence).flatMap((part) =>
    part.type === "blank" ? [part.name] : [],
  );
}

export const isFilled = (values: SentenceValues, name: string) =>
  (values[name]?.length ?? 0) > 0;

export function missingBlank(
  sentence: Sentence,
  values: SentenceValues,
): string | null {
  return (
    getBlankNames(sentence).find(
      (name) => !sentence.blanks[name].optional && !isFilled(values, name),
    ) ?? null
  );
}

export function startValues(
  sentence: Sentence,
  values: SentenceValues,
): SentenceValues {
  const started: Record<string, SentenceValues[string]> = {};
  for (const [name, { initial }] of Object.entries(sentence.blanks)) {
    const value = values[name] ?? initial?.();
    if (value && value.length > 0) started[name] = value;
  }
  return started;
}

export function restOf(typed: string, label: string): string {
  const wanted = fold(typed).trimStart();
  if (!wanted) return "";
  let read = "";
  let at = 0;
  for (const character of label) {
    if (read.length >= wanted.length) break;
    read += fold(character);
    at += character.length;
  }
  return read === wanted ? label.slice(at) : "";
}

export function describeSentence(
  sentence: Sentence,
  values: SentenceValues,
): string {
  return parseSentence(sentence)
    .map((part) => {
      if (part.type === "text") return part.text;
      if (isFilled(values, part.name))
        return values[part.name].map(({ label }) => label).join(", ");
      return part.blank.optional ? "" : part.blank.placeholder;
    })
    .join("")
    .replace(/\s+/g, " ")
    .trim();
}
