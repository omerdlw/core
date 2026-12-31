# Architecture, Boundaries & The 10 Inviolable Rules

> **Read this first if you are about to:** contribute to `@omerdlw/core`, author or modify a module, structure downstream application code that consumes the package, or understand how the layers are enforced.

---

## 1. The Package Architecture Hierarchy

The source is split into four layers. A file's layer is its first folder under `src/`:

| Layer | Folder           | Contents                                                                                              | Public subpaths                                                                      |
| :---- | :--------------- | :---------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------- |
| 0     | `src/foundation` | No React, server and edge safe: `result`, `events`, `utils`, `recipes`, `server`, `persist`           | `/result`, `/events`, `/utils`, `/recipes`, `/server`, `/persist`                    |
| 1     | `src/react`      | React primitives: `context`, `hooks`, `preferences`, `theme` (themes, the app's components and icons) | `/hooks`, `/preferences`, `/theme`                                                   |
| 2     | `src/core`       | Orchestration: `kernel`, `error`, `provider`, `navigator` (the navigation machine)                    | `/kernel`, `/error`, `/provider`                                                     |
| 3     | `src/modules`    | The UI modules and `modules/index.ts` (`defaultModules`)                                              | `/modules`, `/<module>` (`/dock`, `/media`, …), `/ambient/server`, `/ambient/worker` |

`src/index.ts` and `src/modules/index.ts` are barrels and may import from any layer.

### 1.1 Layer Invariants

1. **Downwards only:** a file imports from its own layer or a lower one, never a higher one. Type-only imports count too.
2. **Server-safe foundation:** `src/foundation/**` never imports `react`, `react-dom`, `motion/*`, and never touches `window` or `document` at module scope. `/result`, `/events`, `/utils`, `/recipes`, `/server` and `/persist` are safe in Server Components, Route Handlers, Server Actions and Edge functions.
3. **Module isolation:** a module imports another module only through that module's public barrel (`@/modules/<name>`), and only when `<name>` is in its `uses`. Deep imports into another module's files are errors (Rule 1).
4. **No deep imports for consumers:** apps import only the subpaths in `package.json#exports` (`@omerdlw/core/kernel`, `@omerdlw/core/dock`). File paths such as `@omerdlw/core/dist/kernel/page.js` are not part of the API.
5. **Zero cycles:** the import graph has no cycles, verified by `npm run check:architecture`.
6. **Between units:** code enters another unit through its door (`@/core/kernel`). Inside a unit, imports are relative and point straight at the file (`./registry/hooks`).

---

## 2. File Structure

The same eight rules hold in every folder. `npm run check:structure` checks them, so the shape of the repository does not depend on anyone's memory. Rules 3 and 6 are the ones that need a reader's judgement.

### 2.1 The eight rules

1. **Layer, unit, file.** Every source file lives in `src/<layer>/<unit>/`. A unit is one capability (`result`, `theme`, `kernel`, `dock`), and its name exists in one layer only.
2. **One door.** A unit's `index.ts` is its public entry and holds nothing but exports. Code outside the unit imports from the door; code inside imports the file it needs with a relative path. A helper that is not public (`utils/collections.ts`) is imported by its path.
3. **The main file carries the folder's name.** `result/result.ts`, `theme/theme.tsx`, `dock/dock.tsx`, `hud/hud.ts`. Other files are named for what they hold, without repeating the folder: `card/header.tsx`, not `card/card-header.tsx`.
4. **A shared prefix is a folder.** `resident-drag.ts` next to `resident-places.ts` means `residents/`.
5. **The name says the kind.** Files and folders are kebab-case. A file that exports only hooks is `hooks.ts` or starts with `use-`. JSX lives in `.tsx`.
6. **A file earns its place.** One file does one job, however long that takes; there is no limit on lines. A few lines that only one neighbour uses live in that neighbour, not in a file of their own. A file is split when it does two jobs, never because of its length.
7. **Tests mirror the source.** `src/core/error/` is tested by `tests/core/error.test.ts`; a unit that needs several test files gets a folder of the same name, `tests/core/kernel/`.
8. **One reference page per entry.** `@omerdlw/core/dock` is documented in `docs/reference/dock.md`.

Code is grouped by what it does, not by what kind of file it is. A reader looking for the dock's breadcrumbs opens `dock/routing/breadcrumbs.tsx`, not `components/`, `hooks/` and `model/` in turn.

### 2.2 Files of a module

The same name means the same job in every module. A file that does not apply is left out, never created empty.

| File           | Responsibility                                                                             | Required? |
| :------------- | :----------------------------------------------------------------------------------------- | :-------: |
| `index.ts`     | The door: exports only.                                                                    |    ✅     |
| `module.tsx`   | `defineModule()`, `declare module` augmentations, an overlay that draws nothing.           |    ✅     |
| `types.ts`     | Type contracts, no runtime code.                                                           | Optional  |
| `constants.ts` | Module id, `defineThemeSpec`, constants several files share.                               | Optional  |
| `context.tsx`  | Context and provider; at most one context per module.                                      | Optional  |
| `state.ts`     | Initial state and pure reducers several files share.                                       | Optional  |
| `hooks.ts`     | Public hooks, view-model hooks (`use<Component>Model`) and the module's `define*` builder. | Optional  |
| `overlay.tsx`  | Visual JSX that consumes the view-models; no state, effects or refs.                       | Optional  |

A module adds topic files for a cohesive concern (`media/session.ts`, `dock/motion.ts`) and a folder for a self-contained part (`ambient/analysis/`, `dock/residents/`).

### 2.3 Modules split by feature

A module too large for one flat folder keeps the files above at its root and gives each feature a folder. Today that is `dock` and `spotlight`:

```
modules/dock/                          modules/spotlight/
├── index.ts  module.tsx  dock.tsx     ├── index.ts  module.tsx  context.tsx
├── provider.tsx  context.ts           ├── controller.ts  history.ts  hooks.ts
├── hooks.ts  use-dock.ts  tabs.ts     ├── constants.ts  types.ts
├── constants.ts  theme.ts             ├── box/          the draft and its keys
├── motion.ts  utils.ts                ├── panel/        what the surface draws
├── types/        the contracts        ├── sentence/     reading text, days, choices
├── card/         commands/            └── suggestions/  ranking and grouping
├── hold/         hud/
├── items/        media/
├── operations/   residents/
├── routing/      stack/
└── status/       surface/
```

A feature folder holds everything of that feature: components, view-model hooks and logic. To read or replace a feature, start from its folder. Inside it, a component and the view-model hook only it uses share a file when together they stay readable (`surface/shell.tsx`); otherwise they sit side by side (`card/content.tsx` and `card/use-card.ts`).

### 2.4 Inside a file

- Imports, then constants, then code in reading order.
- No comments. Names carry the meaning; the docs carry the reasons. Only tool directives stay (`eslint-disable-next-line … -- reason`, `@ts-expect-error`, `webpackIgnore`).

---

## 3. The 10 Inviolable Rules

### Rule 1: Modules Meet Only at Public Barrels

A module never reaches into another module's files. When it needs another module, it imports that module's public barrel and declares it in `uses`, so the coupling is explicit and checked, like a package dependency. Looser needs go through `useModuleState()`, `definePeer()` or `globalEvents`.

- ❌ `import { createNavigator } from "../navigation/navigator"` inside `src/modules/dock/`
- ❌ `import { useNavigation } from "@/modules/navigation"` without `uses: ["navigation"]`
- ✅ `uses: ["navigation"]` in `module.tsx`, then `import { … } from "@/modules/navigation"`
- ✅ `useModuleState("dock")` or `definePeer("dock", inert)` when the peer may be absent

### Rule 2: Public Subpath Import Contract

All code imported by consumer applications must resolve through defined subpaths. Deep internal paths are strictly prohibited.

- ❌ `import { RegistryStore } from "@omerdlw/core/kernel/registry-store"`
- ✅ `import { usePage, defineModule } from "@omerdlw/core/kernel"`

### Rule 3: Server-Safe Foundation Purity

The foundation (`src/foundation`, published as `/utils`, `/recipes`, `/result`, `/events`, `/server`, `/persist`) never imports React or motion, and never touches browser globals at module scope.

- ❌ `import { useState } from "react"` inside `src/foundation/utils/`
- ✅ Keep foundation functions pure, deterministic and testable without a DOM.

### Rule 4: Motion Token Singularity

Never hardcode inline animation durations (`duration: 0.3`) or custom bezier curves inside UI components. In an app, take them from your own motion tokens (`defineMotion`, [theming §5](./guides/theming.md#5-motion-your-app-owns-every-animation)). In a first-party module, take them from the app: a module declares a motion contract and reads it with `useModuleMotion(spec)`, never shipping values of its own.

- ❌ `<m.div timing={{ duration: 0.35, ease: [0.4, 0, 0.2, 1] }} />`
- ✅ `<m.div timing={{ duration: motion.durations.fast, ease: motion.easings.enter }} />` in app code
- ✅ `<m.div {...viewProps(dockMotion.variants.fade)} />` in a module (`const dockMotion = useDockMotion()`)

### Rule 5: Stacking Belongs to the App

The framework holds no z-index ladder. A module takes its layer from the theme's `styles`; a component from its recipe. Keep the app's layers in one constant and refer to it.

- ❌ `style={{ zIndex: 140 }}` inside framework code
- ✅ `defineTheme(dockTheme, { slots, styles: { stack: { zIndex: LAYERS.DOCK } } })` in the app

### Rule 6: Result Pattern for Operations

Asynchronous workflows, Server Actions, and data mutations must never throw unhandled errors across execution boundaries. Always return `Result<T, E>` using `ok(data)` and `err(message)` from `@omerdlw/core/result`.

- ❌ `if (!id) throw new Error("Invalid ID");`
- ✅ `if (!id) return err("Invalid ID"); return ok({ success: true });`

Errors that the framework catches, such as a user callback that throws, go through `report(scope, error)` before any fallback. An empty `catch` is only for browser APIs that may throw harmlessly.

### Rule 7: Declarative Chrome (`usePage`)

Consumer applications must never handcraft ad-hoc fixed headers, floating toolbars, or sticky navigation bars in individual page views. All route chrome is declared through `usePage()`:

- ❌ Building custom `<header className="fixed top-0...">` inside every page.
- ✅ `const page = usePage({ title: "Settings", dock: { description: "User settings", icon: "solar:settings-bold" } });`

### Rule 8: Event Bus Decoupling

Cross-cutting state notifications, external data updates, or global triggers must pass through `@omerdlw/core/events` (`globalEvents`). Components must not couple directly to external transport implementations.

- ❌ Hardcoding direct listeners across isolated feature boundaries.
- ✅ `globalEvents.publish(EVENT_TYPES.STATE_CHANGE, { key, value });` and listen via `useGlobalEvent()`.

### Rule 9: Theme Decoupling

First-party modules must contain zero locked-in visual styling classes or hardcoded Tailwind colors. All visual design is expressed through theme slots (`defineThemeSpec`) and supplied by the consumer application via `ThemeProvider`.

- ❌ Hardcoding `bg-neutral-900 border-neutral-800` directly in module overlay markup.
- ✅ `className={theme.slots.card}` where `theme = useTheme(dockTheme)`.

### Rule 10: Pre-Flight Verification

Never consider a change to the package complete without running the full pipeline:

```bash
npm run verify
```

It runs `format:check`, `lint`, `type-check`, `check:architecture`, `check:structure`, `test`, `build` and `test:dist`, and must exit with code `0`.

---

## 4. Enforcement Mechanisms

| Tool                    | Command                      | Scope enforced                                                                                                                                          |
| :---------------------- | :--------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Prettier**            | `npm run format:check`       | One formatting for source, tests and docs.                                                                                                              |
| **ESLint**              | `npm run lint`               | Type-aware rules, import order, public subpaths only, the React Compiler rules (`react-hooks/*` as errors).                                             |
| **TypeScript**          | `npm run type-check`         | Strict types for `src` and `tests/types`.                                                                                                               |
| **Architecture script** | `npm run check:architecture` | Three rules: no import cycles; layers only import downwards and foundation stays framework-free; modules meet only at declared public barrels (`uses`). |
| **Structure script**    | `npm run check:structure`    | The eight rules of [§2.1](#21-the-eight-rules): units and doors, prefixes, names, mirrored tests, reference pages.                                      |
| **Node test runner**    | `npm test`                   | The test suite over foundation, react, core and modules, run on the uncompiled source.                                                                  |
| **tsup + smoke tests**  | `npm run build`, `test:dist` | ESM bundles with the React Compiler, `.d.ts` output, and 13 smoke tests against `dist`.                                                                 |

---

## 5. Decision Tree: Where Does Code Go?

```
What are you adding?
├─ Pure helper, store or scheduler (clamp, createStore)       -> src/foundation/utils/
├─ Result type or event bus addition                          -> src/foundation/result/, src/foundation/events/
├─ Recipe or class helper (defineRecipe, cn)                  -> src/foundation/recipes/
├─ Server action, route step or stored preference              -> src/foundation/server/, src/foundation/persist/
├─ Universal React hook (useStore, useClickOutside)           -> src/react/hooks/
├─ Theme or motion plumbing (defineTheme, useModuleMotion)    -> src/react/theme/
├─ A piece a module draws (button, icon, spinner, tooltip)    -> a slot in src/react/theme/parts.tsx; the app supplies it
├─ Orchestration (registry, page controller, provider)        -> src/core/kernel/, src/core/provider/
├─ Error handling and reporting (boundary, listener)          -> src/core/error/
├─ Navigation machine shared by modules                       -> src/core/navigator/
└─ First-party UI module (Dock, Ambient, Loading)        -> src/modules/<module>/
```

## 6. React Compiler and Memoization

Client entries are built with `babel-plugin-react-compiler` (infer mode). The build prints `React Compiler (client entries): N compiled, M skipped` and lists every skip.

Code must behave the same with and without the compiler: tests, SSR and consumers who bundle the source run it uncompiled. A value that reaches an effect dependency, a render-phase comparison, a `useSyncExternalStore` subscribe, a context value or a public hook return needs a stable source without the compiler (a module constant, a lazy `useState` factory, or a kept memo). A `useMemo`/`useCallback` is kept only for one of these reasons:

- stable identity that consumers subscribe to by reference (context values)
- stable identity that is part of the public hook contract (public hook returns)

Memos that only feed render output or DOM event handlers are dropped.

### Compiler exceptions

These functions are skipped by the compiler on purpose. Their memos stay hand-written.

| File                                        | Function                | Reason                                                                                                                  |
| :------------------------------------------ | :---------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| `src/core/kernel/registry/hooks.ts`         | `useShallowStable`      | Reads and writes a ref during render to keep a shallow-equal value stable; a state-based version costs an extra render. |
| `src/core/kernel/page.tsx`                  | `useModuleControllers`  | Calls each module's `page.use` hook in a loop; compiled, the loop is memoized and the hooks are skipped on re-render.   |
| `src/modules/ambient/hooks.ts`              | `useStableObject`       | Same ref-during-render pattern as `useShallowStable`.                                                                   |
| `src/modules/dock/operations/operations.ts` | `useDockOperationState` | Reads the operations ref during render.                                                                                 |

Refactoring any of these is optional work; when one compiles, re-check its memos against the rule above.
