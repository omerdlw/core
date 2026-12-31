# Action

> **Read this first if you need to:** define something the user can do once and offer it from the dock, the right-click menu, a keyboard shortcut and Spotlight without wiring each place by hand.

An action is one definition: an id, a label, an icon, an optional shortcut and a `run` function. Pages register the actions they offer while they are mounted. The module keeps them in one list; the dock, the context menu and [Spotlight](./spotlight.md) read that list, and one key listener runs their shortcuts.

## 1. At a glance

| Item          | Value                                                      |
| :------------ | :--------------------------------------------------------- |
| Import        | `@omerdlw/core/action`                                     |
| Module id     | `action` (`actionModule`)                                  |
| Renders       | `ActionOverlay`: one `keydown` listener, nothing on screen |
| Registry type | —                                                          |
| Page key      | —                                                          |
| Peers         | None. `dock` and `spotlight` read it (`uses: ["action"]`). |
| Tests         | `tests/modules/action.test.ts`                             |

## 2. Mental model

```
 useActions([...]) ──▶ action store (latest registration of an id wins)
                           │
        ┌──────────────────┼───────────────────┬────────────────────┐
        ▼                  ▼                   ▼                    ▼
  dock commands     keydown listener     Spotlight
  in: ["dock"]      shortcut             in: ["spotlight"] (default)
        └──────────────────┴─────── run(id, { source }) ───────────┘
```

- `in` says where an action shows. The default is Spotlight only, so the dock stays short; add `"dock"` where an action belongs there.
- A shortcut works wherever the action is registered, whatever `in` says.
- `when` hides an action everywhere, `enabled: false` keeps it visible but inactive. Both can be functions, read when a surface shows or a key is pressed.
- `run` always calls the latest closure the page rendered, so actions do not re-register on every render.

## 3. Quick start

```tsx
"use client";

import { useActions } from "@omerdlw/core/action";

export function MovieView({ movie }: { movie: Movie }) {
  useActions([
    {
      id: "list.add",
      label: "Add to list",
      icon: "lucide:plus",
      shortcut: "l",
      in: ["dock", "spotlight"],
      run: () => addToList(movie),
    },
    {
      id: "movie.share",
      label: "Share",
      icon: "lucide:share",
      group: "Movie",
      run: () => share(movie),
    },
  ]);
  return <main>…</main>;
}
```

Install the module; it needs no theme:

```tsx
const modules = [actionModule, dockModule /* … */];
```

## 4. Capabilities

| Capability         | How                                                                                                                |
| :----------------- | :----------------------------------------------------------------------------------------------------------------- |
| Dock command       | `in` includes `"dock"`; shown after the page's own context actions, tooltip shows the shortcut. Give it an `icon`. |
| Keyboard shortcut  | `shortcut: "l"` or `["mod+s", "ctrl+s"]`; skipped while typing unless the combo has a modifier.                    |
| Spotlight          | `in` includes `"spotlight"` (the default); found by the words of its label and `keywords`, and run at once.        |
| Run from code      | `useRunAction()(id)` or `useActionActions().run(id, { source })`.                                                  |
| Shared definitions | `defineAction(config)` at module level, `.with({...})` for variants.                                               |
| App-wide actions   | Call `useActions` in a layout or a client component inside the providers.                                          |

## 5. API reference

### `useActions(actions)` and `useAction(action)`

Registers the actions while the component is mounted. `false`, `null` and `undefined` entries are skipped, so `cond && {...}` works. Re-registers only when what a surface shows changes (id, label, icon, group, order, `in`, shortcut, keywords, or a boolean `enabled`/`when`).

### `ActionConfig`

