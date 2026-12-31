# Spotlight

> **Read this first if you need to:** let people do things from any page with Cmd+K: finishing a sentence ("Send [file] to [person]") instead of opening a form, or running one of the app's [actions](./action.md).

A sentence is fixed text with blanks. The module suggests sentences while someone types, walks them through the blanks, runs the finished sentence and keeps what was done, with undo. It guesses nothing: only what has a sentence can be done. It knows nothing about your data; the app brings the sentences, the lookups and the result cards.

## 1. At a glance

| Item      | Value                                                                  |
| :-------- | :--------------------------------------------------------------------- |
| Import    | `@omerdlw/core/spotlight`                                              |
| Module id | `sentence` (`spotlightModule`, not in `defaultModules`)                |
| Renders   | Nothing by itself. `SpotlightPanel` goes inside a surface of your own. |
| Peers     | `action`, `dock` (`uses: ["action", "dock"]`)                          |
| Theme     | `spotlightTheme` (`sentence`): slots, and `motion.entry`, `view`       |
| Storage   | `sessionStorage["spotlight"]`: the draft and the last 30 entries       |
| Tests     | `tests/modules/spotlight/`                                             |

## 2. Mental model

```
 typing ──▶ suggestions ──pick──▶ sentence with blanks ──Enter──▶ entry in the history
              ▲                     search, choice, date,          running → done → undone
   verbs + find(query)              stars, switch, text                    ↘ failed → retry
```

- **Typing** is read two ways at once. A leading word of a sentence (`words`) is its verb, and the rest is looked up with `find`. The whole text is looked up too, so a file named "Archive" is found although "archive" is a verb.
- **Values are data.** A blank holds `{ key, label, kind?, detail?, picture?, icon?, data? }`. Values, results and undo data must be plain (JSON) data, or the entry is gone after a reload.
- **Undo is data, not a function**, because a function does not survive a reload. `run` answers with `undo`, and the sentence's `undo` gets it back.
- **Every entry has an id.** `run` gets it, and a retry sends the same one. Save it with what you save and a retry after a lost reply cannot do the work twice.

## 3. Quick start

```tsx
const send: Sentence = {
  id: "send",
  icon: "solar:plain-bold",
  text: "Send {file} to {person} {urgent}",
  words: ["send", "share"],
  subject: { blank: "file", kinds: ["file"] },
  needsAccount: true,
  blanks: {
    file: {
      type: "search",
      label: "File",
      placeholder: "a file",
      find: (query, { signal }) => findFiles(query, signal),
    },
    person: {
      type: "choice",
      label: "Person",
      placeholder: "someone",
      after: "file",
      options: ({ values }) => peopleFor(values.file[0]),
    },
    urgent: {
      type: "switch",
      label: "Urgent",
      placeholder: "urgent",
      optional: true,
    },
  },
  run: async ({ id, values }) => {
    const result = await sendFile(id, values);
    return result.success
      ? { status: "done", result: result.data, undo: id }
      : { status: "failed", reason: result.error };
  },
  undo: (id) => takeBack(id as string),
  render: (result) => <SentCard sent={result as Sent} />,
};
```

```tsx
function Spotlight() {
  const options = useMemo(
    () => ({ sentences: [send], find: findFiles, owner: userId, about: page }),
    [page, userId],
  );
  useSpotlight(options);
  useSpotlightAction({ icon: "lucide:search", surface: spotlightSurface });
  return null;
}

const spotlightSurface = lazySurface(() =>
  import("./spotlight.surface").then((m) => m.surface),
);

// spotlight.surface.tsx
export const surface = defineSurface({
  id: "spotlight",
  title: "Spotlight",
  resident: { label: "Spotlight", shared: false },
  component: ({ close, minimize }) => (
    <SpotlightPanel close={close} minimize={minimize} />
  ),
});
```

Mount `useSpotlight` once, above the pages. Keep its options stable (`useMemo`).

## 4. API

| Name                    | What it is                                                                                                                            |
| :---------------------- | :------------------------------------------------------------------------------------------------------------------------------------ |
| `useSpotlight(o)`       | Gives the module its `owner`, and optionally `sentences`, `find`, `about`, `onSignIn` and `labels`.                                   |
| `useSpotlightAction(o)` | The dock button and the key (`mod+k`) that open and close your `surface`. Also `icon`, `label`, `order`, `shortcut`.                  |
| `useSpotlightBox()`     | `{ entries, isDrafting, run, retry, undo }`, for a badge or a button of your own.                                                     |
| `SpotlightPanel`        | The history, the suggestions or the open blank, and the box. `close`, `minimize`, and `face` for the button it becomes when put away. |
| `resolveSentenceDay`    | `"today"`, `"yesterday"` or a `YYYY-MM-DD` key to a day, `"none"` to `null`.                                                          |

**Blanks.** All take `label`, `placeholder`, `optional`, `initial` and `after` (emptied when that blank changes).

