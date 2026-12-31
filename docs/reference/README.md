# Reference

> **Read this first if you need to:** find which module does what, see how modules connect, add a new module, or learn the structure every module page follows.

One page per public entry, named after its import path. Each page answers, from the big picture down to the details: **what it is → mental model → quick start → capabilities → full API → behaviour → theming → recipes/gotchas → file map → dependencies**.

## 1. Index

| Module         | Import                                  | Doc                                | What it owns                                                                                       | Page key (`usePage`) | Registry type |
| :------------- | :-------------------------------------- | :--------------------------------- | :------------------------------------------------------------------------------------------------- | :------------------- | :------------ |
| Kernel         | `@omerdlw/core/kernel`                  | [kernel.md](./kernel.md)           | Module host, registry, `usePage`, `defineModule`, peers                                            | `title`, `registry`  | —             |
| Dock           | `@omerdlw/core/dock`                    | [dock.md](./dock.md)               | The only chrome: card stack, surfaces/flows, HUD, operations, status overlays, guards, breadcrumbs | `dock`               | `dock`        |
| Navigation     | `@omerdlw/core/navigation`              | [navigation.md](./navigation.md)   | Trips: exit holds, payload to the next page, back-button hold, intent prefetch                     | —                    | —             |
| Scene          | `@omerdlw/core/scene`                   | [scene.md](./scene.md)             | Page enter/exit steps with any engine, shared element handoff on trips                             | —                    | —             |
| Action         | `@omerdlw/core/action`                  | [action.md](./action.md)           | One definition per user action: dock command, menu row, shortcut, Spotlight                        | —                    | —             |
| Spotlight      | `@omerdlw/core/spotlight`               | [spotlight.md](./spotlight.md)     | Cmd+K in a dock surface: sentences with blanks and the app's actions, with keys, history and undo  | —                    | —             |
| Data           | `@omerdlw/core/data`                    | [data.md](./data.md)               | Query cache: shared requests, background refresh, event invalidation, link-intent prefetch         | —                    | —             |
| Media          | `@omerdlw/core/media`                   | [media.md](./media.md)             | The active media session the dock controls operate on                                              | `media`              | `media`       |
| Ambient        | `@omerdlw/core/ambient`                 | [ambient.md](./ambient.md)         | Image → palette → CSS color variables                                                              | `ambient`            | —             |
| Controls       | `@omerdlw/core/controls`                | [controls.md](./controls.md)       | Paired control rails beside the dock                                                               | `controls`           | `controls`    |
| Error boundary | `@omerdlw/core/error`                   | [error.md](./error.md)             | Boundaries, reporter, window error listener                                                        | —                    | —             |
| Result         | `@omerdlw/core/result`                  | [result.md](./result.md)           | `Result<T, E>`, `createSafeAction`                                                                 | —                    | —             |
| Server         | `@omerdlw/core/server`                  | [server.md](./server.md)           | Server actions and route handlers from steps (auth, limits, validation), answering with `Result`   | —                    | —             |
| Preferences    | `@omerdlw/core/persist`, `/preferences` | [preferences.md](./preferences.md) | Saved user choices: storage adapters, versions, cookies read on the server, `useUserConfig`        | —                    | —             |
| Provider       | `@omerdlw/core/provider`                | [provider.md](./provider.md)       | `CoreProvider`: the one component that installs the modules                                        | —                    | —             |
| Router         | `@omerdlw/core/router`                  | [router.md](./router.md)           | `RouterProvider`: connects the application's router                                                | —                    | —             |
| Theme          | `@omerdlw/core/theme`                   | [theme.md](./theme.md)             | `defineThemeSpec`, `defineTheme`, `ThemeProvider`, `useTheme`, the app's components and icons      | —                    | —             |
| Hooks          | `@omerdlw/core/hooks`                   | [hooks.md](./hooks.md)             | Universal React hooks                                                                              | —                    | —             |
| Events         | `@omerdlw/core/events`                  | [events.md](./events.md)           | `globalEvents`, `EVENT_TYPES`                                                                      | —                    | —             |
| Recipes        | `@omerdlw/core/recipes`                 | [recipes.md](./recipes.md)         | `defineRecipe`, `splitVariants`, `cn`, `createCn`                                                  | —                    | —             |
| Utilities      | `@omerdlw/core/utils`                   | [utils.md](./utils.md)             | Stores, scheduling, helpers, motion mechanics, `report`                                            | —                    | —             |

General guides: [getting started](../getting-started.md), [architecture](../architecture.md), [theming](../guides/theming.md), [custom modules](../guides/custom-modules.md), [design](../guides/design.md), [testing](../guides/testing.md).