| Field         | Type                                                   | Default         | Meaning                                                    |
| :------------ | :----------------------------------------------------- | :-------------- | :--------------------------------------------------------- |
| `id`          | `string`                                               | —               | Unique id. A later registration of the same id wins.       |
| `label`       | `string`                                               | —               | Text in Spotlight, dock tooltip.                           |
| `run`         | `(context) => unknown`                                 | —               | Runs the action; a returned promise is awaited.            |
| `icon`        | `ReactNode` (icon names go through the theme's `Icon`) | `null`          | Icon in every surface.                                     |
| `in`          | `("dock" \| "spotlight")[]`                            | `["spotlight"]` | Where it shows.                                            |
| `shortcut`    | `string \| string[] \| null`                           | `null`          | Keys joined by `+`, with `mod`, `ctrl`, `alt` and `shift`. |
| `group`       | `string \| null`                                       | `null`          | A name for related actions.                                |
| `description` | `string \| null`                                       | `null`          | Shown next to the label in Spotlight.                      |
| `keywords`    | `string[]`                                             | `[]`            | Extra search words.                                        |
| `order`       | `number`                                               | `0`             | Sort order; equal orders keep registration order.          |
| `danger`      | `boolean`                                              | `false`         | Danger styling in the menu and Spotlight.                  |
| `enabled`     | `boolean \| () => boolean`                             | `true`          | Inactive when false.                                       |
| `when`        | `boolean \| () => boolean`                             | `true`          | Hidden everywhere when false.                              |

`run` receives `{ source, event }`, where `source` is `"dock"`, `"spotlight"`, `"shortcut"` or `"call"`.

### Other exports

| Export                                                                                     | Purpose                                                                                 |
| :----------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| `defineAction(config)`                                                                     | Frozen definition with `in` filled in and `.with(overrides)`.                           |
| `useActionEntries(surface?)`                                                               | Registered actions, optionally only those visible on a surface.                         |
| `useRunAction()`                                                                           | `run(id, context?) → Promise<boolean>`; false when missing, hidden, disabled or failed. |
| `useActionActions()`, `useActionRuntime()`                                                 | The runtime (inert when the module is not installed).                                   |
| `formatShortcut(combo, mac?)`                                                              | `"mod+shift+k"` → `⌘⇧K` or `Ctrl+Shift+K`.                                              |
| `ACTION_SURFACE`, `actionModule`, `ActionOverlay`, `ActionProvider`, `createActionRuntime` | Building blocks and constants.                                                          |

## 6. Behaviour details

- **Shortcut order:** the most recently registered matching action runs; hidden or disabled actions are skipped.
- **Text fields:** a shortcut without `mod`, `ctrl` or `alt` does nothing while an input, textarea, select or editable element has focus.
- **Errors:** a throwing or rejecting `run` is reported and `run` resolves `false`.
- **Without the module:** hooks are inert, the dock and the menu show only their own entries.

## 7. Recipes and gotchas

- **Shared definition with page data:** `const addToList = defineAction({ id: "list.add", label: "Add to list", run: () => {} });` then `useActions([addToList.with({ run: () => add(movie) })])`.
- **Conditional:** `useActions([isOwner && { id: "post.delete", label: "Delete", danger: true, run }])`.
- Dock commands show only an icon, so give dock actions one.

## 8. File map

| File           | Responsibility                                                                           |
| :------------- | :--------------------------------------------------------------------------------------- |
| `index.ts`     | Public exports.                                                                          |
| `module.tsx`   | `actionModule` and the `CoreModules` augmentation. `ActionOverlay`; mounts the listener. |
| `types.ts`     | Public types.                                                                            |
| `constants.ts` | Surfaces, defaults, inert actions.                                                       |
| `context.tsx`  | `ActionContext`, `ActionProvider`, `createActionRuntime`.                                |
| `hooks.ts`     | `defineAction`. `useActions`, `useActionEntries`, `useRunAction`.                        |
| `state.ts`     | Entries, ordering, shortcut labels.                                                      |
| `shortcuts.ts` | The key listener.                                                                        |

## 9. Dependencies

- **Uses:** nothing but the kernel, `utils` (`matchesHotkey`, `isEditableTarget`).
- **Used by:** `dock` (`commands/actions.ts`), `spotlight` (`commands.ts`), through this module's barrel.
