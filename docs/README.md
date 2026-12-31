# Core — System Architecture & Documentation Map

> **Microkernel orchestration engine and first-party declarative UI modules for app-like React 19 web applications.**  
> Package: [`@omerdlw/core`](https://www.npmjs.com/package/@omerdlw/core)  
> License: `MIT`

---

## 1. The System in One Page

```
Consumer React App (RouterProvider → CoreProvider → pages)
  │ usePage({ dock, background, ... })
  ▼
@omerdlw/core/kernel (Microkernel Engine: ModuleHost, RegistryStore, Context Registry)
  │
  ├─ Topologically sorts modules according to declared dependencies (`uses: [...]`)
  ├─ Nests module context providers in deterministic order
  ├─ Renders Backdrops behind children and Overlays above children in isolated error boundaries
  └─ Reconciles route visual chrome atomically on navigation
  │
  ▼
First-Party Declarative UI Modules:
  ├─ @omerdlw/core/dock          (Floating app chrome, cards, surfaces, HUD, navigation guards)
  ├─ @omerdlw/core/ambient       (Media color extraction & dynamic canvas lighting)
  ├─ @omerdlw/core/controls      (Paired HUD action rails flanking the dock)
  └─ @omerdlw/core/media         (Unified media playback session, transport leader vs displacement)

Foundational Libraries & Primitives:
  ├─ @omerdlw/core/theme     (Theme engine: defineThemeSpec, defineTheme, ThemeProvider, useTheme)
  ├─ @omerdlw/core/result    (Functional Result<T, E> error handling: ok, err, createSafeAction)
  ├─ @omerdlw/core/events    (Cross-cutting decoupled event bus: globalEvents, EVENT_TYPES)
  ├─ @omerdlw/core/recipes (Server-safe defineRecipe, splitVariants, cn, createCn)
  ├─ @omerdlw/core/hooks     (useStore, useGlobalEvent, useClickOutside, useRequiredContext)
  ├─ @omerdlw/core/utils     (clamp, debounce, throttle, createStore, createScheduler, report)
  └─ @omerdlw/core/error     (GlobalError, ModuleError, UserError, toUserMessage)
```

---

## 2. Documentation Map

Consult these guides for reference:

### 2.1 General Architecture Guides

| Document                                              | Primary Audience       | Scope & Contents                                                                                                             |
| :---------------------------------------------------- | :--------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| **[`getting-started.md`](./getting-started.md)**      | All Developers         | Installation, styling, providers and connecting a router.                                                                    |
| **[`architecture.md`](./architecture.md)**            | Architects & Agents    | The package layer hierarchy, the file structure and its eight rules, the 10 inviolable rules, decision tree.                 |
| **[`design.md`](./guides/design.md)**                 | Designers & Developers | Why the framework ships no UI: the `components` and `icons` the app hands `ThemeProvider`, the framework icon keys, recipes. |
| **[`theming.md`](./guides/theming.md)**               | Designers & Developers | Visual customization guide: `defineThemeSpec()`, `defineTheme()`, `<ThemeProvider>`, and slot reference.                     |
| **[`custom-modules.md`](./guides/custom-modules.md)** | Advanced Developers    | Authoring custom modules via `defineModule()`, topological dependencies, and `usePage()` augmentation.                       |
| **[`testing.md`](./guides/testing.md)**               | Developers & QA        | Running the test suite, `happy-dom` harness (`renderHook`, `Themed`), and downstream component testing.                      |

### 2.2 Reference — [`reference/`](./reference/README.md)

| Page                                               | What it covers                                                                                                     |
| :------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------- |
| **[`kernel.md`](./reference/kernel.md)**           | `usePage()`, `defineModule()`, transactional registry (sources, priority, lifecycles), topological sorting, peers. |
| **[`dock.md`](./reference/dock.md)**               | The framework chrome: cards, surfaces, HUD, operations, status overlays, guards, navigation, theming.              |
| **[`media.md`](./reference/media.md)**             | The unified media transport session behind dock controls; playback leader vs audible displacement.                 |
| **[`ambient.md`](./reference/ambient.md)**         | Media color extraction → OKLCH dynamic canvas illumination.                                                        |
| **[`controls.md`](./reference/controls.md)**       | Paired control rails beside the dock, hotkeys, page controls.                                                      |
| **[`error.md`](./reference/error.md)**             | Hierarchical boundaries, diagnostic `report()` sink, deduplicating reporter, user-safe messages.                   |
| **[`result.md`](./reference/result.md)**           | Functional `Result<T, E>` pattern, `ok()`, `err()`, safe server actions.                                           |
| **[`navigation.md`](./reference/navigation.md)**   | Exit holds, payloads for the next page, back-button holds, prefetch.                                               |
| **[`scene.md`](./reference/scene.md)**             | Page enter/exit steps and shared element handoff.                                                                  |
| **[`action.md`](./reference/action.md)**           | One definition per user action: dock command, shortcut, Spotlight.                                                 |
| **[`spotlight.md`](./reference/spotlight.md)**     | Cmd+K in a dock surface: sentences with blanks and the app's actions.                                              |
| **[`data.md`](./reference/data.md)**               | Cached queries, background refresh, event invalidation, prefetch.                                                  |
| **[`server.md`](./reference/server.md)**           | Server actions and route handlers built from steps.                                                                |
| **[`preferences.md`](./reference/preferences.md)** | Saved user choices: storage adapters, versions, cookies read on the server.                                        |
| **[`provider.md`](./reference/provider.md)**       | `CoreProvider`, the component that installs the modules.                                                           |
| **[`theme.md`](./reference/theme.md)**             | Theme specs, `ThemeProvider`, `useTheme`.                                                                          |
| **[`hooks.md`](./reference/hooks.md)**             | Universal React hooks.                                                                                             |
| **[`events.md`](./reference/events.md)**           | The event bus and its core events.                                                                                 |
| **[`recipes.md`](./reference/recipes.md)**         | Server-safe variants and class names.                                                                              |
| **[`utils.md`](./reference/utils.md)**             | Stores, scheduling, helpers, motion mechanics.                                                                     |

---

## 3. Find It Fast (by Task)

| I want to…                                                               | Read                                                                                                                                         |
| :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| Install and set up the package in an app                                 | [`getting-started.md`](./getting-started.md)                                                                                                 |
| Add a page with a title, icon, and background                            | [`getting-started.md §5`](./getting-started.md#5-building-your-first-route-with-usepage) → [`dock.md §3`](./reference/dock.md#3-quick-start) |
| Restyle a module with custom Tailwind classes                            | [`theming.md`](./guides/theming.md)                                                                                                          |
| Build an interactive onboarding tour or custom module                    | [`custom-modules.md`](./guides/custom-modules.md)                                                                                            |
| Open a sheet and await its result                                        | [`dock.md §8`](./reference/dock.md#8-surfaces)                                                                                               |
| Block navigation when leaving a dirty form                               | [`dock.md §12`](./reference/dock.md#12-navigation-guards-and-transactions)                                                                   |
| Display progress for a long background operation                         | [`dock.md §9.4`](./reference/dock.md#94-operations)                                                                                          |
| Play audio synchronized to background media                              | [`media.md`](./reference/media.md)                                                                                                           |
| Dynamically tint the canvas based on an image                            | [`ambient.md`](./reference/ambient.md)                                                                                                       |
| Add action buttons beside the floating dock                              | [`controls.md`](./reference/controls.md)                                                                                                     |
| Change how the dock or spotlight animate (tempo, curves, reduced motion) | [`theming.md §5`](./guides/theming.md#5-motion-your-app-owns-every-animation)                                                                |
| Animate an element with hardware GPU acceleration                        | [`utils.md §2`](./reference/utils.md#2-motion-mechanics), [Rule 4](./architecture.md#rule-4-motion-token-singularity)                        |
| Write a robust, type-safe Server Action                                  | [`result.md`](./reference/result.md)                                                                                                         |
| Run tests or write a new unit/integration test                           | [`testing.md`](./guides/testing.md)                                                                                                          |
| Resolve an architecture or lint boundary failure                         | [`architecture.md §4`](./architecture.md#4-enforcement-mechanisms)                                                                           |

---

## 4. Working in the Codebase

1. **Before writing code:** Read [`architecture.md`](./architecture.md) for import restrictions and the 10 inviolable rules, plus the module guide for any unit you touch.
2. **Finding your way:** Each module guide opens with an _At a Glance_ table and ends with a _File Map_; use them instead of grepping whole directories.
3. **Modifying a module:** Update its documentation in the same commit (documentation is treated as code).
4. **Before committing:** Run the pre-flight suite:
   ```bash
   npm run verify
   ```
   All checks must exit `0`.

---

## 5. Conventions Used in These Docs

- Package imports use `@omerdlw/core/*` (e.g., `@omerdlw/core/kernel`, `@omerdlw/core/dock`).
- "Page API" refers to `usePage(...).modules.<id>`; "peer" refers to a module consumed via `definePeer` / `useModuleState`.
- Configuration tables list **defaults**; if a default is not stated, the option is optional and defaults to undefined.
- When documentation and source code disagree, **the code wins** — fix the documentation immediately.