## 2. How the modules connect

Modules never import each other. They connect through three channels only:

```
 ┌────────────┐  usePage({ dock, ambient, controls, … })      ┌──────────┐
 │ pages/     │ ───────────────────────────────────────────▶ │ registry │  (per module type)
 │ features   │                                               └────┬─────┘
 └─────┬──────┘                                                    │ useRegistryEntries / useRegistryValue
       │ globalEvents (DOCK_STATUS_SET, AUTH_*, APP_ERROR …)        ▼
       ▼                                                      each module's provider/overlay
 ┌────────────┐  definePeer / useModuleState (declared in `uses`)
 │  modules   │ ◀────────────────────────────────────────────▶ other modules' stores
 └────────────┘  DOM contracts: #dock-card-stack, data-controls-hidden, data-controls-anchor
```

| Reader → source              | How                      | Used for                                                                                                           |
| :--------------------------- | :----------------------- | :----------------------------------------------------------------------------------------------------------------- |
| dock → `media`               | `definePeer`             | Play/pause icon, media controls.                                                                                   |
| scene → `navigation`         | barrel (`uses`)          | Exit holds, the `scene` payload and the arriving trip. Without it only `enter` runs.                               |
| dock → `action`              | barrel (`uses`)          | Actions with `in: ["dock"]` join the card's commands.                                                              |
| spotlight → `action`, `dock` | barrel (`uses`)          | Actions with `in: ["spotlight"]` join the suggestions; the panel runs inside a dock surface and stays at its edge. |
| data → `navigation`          | barrel (`uses`)          | Link intent prefetches queries listed in `configureData({ prefetch })`.                                            |
| dock → `navigation`          | `useModule`              | Transactions are its trips; card prefetch uses its warm cache. Without it the dock runs its own navigator.         |
| controls → dock              | DOM id `dock-card-stack` | Portal target / rail anchor.                                                                                       |
| dock ← events                | `globalEvents`           | `APP_ERROR`, `API_ERROR`, `DOCK_STATUS_SET`, `DOCK_GUARD`, `DOCK_NOT_FOUND`.                                       |

Every `definePeer`/`useModuleState`/`useModule` call needs the **peer id as a string literal** and the id in the module's `uses` (`npm run check:architecture` verifies it). Each peer ships an inert stand-in, so any module can be left out of `CoreProvider modules` and the rest still works.

## 3. Install-time facts

- `src/modules/index.ts` exports every module; `src/modules/defaults.ts` holds `defaultModules` (`ambient, navigation, dock, controls, media`); these two files are the only places that list them. `src/app/providers.tsx` passes the list to `CoreProvider`.
- Install a subset to ship less: `modules={[dockModule, mediaModule]}`.
- Module ids are **camelCase** (`dock`, `spotlight`); a theme id may be kebab-case.
- A module is installable when it has a `module.tsx` (or `module.ts`) with `defineModule`; the order of the list does not matter (`uses` sorts it).

## 4. Files of a module