| `type`   | Holds                           | Takes                                                  |
| :------- | :------------------------------ | :----------------------------------------------------- |
| `search` | what `find` answers             | `many` for several; picking one again takes it out     |
| `choice` | one of `options`                | typing narrows them                                    |
| `date`   | a day, already settled in `run` | `none` names a "no day" choice; `past` bars the future |
| `stars`  | `"0.5"` to `"5"`                | —                                                      |
| `switch` | `"on"`, or nothing              | —                                                      |
| `text`   | what was typed                  | `maxLength`                                            |

**Outcomes.** `run` answers `done` (with a result to draw and maybe `undo`), `failed` (with a reason) or `left`, for a sentence that goes somewhere: it keeps no entry and puts the surface away. `undo` answers `undone`, `changed` (someone changed it since: the card stays and says why) or `failed`.

`check(values)` runs before `run` and answers a reason not to.

**Commands.** Actions with `in: ["spotlight"]`, the default, are found by the words of their label and `keywords`, next to the sentences.

- An exact label or keyword leads. A partial one comes after the sentences, so typing a name does not run a command by accident.
- Picking one runs it at once with `source: "spotlight"`, empties the box and puts the surface away. It leaves no entry.
- With nothing typed only sentences show. Without any `sentences` the commands show instead, so an app can use Spotlight for its actions alone: `useSpotlight({ owner: null })`.
- Hidden and disabled actions are left out.

**The key.** `useSpotlightAction` toggles the surface, from text fields too. It does nothing while an overlay is open, and once per press when held. `shortcut` takes another key, or `null` for none.

## 5. Behaviour

| Key         | Does                                                                          |
| :---------- | :---------------------------------------------------------------------------- |
| Up, Down    | Moves through subjects, suggestions or choices. In stars, Up raises.          |
| Left, Right | Moves along a subject's actions (caret at the end), or walks the calendar     |
| Tab         | Takes the faded completion, else what was typed or reached, else goes on      |
| Shift+Tab   | Goes to the blank before                                                      |
| Space       | Picks after Up or Down, and in a choice, day, stars or switch nobody typed in |
| Enter       | Picks; goes to the first empty blank; runs a finished sentence                |
| Backspace   | Empties the blank, goes back one, then returns to free typing                 |
| Cmd/Ctrl+Z  | With nothing typed, undoes the latest entry that can be undone                |
| Escape      | Closes the blank, then puts the surface away                                  |

- **Groups.** A sentence with `short` joins the others about the same subject in one row, as a chip. All of them are offered for each subject, the ones used most first. Without `short` a sentence keeps a row of its own.
- **One selection.** The pointer and the keys move the same selection. The lit row, chip or calendar day carries `data-highlighted` (chips and days also `data-kind`). Give `SpotlightPanel` a `sheet` to draw one sliding background: it is rendered inside each list, which should be positioned.
- **Days.** The calendar sits beside the day choices. Right enters it, the arrows walk days that are allowed, and Left from the first column goes back.
- **Switches** open no list: the chip toggles.
- `motion.view` cross-fades the suggestions and each blank's picker.
- Keys belong to an input method while it composes. A held Enter picks once and runs nothing.
- Lookups wait 200 ms. An older answer never replaces a newer one, and Enter pressed too early waits for the answer.
- "Today" is worked out when the sentence runs, not when it was picked. A day can be typed: `12 dec`, `Dec 12, 2020`, `2020-12-12`.
- With nothing typed the suggestions are about the page (`about`), or about what was used last, whichever is newer.
- The history belongs to `owner`. Signing in keeps it; any other change empties it, here and in storage. While `owner` is `undefined` nothing is shown and nothing is emptied.
- `needsAccount` with no owner calls `onSignIn` and leaves the sentence in the box.
- An entry that was running when the page closed comes back as failed, with a retry.
- The surface stays at the dock's edge while there is a history or a draft. Closing it keeps both. Use `resident: { shared: false }`: the history belongs to one tab.
- The history is a `log` region, and a polite status reads the sentence, the open blank and the number of choices.

## 6. File map

| File                                         | Holds                                                 |
| :------------------------------------------- | :---------------------------------------------------- |
| `sentence/text.ts`, `suggestions/suggest.ts` | Reading sentences and queries, ranking, completion    |
| `suggestions/groups.ts`                      | Grouping by subject and stepping through groups       |
| `suggestions/commands.ts`                    | Matching actions and placing them among the sentences |
| `box/box.ts`, `box/keys.ts`                  | The draft and what each key means                     |
| `sentence/dates.ts`, `sentence/choices.ts`   | Days, stars and switches as choices                   |
| `history.ts`, `controller.ts`                | Storage, owners, running, retry and undo              |
| `panel/use-panel.ts`                         | The panel's view model, waiting for answers           |
| `panel/panel.tsx`, `panel/box.tsx`           | The panel and the box                                 |
| `panel/options.tsx`, `panel/pickers.tsx`     | Suggestions, choices, stars and the calendar          |
| `panel/entries.tsx`                          | The history                                           |
