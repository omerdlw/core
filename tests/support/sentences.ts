import type {
  Sentence,
  SentenceValue,
} from "../../src/modules/spotlight/types.ts";

export const file = (name: string): SentenceValue => ({
  key: name,
  kind: "file",
  label: name,
});

export const person = (name: string): SentenceValue => ({
  key: name,
  kind: "person",
  label: name,
});

const FILE = {
  find: async (query: string) => [file(query)],
  label: "File",
  placeholder: "a file",
  type: "search",
} as const;

const done = async () => ({ result: null, status: "done" }) as const;

const onFile = (id: string, text: string, words: string[]): Sentence => ({
  blanks: { file: FILE },
  icon: id,
  id,
  run: done,
  subject: { blank: "file", kinds: ["file"] },
  text,
  words,
});

export const SEND: Sentence = {
  ...onFile("send", "Send {file} to {person} on {day} {urgent}", ["send"]),
  blanks: {
    day: {
      initial: () => [{ key: "today", label: "Today" }],
      label: "Day",
      none: "No date",
      placeholder: "a day",
      type: "date",
    },
    file: FILE,
    person: {
      after: "file",
      label: "Person",
      options: () => [person("Ada"), person("Grace Hopper"), person("Alan")],
      placeholder: "someone",
      type: "choice",
    },
    urgent: {
      label: "Urgent",
      optional: true,
      placeholder: "urgent",
      type: "switch",
    },
  },
};

export const ARCHIVE = onFile("archive", "Archive {file}", [
  "archive",
  "store",
]);

export const WRITE: Sentence = {
  blanks: {
    files: { ...FILE, label: "Files", many: true, placeholder: "files" },
    name: {
      label: "Name",
      maxLength: 20,
      placeholder: "a name",
      type: "text",
    },
    stars: {
      label: "Weight",
      optional: true,
      placeholder: "weight",
      type: "stars",
    },
  },
  icon: "write",
  id: "write",
  run: done,
  text: "Write a note called {name} with {files} {stars}",
  words: ["write", "write a note"],
};

export const SENTENCES: readonly Sentence[] = [
  SEND,
  ARCHIVE,
  onFile("open", "Open {file}", ["open"]),
  onFile("copy", "Copy {file}", ["copy"]),
  onFile("print", "Print {file}", ["print"]),
  WRITE,
];