Which file holds what, and when a module splits into feature folders, is in [architecture §2](../architecture.md#2-file-structure). `npm run check:architecture` and `npm run check:structure` enforce it.

### 4.1 File matrix

| Module     | Layout  |  `context`   | `hooks` | `state` | `overlay` | `motion` | Extras                                                                                    |
| :--------- | :-----: | :----------: | :-----: | :-----: | :-------: | :------: | :---------------------------------------------------------------------------------------- |
| action     |  flat   |      ✅      |   ✅    |   ✅    |     —     |    —     | `shortcuts.ts`                                                                            |
| ambient    |  flat   |      ✅      |   ✅    |    —    |     —     |    —     | `analysis/`, `dom.ts`, `extractor.ts`, `pipeline.ts`, `settings.ts`, `server/`, `worker/` |
| controls   |  flat   |      —       |   ✅    |    —    |    ✅     |    —     | `entries.ts`, `layout.ts`                                                                 |
| data       |  flat   |      ✅      |   ✅    |    —    |     —     |    —     | `client.ts`, `keys.ts`                                                                    |
| dock       | feature | `context.ts` |   ✅    |    —    |     —     |    ✅    | `dock.tsx`, `provider.tsx`, `tabs.ts`, `theme.ts`, feature folders                        |
| media      |  flat   |      ✅      |   ✅    |    —    |     —     |    —     | `playback.ts`, `session.ts`                                                               |
| navigation |  flat   |      ✅      |   ✅    |    —    |     —     |    —     | `listeners.ts`; the navigation machine lives in `src/core/navigator/`                     |
| scene      |  flat   |      —       |   ✅    |    —    |     —     |    —     | `presets.ts`                                                                              |
| spotlight  | feature |      ✅      |   ✅    |    —    |     —     |    —     | `controller.ts`, `history.ts`, feature folders                                            |

### 4.2 Why some optional slots are absent

| Module       | Absent                         | Reason                                                                                                                                 |
| :----------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------- |
| `ambient`    | `overlay`, `motion`            | Renders nothing: it writes CSS custom properties; transitions are CSS classes from the theme.                                          |
| `controls`   | `context`, `motion`            | Stateless: entries live in the registry and layout is measured from the DOM. No animation.                                             |
| `loading`    | `motion`                       | The overlay renders `Spinner` (or a skeleton) and mounts/unmounts instantly.                                                           |
| `navigation` | `overlay`, `motion`            | Renders nothing: it binds the router and listens to the document; animation is the app's, in its holds.                                |
| `scene`      | `context`, `overlay`, `motion` | Renders nothing and keeps no state; steps and their values come from the app.                                                          |
| `data`       | `state`, `overlay`, `motion`   | The cache lives in `client.ts` outside React; the module renders nothing.                                                              |
| `media`      | `overlay`, `motion`            | Renders nothing; `MediaSource` and `MediaOverlay` return `null` and live in `module.tsx`.                                              |
| core `error` | provider, builder, view        | Boundaries are class components configured through props; `boundary.tsx` is the view, `listener.ts` and `reporter.ts` are topic files. |

## 5. Adding a module

1. **Create** `src/modules/<name>/` with `index.ts`, `types.ts`, `constants.ts`, and (as needed) `utils.ts`, `context.tsx`, `hooks.ts`, `overlay.tsx`, `motion.ts`, `module.tsx`.
2. **Define it** in `module.tsx`:
   ```ts
   export const announcementModule = defineModule({
     id: "announcement", // camelCase
     context: AnnouncementContext,
     Provider: AnnouncementProvider,
     Overlay: AnnouncementBanner,
     uses: ["dock"], // only peers you read via definePeer/useModuleState
     registry: {
       keyPolicy: "singleton",
       singletonKey: "current",
       lifecycle: "route",
     },
     page: {
       entries: (slice) => [{ key: "current", value: slice }],
       use: useAnnouncementPage,
     },
   });
   declare module "@omerdlw/core/kernel" {
     interface CoreModules {
       announcement: typeof announcementModule;
     }
     interface PageConfig {
       announcement?: AnnouncementConfig;
     }
   }
   ```
3. **Theme it:** `defineThemeSpec<Slots>("announcement")` in `constants.ts`, `src/config/announcement.module.theme.ts` with `defineTheme`, and list it in `src/config/index.ts` (otherwise `useTheme` throws).
4. **Export it** from `src/modules/index.ts` (and add it to `defaultModules` if it ships by default).
5. **Document it** at `docs/reference/announcement.md` using the page structure in §6 and add a row to the index above.
6. **Test it** in `tests/modules/announcement.test.ts` ([testing.md](../guides/testing.md#2-test-suite-layout)); register its registry type in `tests/support/registry.ts` if it has one.
7. **Run the pre-flight** (`npm run verify`). The structure check verifies the file names, the test and the reference page.

In downstream projects `src/modules` is yours: add, change or delete modules there without touching `src/core`.

## 6. Structure of a module page

Every page follows this skeleton (omit sections that do not apply). Keep it **verified against the code**: names, defaults, numbers and file maps must match the source.

1. **Title + "Read this first if you need to…"** one-liner.
2. **At a glance** table: import, id, what it renders, registry type, page key, peers, theme, events/DOM contracts, tests.
3. **Mental model** (diagram or short rules).
4. **Quick start** with the 80 % usage.
5. **Capabilities** (matrix with where to read more).
6. **API reference**: every public export with signature, defaults and behaviour; option tables.
7. **Behaviour details**: lifecycle, ordering, edge cases, accessibility.
8. **Theming**: slots and what stays in code.
9. **Recipes and gotchas**.
10. **File map** (every file, one responsibility each).
11. **Dependencies** (uses / peers / used by).

## 7. Dependency direction

```
src/app ─┐
src/features ─┼─▶ @omerdlw/core/<module> ──▶ @omerdlw/core/kernel ──▶ @omerdlw/core/{utils,hooks,events,result}
src/core/provider.tsx ┘         │
                               └──▶ @omerdlw/core/theme
```

Modules are installed by `CoreProvider` from the list the app passes; orchestration drives modules through their `defineModule` definitions and never imports them.
