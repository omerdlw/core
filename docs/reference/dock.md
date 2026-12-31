# Dock — `@omerdlw/core/dock`

> **Read this first if you need to:** show a page title/icon/banner, open a sheet or wizard, block navigation, show progress or an error, add toolbar buttons, or understand why the bottom card does what it does.

## 1. At a glance

|                    |                                                                                                                                                            |
| :----------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Import**         | `import { … } from "@omerdlw/core/dock"` (barrel only, no deep imports from `src/app` or `src/features`)                                                   |
| **Module id**      | `dock` (`dockModule`, installed by `CoreProvider` through `defaultModules`)                                                                                |
| **Renders**        | `Dock` overlay, portalled to `document.body`, DOM id `dock-card-stack`                                                                                     |
| **Registry type**  | `dock` (key policy `path`, lifecycle `route`, cleanup delay 600 ms, entries merged by priority)                                                            |
| **Page slice**     | `usePage({ dock: {…} })` → controller `page.modules.dock`                                                                                                  |
| **Peers (`uses`)** | `action`, `media`, `navigation` (optional; inert stand-ins when absent, a private navigator for `navigation`)                                              |
| **Theme**          | `dockTheme` slots in `src/config/dock.module.theme.ts`                                                                                                     |
| **Events it owns** | `DOCK_STATUS_SET`, `DOCK_STATUS_CLEAR`, `DOCK_GUARD`, `DOCK_NOT_FOUND`, `DOCK_NAVIGATE_START` / `DOCK_NAVIGATE` / `DOCK_NAVIGATE_END`, `DOCK_UPDATE_BADGE` |
| **CSS output**     | `--dock-h` on `<html>` (dock height + 16 px buffer)                                                                                                        |
| **Tests**          | `tests/modules/dock/`                                                                                                                                      |

## 2. Mental model

The framework has **no header or nav bar** ([Rule 7](../architecture.md#rule-7-declarative-chrome-usepage)). Every page is a **card** in a floating stack at the bottom of the screen.

```
          ┌────────────────────────────┐   ← backdrop (expanded / overlay only)
          │       breadcrumbs card       │   ← "companion" card above the stack
          ├────────────────────────────┤
          │  TOP CARD  (what you see)  │   ← route card, surface, status, HUD …
          │  ghost card behind it      │   ← other registered pages (collapsed)
          │  ghost card behind that    │
          └────────────────────────────┘
```

Three ideas explain everything else:

1. **Cards come from the registry.** A page registers a card (`usePage({ dock })`, `useDockRegistration`, or static entries in `src/app/registry.tsx`). The card whose `path` matches the URL is the active item. Expanding the stack lists all registered cards and turns it into a navigator.
2. **One thing owns the top card at a time ("attention").** Surface, status, HUD, operation and the plain route all compete; the highest priority wins (see [§7](#7-attention-who-owns-the-top-card)).
3. **Navigation goes through the dock.** `navigate()` runs guards, records scroll/focus so "back" restores position, tracks a transaction (timeout, supersession), and prefetches on hover intent. The transaction is a trip of the [navigation module](./navigation.md) when it is installed.

## 3. Quick start

### 3.1 Give a page its card

```tsx
"use client";
import { usePage } from "@omerdlw/core/kernel";

export function SettingsClient() {
  usePage({
    title: "Settings", // becomes dock.title unless dock.title is set
    dock: {
      description: "Account & privacy",
      icon: "solar:settings-bold",
    },
  });
  return <main>…</main>;
}
```

`usePage` registers the card at the current pathname and removes it when the route goes away (lifecycle `route`). Static cards that exist on every page (Home, Account) live in `src/app/registry.tsx`:

```ts
export const APP_REGISTRY_ENTRIES = [
  {
    type: "dock",
    items: {
      "/": {
        title: "Home",
        icon: "solar:home-2-bold",
        name: "home",
        path: "/",
      },
    },
  },
];
```

### 3.2 Open a surface (sheet) and wait for the result

```tsx
const { openSurface } = useDockActions();

const result = await openSurface({
  component: InviteForm,
  props: { teamId },
  title: "Invite teammate",
  icon: "solar:user-plus-bold",
});
if (result?.success) refresh();
```

The promise resolves when the surface closes. Close it from inside with `close({ success: true, data })`.

### 3.3 Block navigation while a form is dirty

```tsx
usePage({
  dock: {
    title: "Edit profile",
    guard: { when: isDirty, message: "Discard your changes?" },
  },
});
// or, from any component:
useDockGuard({ when: isDirty, message: "Discard your changes?" });
```

### 3.4 Report progress

```tsx
const { operations } = useDockActions();
await operations.run(
  { label: "Uploading photos", labels: { done: "Photos uploaded" } },
  async ({ signal, update }) => {
    for await (const done of upload(files, { signal }))
      update({ progress: done });
  },
);
```

Nothing opens. The dock says what started, keeps a progress ring at its edge, says when it is done and lets it go.

### 3.5 Show an error / toast-like status from anywhere (even outside React)

```ts
import { globalEvents } from "@omerdlw/core/events";
import { DOCK_EVENTS } from "@omerdlw/core/dock";

globalEvents.emit(DOCK_EVENTS.STATUS_SET, {
  type: "SAVED",
  title: "Saved",
  description: "Profile updated",
  icon: "solar:check-circle-bold",
  duration: 2500,
});
```

## 4. Capability matrix

| Capability      | What you get                                                                                       | API                                                                                            | Section                                       |
| :-------------- | :------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------- | :-------------------------------------------- |
| Route card      | Title, description, icon, banner, badge, icon overlay, per-state styles, custom width, custom body | `usePage({ dock })`, `useDockRegistration`, `useDockConfig`, `useDockBanner`, registry entries | [§6](#6-route-cards-and-the-page-slice)       |
| Toolbar actions | Buttons on the card (order, tone, badge, tooltip, hide)                                            | `dock.actions`, `useDockContextActions`, `defineDockAction`                                    | [§10](#10-contextual-actions)                 |
| Surfaces        | The card grows into a sheet; promise result; stack; drag/swipe/Esc dismissal; focus trap & restore | `openSurface`, `defineSurface`, `useSurface`, `dock.surfaces`                                  | [§8](#8-surfaces)                             |
| HUD             | Transient heads-up card (selection mode, undo, progress)                                           | `defineHud`, `useHud`, `useDockHud`                                                            | [§9](#9-hud)                                  |
| Operations      | Long-running task with progress, cancel and a HUD                                                  | `operations.*`                                                                                 | [§9.4](#94-operations)                        |
| Status overlays | Errors, offline, 404, guard confirmation, custom statuses; persisted across reloads                | `DOCK_EVENTS.STATUS_SET`, `APP_ERROR`, `API_ERROR`, `createErrorStatus`…                       | [§11](#11-status-overlays)                    |
| Guards          | Block in-app navigation and tab close                                                              | `useDockGuard`, `dock.guard`, `registerGuard`                                                  | [§12](#12-navigation-guards-and-transactions) |
| Navigation      | Guarded `navigate`, transactions, prefetch on intent, route policy                                 | `useDockActions().navigate`                                                                    | [§12](#12-navigation-guards-and-transactions) |
| Continuity      | Scroll/focus snapshots per path, return to a path                                                  | `continuity.*`                                                                                 | [§13](#13-continuity)                         |
| Breadcrumbs     | Auto-generated from the URL, overridable                                                           | `defineBreadcrumb`, `BreadcrumbConfig`                                                         | [§14](#14-breadcrumbs)                        |
| Media           | Play/pause icon, controls (seek, ±10 s, volume, loop, speed, PiP) while a media session exists     | `media` module                                                                                 | [§15](#15-media-integration)                  |
| Geometry        | Live height/width, `--dock-h`, `useDockHeight`                                                     | `useDockHeight`, `useDockDimensions`                                                           | [§16](#16-layout-and-geometry)                |
| Theming         | 150 style slots, zero hard-coded classes                                                           | `dockTheme`                                                                                    | [§17](#17-theming)                            |

## 5. Public API reference

Everything below is exported from `@omerdlw/core/dock`. Anything not listed is internal (see [§19](#19-file-map)).

### 5.1 Installation and state

| Export                                           | Kind      | Notes                                                                                                                                                                                   |
| :----------------------------------------------- | :-------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `dockModule`                                     | module    | `defineModule` definition; list it in `CoreProvider modules`.                                                                                                                           |
| `Dock`                                           | component | The overlay. Mounted by the module host, not by you.                                                                                                                                    |
| `DockProvider`                                   | component | Owns the state store, actions, guards registry, scheduler. Props: `breadcrumbConfig`, `mediaAction`, `notFoundAction`, `scheduler` (see below).                                         |
| `useDockActions()`                               | hook      | **Stable** `DockActions` object (never re-renders on state change). Needs `DockProvider`, otherwise throws.                                                                             |
| `useDockState()`                                 | hook      | Whole `DockState` (re-renders on every change; prefer a selector).                                                                                                                      |
| `useDockSelector(selector, isEqual = Object.is)` | hook      | Memoized slice of `DockState`.                                                                                                                                                          |
| `useDock()`                                      | hook      | The **view controller** (items, expansion, hover, guarded navigate, transactions). Built once, by the dock itself. Do not call it in pages.                                             |
| `useDockHeight()`                                | hook      | `{ dockHeight, restHeight, padding: { paddingBottom } }`. Use `padding` so content is never hidden behind the dock, `restHeight` so the page keeps still while something is open on it. |
| `useDockDimensions()`                            | hook      | `{ height, width, isSurface }` of the active card.                                                                                                                                      |

`DockProvider` props (only needed if you wrap or replace the provider in your own module definition; `defaultModules` passes none):

| Prop               | Type               | Effect                                                                                                                                                                              |
| :----------------- | :----------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `breadcrumbConfig` | `BreadcrumbConfig` | Root crumb, `resolveSegment`, `resolvePath` (see [§14](#14-breadcrumbs)).                                                                                                           |
| `mediaAction`      | `ComponentType`    | Extra component stacked next to the card's inline action while media plays. The built-in media controls already take the top card's action slot (see [§15](#15-media-integration)). |
| `notFoundAction`   | `ComponentType`    | Rendered as the action of the 404 status (for example a "Back home" button).                                                                                                        |
| `scheduler`        | `DockScheduler`    | Inject a deterministic scheduler (tests). Default: `createDockScheduler()`.                                                                                                         |

### 5.2 Registering cards

| Export                                    | Signature                                                                                                                                                      | Notes                                                                                                                                        |
| :---------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- |
| `usePage({ dock })`                       | from `@omerdlw/core/kernel`                                                                                                                                    | Preferred. See [§6](#6-route-cards-and-the-page-slice).                                                                                      |
| `useDockRegistration(config, options?)`   | `(DockPageConfig \| null, RegistryMetadata & { enabled? })`                                                                                                    | Register a card outside `usePage` (for example a layout-level account card). `options.priority` / `source` decide who wins on the same path. |
| `useDockBanner(banner, options?)`         | `(string \| DockBannerInput \| null, { path?, position?, size?, opacity?, repeat? })`                                                                          | Register only a banner image for a path.                                                                                                     |
| `useDockConfig(configOrTitle?, options?)` | returns `{ activeItem, expanded, dockHeight, pathname, navigate, openSurface, closeSurface, closeAllSurfaces, setHud, clearHud, setExpanded, setSearchQuery }` | Legacy convenience: registers a card **and** returns a small action bag. `useDockConfig("Title")` is shorthand for `{ title }`.              |

### 5.3 Surfaces

| Export                                                                | Kind      | Notes                                                                                                                                                                                                                                                                                      |
| :-------------------------------------------------------------------- | :-------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineSurface<Props>(def)`                                           | builder   | `Props` types `open`, the factory and the functions of the props (`title`, `description`, `icon`, `resident`). Returns a factory `(props, overrides) → SurfaceDescriptor` plus `.open(openSurface, props)`, `.use()`, `.config`, `.id`, `.component`.                                      |
| `lazySurface(() => import("./x.surface").then((m) => m.xSurface))`    | builder   | A surface whose module loads on first `open` or `preload`. `open(openSurface, props?, overrides?)`, `preload()`, `shows(component)`. A failed load is tried again. `{ id }` as second argument lets a resident come back after a reload ([§8.7](#87-residents-surfaces-you-can-put-away)). |
| `preloadOnIntent(surfaces, target)`, `useSurfacePreload(...surfaces)` | helpers   | Preload lazy surfaces on the first pointer, key, touch or focus event.                                                                                                                                                                                                                     |
| `useSurface(defOrId?)`                                                | hook      | With a definition: `[open, { close, closeAll, isOpen, surfaceStack }]` (also as properties `open`, `close`, …). Without: `{ openSurface, closeSurface, closeAllSurfaces, surfaceStack }`.                                                                                                  |
| `createSurfaceEntryDefinition`, `createInlineSurfaceEntry`            | factories | Lower-level entry factories (what `defineSurface` is built on).                                                                                                                                                                                                                            |
| `DockSurfaceAction`                                                   | component | `<DockSurfaceAction>{node}</DockSurfaceAction>` sets the surface's bottom action slot.                                                                                                                                                                                                     |
| `DockSurfaceExtension`                                                | component | Shelf item below the surface. Props: `id`, `align` (`left` \| `center` \| `right`), `order`, `className`, `unstyled`, `children`.                                                                                                                                                          |
| `DockSurfaceHeaderButton`                                             | component | Button in the surface header. Props: `icon`, `onClick`, `disabled`, `ariaLabel`, `className`, `children` (text variant).                                                                                                                                                                   |
| `useSurfaceHeader()`                                                  | hook      | Returns `(patch) ⇒ void`; `patch.headerAction` sets the header action node.                                                                                                                                                                                                                |
| `useSurfaceAction(node)`                                              | hook      | Same as `DockSurfaceAction`, as a hook.                                                                                                                                                                                                                                                    |
| `useSurfaceId()`, `useSurfaceDimensions()`                            | hooks     | Id and `{ width }` of the surface you render in.                                                                                                                                                                                                                                           |

### 5.4 HUD, actions, breadcrumbs, guards, status

| Export                                                                         | Kind                   | Notes                                                        |
| :----------------------------------------------------------------------------- | :--------------------- | :----------------------------------------------------------- |
| `defineHud(def)`, `useHud(def?)`, `useDockHud(descriptor)`                     | builder / hooks        | See [§9](#9-hud).                                            |
| `defineDockAction(def)`, `useDockContextActions(actions)`                      | builder / hook         | See [§10](#10-contextual-actions).                           |
| `defineBreadcrumb(def)`                                                        | builder                | `.use(props?, overrides?)` registers an override for a path. |
| `useDockGuard(opts)`, `createDockGuardRegistry()`                              | hook / factory         | See [§12](#12-navigation-guards-and-transactions).           |
| `createErrorStatus`, `createGuardStatus`, `ErrorActions`, `GuardActions`       | factories / components | Build status descriptors and their action rows.              |
| `DOCK_EVENTS`, `DOCK_HUD_PRIORITY`, `DOCK_HUD_RENDER_MODE`, `DOCK_HUD_VARIANT` | constants              | Event names and HUD enums.                                   |

### 5.5 Building blocks for custom surface content

| Export                                                                         | Notes                                                                                                                                                                                                                                                                        |
| :----------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DockCardHeader`, `DockCardBanner`, `DockIcon`, `DockTitle`, `DockDescription` | The same pieces the route card uses.                                                                                                                                                                                                                                         |
| `useDockActionClass()`                                                         | Returns `(options?) ⇒ className` for buttons that must look like dock actions (`variant`, `className`, `tone`). Needs the theme.                                                                                                                                             |
| `isValidBannerUrl(value)`                                                      | Banner URL guard (rejects unsafe/empty values).                                                                                                                                                                                                                              |
| `useDockMotion()`                                                              | The app's dock motion (retimed by its tempo, or reduced), for surface content that should move like the dock: `useDockMotion().variants.fade`, `.transitions.text`, …                                                                                                        |
| `dockTheme`                                                                    | The theme spec (for `defineTheme`).                                                                                                                                                                                                                                          |
| Types                                                                          | `DockItem`, `DockPageConfig`, `DockPageApi`, `DockActions`, `DockState`, `DockActionDescriptor`, `SurfaceDescriptor` / `SurfaceEntry`, `SurfaceResult`, `DockHudDescriptor`, `DockOperation`, `DockGuardDefinition`, `BreadcrumbConfig`, … (`export type * from "./types"`). |

## 6. Route cards and the page slice

### 6.1 `DockPageConfig` (the `dock` key of `usePage`)

| Field                                    | Type                                                                    | Meaning                                                                                                                                                                                                                                 |
| :--------------------------------------- | :---------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `title`, `description`                   | `string \| ReactNode`                                                   | Header text. `title` falls back to the page-level `title`.                                                                                                                                                                              |
| `icon`                                   | icon name your `Icon` draws (`"solar:home-2-bold"`), image URL, or node | Card icon.                                                                                                                                                                                                                              |
| `iconOverlay`                            | `{ icon, title?, onClick? }`                                            | Small badge on the icon.                                                                                                                                                                                                                |
| `badge`                                  | `ReactNode`                                                             | Badge on the card. Update it live with `globalEvents.emit(DOCK_EVENTS.UPDATE_BADGE, { key: card.name.toLowerCase(), value, color? })` (`value` `null`/`""` hides it); needs `name`.                                                     |
| `banner` / `bannerUrl`                   | `string \| { url, position, size, repeat, opacity }`                    | Header banner. Object form is flattened to `bannerUrl` + `banner*`. Individual fields: `bannerPosition`, `bannerSize`, `bannerRepeat`, `bannerOpacity`.                                                                                 |
| `style`                                  | `DockVisualStyleInput`                                                  | Per-card overrides for `card`, `icon`, `title`, `description` (`className`, CSS, `scale`, `size`), plus `active` / `inactive` / `hover` variants, `background`, `borderColor`. Merged section by section across registrations.          |
| `className`, `width`                     |                                                                         | Extra class; card width in px (clamped to the viewport).                                                                                                                                                                                |
| `component`, `content`, `props`          |                                                                         | Replace the card body with your own component/node.                                                                                                                                                                                     |
| `action`, `headerAction`                 | `ReactNode \| ComponentType`                                            | Inline action under the header / in the header. Shown only on the card that owns the current path (or overlay cards).                                                                                                                   |
| `actions`                                | `Partial<DockActionDescriptor>[]`                                       | Toolbar actions while the page is mounted ([§10](#10-contextual-actions)).                                                                                                                                                              |
| `guard`                                  | `{ when: boolean, message?, onBlock? }`                                 | Navigation guard while the page is mounted ([§12](#12-navigation-guards-and-transactions)).                                                                                                                                             |
| `surfaces`                               | `Record<string, SurfaceDef \| Component>`                               | Named surfaces opened with `page.modules.dock.surface("key", props)`.                                                                                                                                                                   |
| `name`                                   | `string`                                                                | Stable name used for search and active-item matching.                                                                                                                                                                                   |
| `path`, `targetPath`                     | `string`                                                                | `path` defaults to the current pathname. `targetPath` is where clicking navigates when it differs from `path`.                                                                                                                          |
| `isLoading`                              | `boolean`                                                               | Show the loading skeleton card.                                                                                                                                                                                                         |
| `isOverlay`, `dismissible`               | `boolean`                                                               | Overlay cards dim the page and ignore outside clicks.                                                                                                                                                                                   |
| `isTransient`                            | `boolean`                                                               | The card is only passing (a search opened on the page's own card, for example): `restHeight` keeps the height from before it.                                                                                                           |
| `dockPolicy`                             | `{ clearTransientState?, dismissSurfaces?, prefetch? }`                 | Route policy used when navigating **to** this card ([§12.4](#124-route-policy)).                                                                                                                                                        |
| `keepWhenDescendant`, `prefetchDisabled` | `boolean \| (activePath, item) => boolean`, `boolean`                   | By default a card whose path is a **prefix of the active path** (an ancestor, except `/`) is removed from the stack so the same section is not shown twice; `keepWhenDescendant` keeps it. `prefetchDisabled` opts out of prefetch.     |
| `stackOrder`                             | `number`                                                                | Where the card sits in the stack under the active card, ascending from the card nearest to it. Cards without one keep registration order at `0`, and `/` falls back to last. Use a negative value to pull a card toward the active one. |
| `registry`                               | `RegistryMetadata`                                                      | `priority`, `source`, `lifecycle`, … for this registration.                                                                                                                                                                             |

How `usePage` turns the slice into registry entries (`dockModule.page`):

1. `selectPageDock` builds the slice (title fallback, banner flattening). It returns `null` when neither `dock` nor `title` is set.
2. `toDockEntries` strips behaviour-only fields (`actions`, `guard`, `surfaces`, `isLoading`). If nothing visual is left, **no card is registered**; the page only gets behaviour. Otherwise it registers one entry keyed by `path` (default: current pathname).
3. `validateDockEntry` checks field types (for example `path` must start with `/`, `width` must be a number); invalid entries are reported and rejected in `strict` mode.
4. When several sources register the same path, `mergeDockEntries` shallow-merges them low → high priority; `style` is merged per section (`card`, `icon`, `title`, `description`).

### 6.2 `page.modules.dock`

`usePage(...).modules.dock` is `DockPageApi`: every `DockActions` method **plus**

| Member                      | Description                                                                                                                                                               |
| :-------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| `set(dock)`                 | Replace the dock slice at runtime (`page.set({ dock })`).                                                                                                                 |
| `surface(keyOrDef, props?)` | Open `dock.surfaces[key]`, or a definition/factory/component directly. Accepts a `defineSurface` result (uses its `.open`), a factory, a descriptor, or a bare component. |

### 6.3 Active item resolution

The active card is chosen from registered items in this order: a selected data-source item → exact `path` / `targetPath` match → longest path-prefix match → first item. On a 404 page only `/` and the not-found card are listed. While a navigation transaction is pending, the card for the **destination** is used, with its action, so the dock changes before the route does and takes its new height once.

When the path changes and no card claims it yet (only `/` as a prefix, or the first item), the dock **holds the previous card** on top instead of falling back to Home. This covers a `loading.tsx` boundary or a slow fetch before the new page's `usePage` registers. The held card carries `isRoutePending: true` and stays even if its own registration is gone. The hold lasts while the navigation is in flight plus `DOCK_PENDING_ROUTE_HOLD_MS` (2.5 s) after it commits. If no card arrives by then, the usual fallback applies. The first page load has nothing to hold.

## 7. Attention: who owns the top card?

`resolveDockAttention` scores each candidate and the highest wins. A new candidate with a higher score takes over immediately; when it goes away the next one returns.

| Kind                 | Score   | Condition                                                    |
| :------------------- | :------ | :----------------------------------------------------------- |
| Surface              | 400     | a surface is open                                            |
| Status overlay       | 300 + p | status with `isOverlay` (error, offline, guard, 404, custom) |
| Operation            | 250 + p | a pending operation                                          |
| HUD                  | 200 + p | an active HUD                                                |
| Status (non-overlay) | 75 + p  | for example "back online"                                    |
| Route                | 0       | default                                                      |

`p` is the status/HUD/operation priority clamped to 0–99, so priorities never cross a band. HUD priorities: `DEFAULT 0`, `CONTEXTUAL 10`, `MEDIA 15`, `SELECTION 20`, `TASK_PROGRESS 30`, `CRITICAL 50` (`DOCK_HUD_PRIORITY`).

Besides the top card, `resolveDockScene` decides the **companion** card above the stack: breadcrumbs when the stack is expanded, not an overlay, and the path has more than one crumb.

## 8. Surfaces

A **surface** is the dock's sheet: the top card shrinks its header, expands a body, and your component renders inside. It resolves a promise with a result when it closes.

A surface opened on top of another one enters as its own layer with `scene.layer` (states `enter`, `visible`, `hidden`, `exit`; `custom` is `1` on push and `-1` on pop). The surface underneath stays mounted and hidden, so it keeps its state, and comes back when the top one closes. Each surface's header row (back, its action, close) is its own layer too, so headers crossfade with their surfaces instead of swapping in place.

### 8.1 Opening

```ts
const result = await openSurface(input, options?)
```

`input` can be a `SurfaceDescriptor`, a factory made by `defineSurface`, a component, or a React element. Components can also be passed in the descriptor (`component` + `props`). Invalid input resolves `{ success: false, error }` (code `DOCK_SURFACE_INVALID_COMPONENT`) and reports instead of throwing.

Opening a surface collapses and clears the expanded stack, remembers the focused element (restored on close), and pushes the new surface on a **stack**: only the top surface is interactive; earlier ones stay mounted but `inert` and hidden.

### 8.2 `SurfaceDescriptor`

| Field                                                                  | Default           | Meaning                                                                                                                                                                                                   |
| :--------------------------------------------------------------------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `component` + `props` / `content` / `node` / `element`                 |                   | What to render. One of them is required.                                                                                                                                                                  |
| `title`, `description`, `icon`, `header: { title, description, icon }` |                   | Header. `descriptionMaxLines` defaults to 2.                                                                                                                                                              |
| `id`                                                                   |                   | Identity for `useSurface(id)`.                                                                                                                                                                            |
| `action`, `showAction`                                                 | `null`            | Action under the body; `showAction: true` forces it visible.                                                                                                                                              |
| `trailing`, `headerAction`, `badge`                                    |                   | Header slots.                                                                                                                                                                                             |
| `extensions`                                                           | `[]`              | Shelf items under the card (`SurfaceExtension`, element, or array).                                                                                                                                       |
| `closeLabel`                                                           | `"Close surface"` | Accessible label of the close button.                                                                                                                                                                     |
| `width`                                                                | card width        | Number (px) or CSS size; clamped to the viewport.                                                                                                                                                         |
| `dismissible`                                                          | `true`            | `false` removes the close button, outside-click and Esc dismissal.                                                                                                                                        |
| `allowSwipeDismiss`                                                    | `true`            | Drag down to dismiss (ignored on inputs, sliders, `[data-no-surface-drag]`, `[data-lenis-prevent]`).                                                                                                      |
| `autoFocus`                                                            | `true`            | Focus the first control when the surface opens. `false` puts focus on the surface itself, so no control looks picked and Tab goes to the first one. An element with `data-dock-autofocus` wins over both. |
| `skipActionDismiss`                                                    | `true`            | Skip the "dismiss action" opening phase.                                                                                                                                                                  |
| `minimized`                                                            | `false`           | Start at the dock's edge without opening ([§8.7](#87-residents-surfaces-you-can-put-away)). Implies `resident`.                                                                                           |
| `resident`                                                             | `null`            | Keep the surface when it is dismissed ([§8.7](#87-residents-surfaces-you-can-put-away)).                                                                                                                  |
| `syncWithUrl`, `urlKey`                                                | `false`           | Mirror the open state in `?surface=<value>` ([§8.5](#85-url-sync)).                                                                                                                                       |
| `onClose(result)`                                                      |                   | Called once when the surface is released.                                                                                                                                                                 |

### 8.3 What a surface component receives

Your component gets these props (plus your own `props`, which win on conflicts):

`close(result?)`, `closeAll(result?)`, `minimize()`, `surfaceWidth`.

### 8.4 Results and closing

`SurfaceResult` is `unknown`, by convention:

```ts
{ success: boolean; data?: unknown; cancelled?: boolean; reason?: string; error?: unknown }
```

The dock itself closes surfaces with these reasons: `"dock"` (route change, programmatic close from navigation), `"browser-back"`, `"unmount"` (provider unmounted), `"guard"` (user chose to stay). A user closing with the X, Esc, swipe or backdrop resolves `null`/`undefined` unless your component calls `close(result)`. Always treat a falsy result as "dismissed".

Focus returns to the element that opened the surface after the last surface closes, except for `browser-back`, `dock`, `unmount`.

`surfacePhase` in `DockState` reports the surface lifecycle (`DOCK_SURFACE_PHASE`). The dock opens and closes surfaces without phase timers: a surface is `open` as soon as it mounts and `idle` once the last one is released, and the layers carry the animation.

### 8.5 URL sync

`syncWithUrl: true` (or `urlKey: "x"`, or `syncWithUrl: "x"`) pushes `?surface=<value>` (`open` when nothing else is given) with `history.pushState`, and stores `{ dockSurface: { value } }` in history state. On close the previous `surface` value is restored (or the param removed). Pressing browser back while such a surface is open closes **all** surfaces with reason `browser-back`.

### 8.6 Slots inside surface content

```tsx
function InviteForm({ close }) {
  const dockMotion = useDockMotion();
  return (
    <>
      <DockSurfaceHeaderButton icon="solar:question-circle-bold" onClick={openHelp} />
      <DockSurfaceExtension id="invite-tabs" align="center"><Tabs … /></DockSurfaceExtension>
      <DockSurfaceAction><Button onClick={() => close({ success: true })}>Send</Button></DockSurfaceAction>
      <m.ul {...viewProps(dockMotion.variants.fade)}>…</m.ul>
    </>
  );
}
```

Extensions declared in the descriptor and those mounted via `<DockSurfaceExtension>` are merged by `id` (mounted wins) and sorted by `order`. They appear only while the body is visible.

### 8.7 Residents (surfaces you can put away)

A surface with `resident` does not close when the user dismisses it. It is put away: a small button stays on the dock's edge (slots `residents`, `residentSide`, `resident`, `residentContent`, `residentTarget`), the component stays mounted and keeps running, and a click brings it back as it was. It outlives the page that opened it, and a reload too. The promise from `openSurface` stays pending until the surface really closes.

```tsx
export const seatHold = defineSurface({
  id: "seat-hold",
  component: SeatHold,
  resident: { key: "seat-hold", label: "Held seats" },
  title: "Choose seats",
});

function SeatHold({ close, minimize }) {
  const [seats, setSeats] = useSurfaceState("seats", []);
  const announce = useSurfaceAnnounce();
  const left = useCountdown(() => announce("Last minute for your seats"));
  useSurfaceResident(<Time left={left} />, { when: seats.length > 0 });
  …
}
```

- `resident: true` is enough. `key` makes a second `openSurface` with the same key bring the resident back (and return the same promise) instead of opening a copy. `label` is the button's accessible name, else the title. Pass a function of the props for one resident per item: `({ movie }) => ({ key: movie.id, label: movie.title })`.
- `useSurfaceResident(node, { when, discard })` draws the button from inside the surface, so it can show live content. Without it the button shows the surface's `icon`. While `when` is `false` there is nothing worth keeping, and dismissing closes the surface as usual.
- Escape, the backdrop, swipe down, a route change and the `minimize` prop put it away. `close(result)` and the header's close button really close it, also while it is put away, so a hold that runs out can end itself. Use the `close` prop, not `useDockActions().closeSurface()` without an id, which closes whatever is open.
- `useIsSurfaceResident()` tells the surface whether it is put away now.
- Imperative: `minimizeSurface()` (`false` when the bottom surface has no `resident`, `when` is `false` or every place is taken; the dismissal then closes as usual) and `restoreSurface(id)`. `state.residentSurfaces` lists them.
- Two fit on the left, two on the right, and above the dock as many as its width takes, from one to five (filled in this order: right, left, right, left, then above from left to right; the first of a side sits next to the dock). The room above is the dock's width divided by the button's `min-width` and the gap, less one so a message has somewhere to grow; when all of them share one row, as on a phone, the four beside the dock count too. When the dock gets narrower the last ones run unseen, and come back to their places when it widens. Each keeps its place while others come and go, when it is brought back and put away again, and after a reload. `residentSide` has `data-side`. The row above is empty while a surface is open or the stack is expanded, since the dock covers it. `scene.resident` variants can be functions of the side, so a button can come out from behind the dock in its own direction.
- `minimized: true` starts a surface at the edge without opening it: `rideSurface.open(openSurface, props, { minimized: true })`. The open surface, the focus and the URL stay as they are. When every place is taken it runs unseen and takes the next free one. An open surface keeps its place until it closes.
- Restoring one while another surface is open puts that one away, or closes it when it is not a resident. A surface opened on top of a resident is closed when the resident is put away.
- Motion: `scene.resident` for the button and `scene.residentContent` for what it shows (`hidden`, `visible`, `exit`), opacity only when they are not set.

**Moving and discarding by hand.** The user arranges the buttons, and the arrangement stays after a reload and in every tab:

- Dragging a button to another place moves it there. Dropped on another button it takes that place: the other one moves outward when its side has room, otherwise the two trade places. A free place shows `residentTarget` meanwhile. Dropped anywhere else, or with Escape, it goes home. The place an open surface will return to stays its own.
- Thrown away from the dock, or dropped far from it, the surface is discarded. An "Undo" button stands in its place for five seconds while the surface keeps running behind it; then it closes with no result, as if the user had dismissed it. `resident: { undoLabel }` changes the word.
- `useSurfaceResident(node, { discard })` decides what discarding means: `false` sends the button home, a function runs instead of the undo and closes the surface itself (when it doesn't, the button comes home). A running operation cancels when it is `cancellable` and stays otherwise.
- With the keyboard on a button, Left and Right move it along the dock, Up moves it above and Delete discards it.
- Imperative: `moveSurface(id, side, index?)` (`index` 0 is next to the dock), `discardSurface(id)`, `keepSurface(id)`; each returns whether it did anything. `residentLeaving` marks an entry of `state.residentSurfaces` that waits for its undo.
- The button has `data-dragging`, `data-target` (the held one would take its place), `data-leaving` (letting go discards it) and `data-undo`. It never scales. `scene.shell` moves it. On another side it is a new button that flies in from where the old one was; the old one goes at once, without its `exit`. The optional `flung` variant of `scene.resident` fades it while it flies away. The variants own `opacity`, `x`, `y` and `scale`, so style these states with something else, like `filter`.

**Announcing.** `useSurfaceAnnounce()` returns `announce(message, { content, duration, onEnd })`. A put-away surface's button grows to the message, says it for `duration` (4000 ms) and shrinks back. It returns `false` when the surface is not put away, since an open surface can show it itself. `message` is also read out by screen readers; `content` replaces it on screen. The width moves with `scene.shell` and the text never scales. In a hidden tab the message waits for the user. The button has `data-announcing` meanwhile. `onEnd` runs when the message was shown to the end, for example to close a surface that has said its last word.

**After a reload.** Residents, and a resident surface that was open, come back by themselves. It is the default for every `resident` surface with an `id`:

- The dock keeps the surface's `id`, its props and every `useSurfaceState` value in `sessionStorage`, so per tab. Plain `useState` starts over. Props that are not plain data are reported once and keep the surface out.
- The definition has to be loaded on the page that comes up. A surface that can be put away anywhere belongs in a module every page loads, as `lazySurface(load, { id })`. Until its id is registered, the surface waits and is not forgotten.
- The code that called `openSurface` is gone after a reload. Do what has to happen at the end inside the surface or in the definition's `onClose`, not after the awaited promise.
- A surface that belongs to an account keeps its owner in `useSurfaceState` and closes itself when the user changes.
- One that fails to render twice in a row is dropped.

**In every tab.** The dock is the same in every tab of the site. It is the default for every `resident` surface with an `id` and plain props:

- Put away in one tab, it is put away in the others and in tabs opened later. Opening it is each tab's own business. Closing it closes it everywhere, and there the promise settles with `reason: "tab"`.
- Where the user puts it is the same everywhere; the last arrangement stays.
- Every `useSurfaceState` value moves with it, in both directions, as it changes. When two tabs change the same value, the last change stays. News from `announce` is heard in every visible tab, without its `content`.
- Each tab runs its own copy of the component, timers and effects included. What has to happen once belongs to the tab where the user acted or to the server; ask `document.hidden` before a toast.
- It lives as long as one tab does. Nothing is written outside `sessionStorage`; the tabs talk over a `BroadcastChannel`, and without one each tab keeps its own dock.
- `resident: { shared: false }` keeps a surface in its tab.

## 9. HUD

A **HUD** is a compact heads-up card (height 52 px) that temporarily takes the top card: selection mode, "3 items selected", undo, upload progress.

### 9.1 Declarative: `useDockHud`

```tsx
useDockHud(
  selected.length
    ? {
        id: "selection",
        component: SelectionBar,
        props: { count: selected.length },
        priority: DOCK_HUD_PRIORITY.SELECTION,
      }
    : null,
);
```

The HUD is shown while the descriptor is active and removed on unmount; a `null`/inactive descriptor removes it. Equal descriptors (shallow-compared props, functions treated as equal) do not re-publish.

### 9.2 Reusable: `defineHud` / `useHud`

```tsx
const UndoHud = defineHud({
  id: "undo",
  component: UndoBar,
  autoDismissMs: 6000,
  priority: DOCK_HUD_PRIORITY.CONTEXTUAL,
});

const hud = useHud(UndoHud);
const handle = hud.show({ label: "Deleted" }); // → { id, update(props), dismiss(clearFn) }
handle?.update({ label: "Restoring…" });
hud.hide(); // or hud.clear() for everything
UndoHud.use({ label: "…" }); // mounted-while-rendered variant
```

`useHud()` without a definition returns the raw `{ setHud, clearHud }`.

### 9.3 Descriptor reference

| Field                                                    | Default                  | Meaning                                                       |
| :------------------------------------------------------- | :----------------------- | :------------------------------------------------------------ |
| `id`                                                     | `"hud"` / component name | Identity (same id replaces).                                  |
| `component` + `props`, or `content` / `node` / `element` |                          | What to render.                                               |
| `priority`                                               | `0`                      | Highest active wins; also adds to the attention score (0–99). |
| `autoDismissMs`                                          | `null`                   | Auto-dismiss timer (`> 0`).                                   |
| `dismissOnEscape`                                        | `true`                   | Esc dismisses (capture phase, stops propagation).             |
| `dismissOnNavigate`                                      | `true`                   | Route change dismisses.                                       |

A HUD `component` receives your `props` plus an `onDismiss()` callback that runs `onDismiss`/`onCancel` and removes the HUD.
| `onDismiss` / `onCancel` | | Called on dismissal. |
| `isActive` | `true` | `false` hides it. |

All transient HUDs and selection mode are cleared on a route change unless the target card's `dockPolicy.clearTransientState` is `false`.

A surface outranks a HUD for the top card, so a HUD set while a surface is open does not replace it. Instead the HUD shows inside the surface card, under the surface content (slot `cardHud`, `data-placement="surface"`), once the surface is fully open. It takes focus when it appears, joins the surface's Tab loop and gives focus back when it goes; Esc dismisses the HUD before the surface.

### 9.4 Operations

Work that takes a while lives at the dock's edge, next to the put-away surfaces ([§8.7](#87-residents-surfaces-you-can-put-away)), and leaves the card to the page.

```ts
const { operations } = useDockActions();
const photos = await operations.run(
  { label: "Uploading photos", description?, icon?, labels?, progress: 0, cancellable: true, onCancel?, priority: 0, metadata? },
  async ({ id, signal, update }) => { update({ progress: 0.4, description: "4 of 10" }); … return photos; },
);
```

| Moment    | At the edge                                                             | When it is open                                         |
| :-------- | :---------------------------------------------------------------------- | :------------------------------------------------------ |
| Start     | The button comes out saying `label`, then shrinks to a ring with `icon` |                                                         |
| Running   | The ring fills with `progress`, or turns while it is `null`             | `description` (else `label`), the percentage and Cancel |
| Done      | A check is drawn, it says `labels.done` and goes behind the dock        | The same, then it closes                                |
| Failed    | It says `labels.failed` and stays until someone looks                   | Dismiss, and Retry when there is a way to retry         |
| Cancelled | It leaves without a word                                                | It closes                                               |

- `run(input, job)` starts the operation, completes it with what the job returns and fails it when the job throws (the error is reported). Cancelling aborts `signal`. Retry runs the job again. The promise gives the value of the first attempt, or `null` when it failed or was cancelled, so do what has to follow a retry inside the job.
- By hand: `start(input)`, `update(id, patch)` (only while pending), `complete(id, result)`, `fail(id, error)`, `retry(id)` (needs `onRetry`), `cancel(id, reason)` (calls `onCancel`), `clear(id)`; `clear()` removes all.
- `labels`: `done`, `failed`, `cancel`, `retry`, `dismiss`. Give them in the site's language.
- Closing the open view does not stop the work, it goes back to the edge. When every place is taken, it runs unseen and takes the next free one.
- `progress` is clamped to 0–1 (or `null` for indeterminate); `label` defaults to `"Working"`; ids default to `dock-operation-N`; at most 24 entries are kept.
- It shows in every tab of the site, and can be cancelled, retried or dismissed from any of them. The work itself stays in the tab that started it and ends with it; a string `icon` goes along, other icons do not. `shared: false` keeps it home. In `state.operations`, `tab` is `null` for the tab's own.
- An operation runs in the page, so a reload ends it. For work that goes on at the server, make a surface with an `id` and open it `minimized`.
- `hud` (descriptor, component, or node) puts it on the card instead: the pending one with the highest `priority` (ties: oldest) is rendered as the HUD `dock-operation:<id>` with priority `30 + operation.priority`, and receives `operation` and `pendingCount`. It ignores Esc and navigation; if `cancellable !== false` dismissing it cancels the operation. `hud: false` shows nothing at all.
- `DockProgress` (`value`, `status`, `label`, an icon as children) is the ring, for your own surfaces. Motion: `scene.progress`.

## 10. Contextual actions

Toolbar buttons on the top card while the page is mounted.

```tsx
const Share = defineDockAction({
  key: "share",
  icon: "solar:share-bold",
  tooltip: "Share",
  order: 10,
});
Share.use(() => navigator.share({ url: location.href })); // register while mounted (arg = onClick or overrides)
Share.create({ disabled: !canShare }); // a descriptor, for dock.actions
```

or `usePage({ dock: { actions: [{ key: "save", icon, onClick }] } })`, or `useDockContextActions([...])`.

`DockActionDescriptor`: `key`, `icon`, `label`, `tooltip`, `order` (ascending), `visible`, `disabled`, `tone`, `badge`, `className`, `onClick`. Actions without a `key` get a positional key; a changed list unregisters keys that disappeared and everything is unregistered on unmount. Imperative: `registerContextAction`, `unregisterContextAction`, `setContextActions`, `clearContextActions`.

## 11. Status overlays

A **status** is a card that interrupts the route: error, offline, 404, guard confirmation, or anything you emit. Only one status is held; a new status replaces the current only if its priority is **greater or equal**.

| Type                          | Priority | Source                                                   |
| :---------------------------- | :------- | :------------------------------------------------------- |
| `GUARD`                       | 120      | `DOCK_EVENTS.GUARD`, `navigate()` blocked by a guard     |
| `ACCOUNT_DELETE`              | 115      | `DOCK_STATUS_SET`                                        |
| `LOGIN` / `SIGNUP` / `LOGOUT` | 110      | `DOCK_STATUS_SET`                                        |
| `APP_ERROR`                   | 100      | `EVENT_TYPES.APP_ERROR` (error boundaries)               |
| `NOT_FOUND`                   | 97       | `DOCK_EVENTS.NOT_FOUND`                                  |
| `API_ERROR`                   | 95       | `EVENT_TYPES.API_ERROR` with `isCritical`                |
| `OFFLINE`                     | 90       | `window` `offline` event (also checked on mount)         |
| `ONLINE`                      | 10       | `window` `online` (non-overlay, auto-clears after 4.5 s) |

Events (all through `globalEvents` from `@omerdlw/core/events`, usable outside React):

| Event                   | Payload                                                                                                                                 | Behaviour                                                                                                                                                                                                                                                                                                                                                                  |
| :---------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `DOCK_STATUS_SET`       | `{ type = "STATUS", title, description, icon, priority, flow, isOverlay = true, action, actions, style, themeType, duration, persist }` | `duration` default 3000 ms; `0` or `null` = stays until cleared. `persist !== false` stores non-error statuses with a string icon in `sessionStorage["dock_overlay_status"]` and restores them (with the remaining time) after a reload.                                                                                                                                   |
| `DOCK_STATUS_CLEAR`     | `{ type?, flow? }`                                                                                                                      | Clears the matching status; no filter clears whatever is shown.                                                                                                                                                                                                                                                                                                            |
| `DOCK_NOT_FOUND`        | `{ title = "404", description, icon, clear? }`                                                                                          | Shows the 404 card (`clear: true` removes it). A not-found page emits this on mount and `{ clear: true }` on unmount, so unknown URLs show an empty page with the dock's 404 card . The default dock module installs `NotFoundActions` ("Go back" = `router.back()`, "Home" = forced navigate to `/`) as the card's action through `DockProvider`'s `notFoundAction` prop. |
| `DOCK_GUARD`            | `{ title, message, icon, confirmText, cancelText, onConfirm, onCancel, clear? }`                                                        | Navigation-blocked card. `navigate()` emits it for you.                                                                                                                                                                                                                                                                                                                    |
| `EVENT_TYPES.API_ERROR` | `{ isCritical, status, message, retry }`                                                                                                | Only critical errors; batched for 300 ms into one card ("Some requests failed" for many). Retry re-runs every `retry`.                                                                                                                                                                                                                                                     |
| `EVENT_TYPES.APP_ERROR` | `{ message, error, resetError }`                                                                                                        | "Something went wrong" with Retry (`resetError`) and Refresh.                                                                                                                                                                                                                                                                                                              |

The dock listens before the page's effects run, so a page can emit these from its first `useEffect`. An event emitted earlier than that (while rendering, or from a layout effect of a page inside the host) has no listener yet and is lost.

Error statuses (`GUARD`, `ACCOUNT_DELETE`, `APP_ERROR`, `API_ERROR`, `NOT_FOUND`) are cleared on route change (except `ACCOUNT_DELETE`) and are never persisted. `createErrorStatus` / `createGuardStatus` build descriptors with `ErrorActions` / `GuardActions` rows; their labels come from `retryLabel` / `refreshLabel` / `confirmText` / `cancelText`.

A route error boundary (which catches page errors before `ErrorBoundaryCore` sees them) can emit `APP_ERROR` with `resetError: reset`, so a crashing page shows the dock's error card with **Refresh** / **Retry**. The default dock module registers `ErrorActions` and `GuardActions` as `statusActionDefaults` (in `module.tsx`); without that registration error and guard cards have no buttons.

## 12. Navigation, guards and transactions

### 12.1 `navigate(href, { force?, item?, source? })`

Returns `Promise<boolean>` — `true` only when the route change was committed.

1. Rejects unsafe or non-internal hrefs and the current location (`false`).
2. Starts a **transaction** `{ id, from, to, source, status }` (superseding any pending one). The transaction is a navigation trip ([navigation.md](./navigation.md)): of the shared navigator when the `navigation` module is installed, otherwise of a navigator the dock creates for itself.
3. Unless `force`, awaits every registered guard (as the trip's `guard`). If one blocks → the transaction is cancelled with reason `guard`, a `GUARD` status is shown, and the promise resolves `false`. "Leave" later re-commits through the same path (source `guard-confirmation`, `force`).
4. Navigation holds run (exit animations, `useNavigationHold`).
5. Commit: remember scroll/focus of the old path, blur the active element, prepare the route reset policy, emit `DOCK_NAVIGATE_START`, `router.push`, emit `DOCK_NAVIGATE`.
6. `DOCK_NAVIGATE_END` is emitted when the location key changes (or in the next frame for same-path hash/query changes).

A transaction times out after 15 s from its start and again from its commit (`navigation` `timeoutMs`; `stopLoading` is called). With the module installed, `dockTransaction` is also set for trips the dock did not start (back/forward, `useNavigation().navigate`), so the dock shows the destination card for them too. Statuses: `pending → completed | cancelled | failed | timed-out`. Expanding or navigating collapses the stack and clears hover/search.

### 12.2 Guards

```ts
const { isActive, setGuard, clearGuard } = useDockGuard({
  when: isDirty, // boolean or (to, from) => boolean | Promise<boolean>
  message: "Discard your changes?",
  onBlock: ({ to, from, guardId, message }) => track(to),
});
```

- Guards live in a per-`DockProvider` registry; they are evaluated in registration order and the **first** that blocks wins. A guard that throws counts as blocking (`reason: "error"`).
- `useDockGuard` also installs a `beforeunload` prompt while `when` is truthy, and emits `DOCK_GUARD { clear: true }` when it turns falsy or unmounts.
- Page-level: `usePage({ dock: { guard: { when, message, onBlock } } })`.
- Imperative: `registerGuard(def)` returns an unregister function; `clearDockGuards()` drops all.
- `navigate(href, { force: true })` skips guards.

### 12.3 Prefetch

Hovering a card for 90 ms prefetches its `path` with `router.prefetch` (leaving the card cancels a pending prefetch); focusing a card with the keyboard prefetches its `targetPath ?? path` **immediately**. Not prefetched: loading, overlay and surface cards, cards with `prefetchDisabled` or `dockPolicy.prefetch: false`. A route is prefetched once; if the router invalidates it, it can be prefetched again. With the `navigation` module installed the prefetch goes through its shared warm cache (`prefetchKind`, `prefetchTtlMs`, intent listeners), the same one plain links use.

### 12.4 Route policy

`resolveDockRoutePolicy` merges defaults with the destination card's `dockPolicy`. The card is known when the navigation starts from the stack or when you call `navigate(href, { item })`; a bare `navigate(href)` always uses the defaults.

| Key                   | Default               | Effect on route change                 |
| :-------------------- | :-------------------- | :------------------------------------- |
| `dismissSurfaces`     | `true`                | Close all surfaces with reason `dock`. |
| `clearTransientState` | `true`                | Clear HUDs and selection mode.         |
| `prefetch`            | `true` (when allowed) | Allow intent prefetch.                 |

### 12.5 Keyboard and pointer

| Input                                    | Result                                                                                                              |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------ |
| Click top card                           | Expand the stack.                                                                                                   |
| Click a card while expanded              | Navigate to its `targetPath ?? path`.                                                                               |
| `Esc` (expanded)                         | Collapse.                                                                                                           |
| `↑` / `↓` (expanded)                     | Move focus through cards, wrapping.                                                                                 |
| `Enter` (expanded, card focused)         | Navigate to the focused card.                                                                                       |
| `Enter` / `Space` on a Tab-focused card  | Same as clicking that card (cards are keyboard-activatable).                                                        |
| Click outside                            | Close the surface (unless `dismissible: false`), otherwise collapse.                                                |
| Surface open: `Esc`, drag down, backdrop | Close (when dismissible). Tab is trapped inside the surface; elements with `data-dock-autofocus` get initial focus. |

Shortcuts ignore events from inputs/editable targets. The stack collapses automatically while an element is fullscreen. Nothing polls on an interval (a test enforces this).

## 13. Continuity

`useDockActions().continuity`:

| Method                                                    | Description                                                                                                 |
| :-------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- |
| `remember(path, { scrollY, focusKey, snapshot })`         | Save scroll/focus (called automatically for the old path on every committed navigation; at most 32 paths).  |
| `get(path)`, `restore(path, { focusKey, restoreScroll })` | Read / re-apply a snapshot (scroll position, and focus of the element whose `data-dock-focus-key` matches). |
| `remove(path)`, `clear()`                                 | Forget.                                                                                                     |

## 14. Breadcrumbs

Generated from the pathname: `Home` (`/`) plus one crumb per segment, titled by `formatSlugTitle` (`my-team` → `My Team`). The breadcrumbs card is shown when expanded, not an overlay, and there is more than one crumb. With more than `maxItems` (4) crumbs the middle collapses to `…`.

```ts
// customise globally (DockProvider prop)
const breadcrumbConfig: BreadcrumbConfig = {
  root: { title: "Dashboard", icon: "solar:home-2-bold" },
  resolveSegment: ({ segment, index }) =>
    segment === "u" ? { title: "People" } : null,
  resolvePath: ({ pathname, root, segments }) => null, // return crumbs to take over entirely
};

// override one path from a page
const TeamCrumb = defineBreadcrumb({
  title: ({ name }) => name,
  icon: "solar:users-group-rounded-bold",
});
TeamCrumb.use({ name: team.name }); // path defaults to the current pathname
```

Priority per crumb: generated → `resolveSegment` → `defineBreadcrumb` override. `useDockBreadcrumbs()` (internal) returns `{ breadcrumbs, current, parent, canGoBack, goBack }`.

## 15. Media integration

The dock reads the `media` module through `definePeer` (inert when not installed):

- While a media session exists (`hasMedia`) the **top card** that owns the current path shows the built-in media controls in its action slot: play/pause (also by clicking the card icon or the card itself), seek bar with time tooltip, ±10 s skip, volume (drag, ←/→/↑/↓ in 5 % steps, mute toggles and restores 70 % from zero), loop, playback speed (cycles 1 → 1.25 → 1.5 → 2), and Picture-in-Picture for video.
- Clicking the top card's icon or the card itself toggles playback while media exists. A card's `mediaAction: false` only suppresses the optional `DockProvider` `mediaAction` component, not the built-in controls.
- `DockProvider`'s `mediaAction` prop adds a further component next to the inline action (rarely needed).

See [media.md](./media.md) for how sources are registered (`usePage({ media })`, `MediaSource`, the background module's video).

## 16. Layout and geometry

| What             | Value                                                                                                            |
| :--------------- | :--------------------------------------------------------------------------------------------------------------- |
| Card height      | content + `motion.deck.padding` × 2 (default 10 px); at least 48 px / HUD 32 px + padding; viewport margin 24 px |
| Card width       | `motion.deck.width` (default 460 px), or the card/surface `width`; clamped to `viewport − 16/32 px`              |
| Published height | `--dock-h` on `<html>` and `dockHeight` in state (card height + 16 px buffer)                                    |

These are what the layout **measures**, so they stay in the module. Where the cards _rest_ is yours: `motion.deck.stacking` holds the offsets, scales, depth fade and how many cards stay in view ([§17](#17-theming)). If you change a card's height, change `stacking.expanded.offsetY` with it (the starter spaces expanded cards by the card height plus a 4 px gap). When the top card is taller than a back card, for example because the page shows an action, the back cards still stack above it, since they stand from the dock's top edge.

Reserve space with `useDockHeight().padding` or `padding-bottom: var(--dock-h)`. Both follow the dock when a surface, a HUD or the expanded stack makes it taller; `useDockHeight().restHeight` does not: it is the last height the dock had with none of them open and no `isTransient` card in front. The variable sits on `<html>`, so each write restyles the whole page; set `deck.heightVar: false` in the dock theme to skip it and size only the elements that need the height from `dockHeight`. Each layer is measured before its first frame and then with a `ResizeObserver`; the shell's width snaps to even pixels and its height to whole pixels, so text inside never sits on a fractional pixel. While the shell is moving, `#dock-card-stack` carries `data-dock-resizing`, so effects that refit on resize (a glass lens, for example) can wait until it settles.

### 16.1 Compact layout

`setCompact(true)` asks the dock to shrink its front card to one row (the app decides when, e.g. on scroll down); `state.compact` reports the request. The row shows only while nothing needs the full card (no HUD or expanded stack) and draws the card's action small beside the commands, split by a divider. The card fits the row's measured width plus `deck.padding`, with no base min-height. Back cards step away.

- A command or the card's action works in place; only a tap elsewhere on the card asks for the full card again.
- A surface opened from the compact row grows out of it and, on close, folds straight back into it.
- A status other than 404 stays in the row as its icon plus one line (description, else title).

Slots: `compact`, `compactFrame`, `compactView`, `compactActions`, `compactDivider`, `compactStatus`, `compactStatusIcon`, `compactStatusText`. Motion: `variants.compact`. The card carries `data-compact`.

## 17. Theming

The module contains **no design classes**. Every slot comes from `dockTheme` (`src/config/dock.module.theme.ts`, 101 slots, named after the component that renders them): `stack`, `backdrop`, `card*`, `banner*`, `header*`, `title*`, `description*`, `icon*` (incl. `iconBadge`, `iconOverlay*`), `command*`, `status*`, `surface*`, `control*` (incl. `controlHeaderButton`), `extension*`, `scrubber*`, `media*`, `breadcrumbs*`, `loading*`, `action*`. State variants are `data-*` modifiers on the slot itself (`data-placement`, `data-blur`, `data-shelf`, `data-anchored`, `data-ghost`, `data-fill`, `data-active`, `data-banner`, `data-multiline`, `data-interactive`, `data-text`); the header of `src/config/dock.module.theme.ts` lists them. `styles` can add inline CSS per slot (z-index, banner masks, stack size/radius).

The theme also carries the dock's **motion** (`motion: DockMotion`, [theming §5](../guides/theming.md#5-motion-your-app-owns-every-animation)). Everything the dock animates, and every number that shapes it, is yours:

| Key                       | What you decide                                                                                                                                                                                                                                                                                                                                                               |
| :------------------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `scene`                   | The engine's motion: `shell` (the one transition that resizes the top card), `layer` (how each view enters and leaves: `enter`, `visible`, `hidden`, `exit`), optional `card` (the expanded stack), optional `anchor` (`"top"` by default) and optional `sequence` (step-by-step changes, see [§17.1](#171-how-the-dock-moves)). See [§17.1](#171-how-the-dock-moves).        |
| `transitions`, `variants` | Every other transition and variant, including `transitions.stack` for the breadcrumbs lift and `transitions.layout` for parts that slide when their neighbours change.                                                                                                                                                                                                        |
| `timings`                 | The expanded stack's stagger (`expandStagger`, `expandStaggerCap`, optional `staggerExponent`), in seconds.                                                                                                                                                                                                                                                                   |
| `deck`                    | `stacking` (where cards rest: collapsed/expanded offsets, scale, depth fade, the shelf, and how many cards stay in view normally, with an extension shelf and under a status); `breadcrumbOffset`; `fullscreenOpacity`; `origin`; `width` (optional resting card width in px, default 460); `padding` (the card's vertical padding per side, px, default 10: match your CSS). |
| `opacity`                 | The resting opacity of the card **banner** and **description**. A page's own `bannerOpacity` or description `style.opacity` still wins.                                                                                                                                                                                                                                       |
| `drag`                    | The swipe-to-dismiss feel (`elastic`, `range`, `opacity`, `scale`) and `dismiss: { offset, velocity }`, the distance (px) or speed (px/s) past which a swipe closes the surface.                                                                                                                                                                                              |
| `skeleton`                | The class of the loading skeletons.                                                                                                                                                                                                                                                                                                                                           |

The framework ships no dock motion: write `DockMotion` in your app. Geometry and opacities are not times, so tempo and reduced motion leave them alone; only transitions and `timings` are stretched or collapsed.

Stays in code: what the layout measures (card, HUD and chrome heights, viewport margin), per-position z-index inside the stack (`10 − position`), compositor hints, the swipe's direction and its non-draggable targets, and the focus trap. The theme and its motion are **required**: a missing theme throws `Theme "dock" is missing…` and a theme without motion throws `Motion for theme "dock" is missing…`. `DockProvider` on its own (no dock theme) still runs.

### 17.1 How the dock moves

`scene` is required in `DockMotion`:

```ts
export const dockMotion: DockMotion = {
  scene: {
    shell: { duration: 0.58, bounce: 0 },
    card: { duration: 0.6, bounce: 0 },
    layer: {
      enter: { opacity: 0, scale: 0.98 },
      visible: { opacity: 1, scale: 1 },
      hidden: { opacity: 0, scale: 0.98 },
      exit: { opacity: 0, scale: 0.98 },
    },
  },
  ...rest,
};
```

- **One shell.** The top card is a single glass shell. It is the only element whose size changes, and it changes with one `scene.shell` transition per change. A size change that arrives while the shell is moving retargets the same transition instead of starting a new one. With a tween `scene.shell` (a `duration` and an `ease`), the last frames keep moving at least one device pixel per frame and then stop, instead of creeping the final pixel over many frames, so the edge never steps at the end. Springs are left as they are. When a surface opens over another one, the shell waits up to 240 ms before shrinking, so a loader that shows for a moment does not pull the dock down and back up; growing always starts at once.
- **Content at its final size.** Every view of the top card (route, loading, status, HUD, compact, each surface) is a layer laid out at its final width and anchored to the top of the shell, so it rises with the shell's top edge as the dock grows. Set `scene.anchor: "bottom"` to anchor layers to the bottom edge instead. Layers enter and leave with `scene.layer`. A look that is a function gets `1` when a surface is pushed, `-1` when one is popped and `0` otherwise. Content never reflows while the shell moves, and a view that steps aside keeps the width it had while it was shown, even when the next view is wider or narrower.
- **Measured once, checked again.** The new layer is measured before the first frame of its transition, again when its `visible` animation ends, and then by a `ResizeObserver`, so a surface that comes back from under another one returns to its own size.
- **Step by step, when asked.** With `scene.sequence` set, a change runs in order instead of all at once: the view that is showing leaves first while the new one is drawn and measured unseen, then the shell moves to the new size in one go, the new view enters once the shell has covered `sequence.enterAt` of the way (`0.85` by default), and the surface header enters after the view has finished entering. Each step starts when the one before it ends, never on a timer.
- **Quiet glass.** The stack carries `data-dock-resizing` while the shell moves, so a glass layer can hold its refraction (Liquid-Glass `hold`). `--dock-h` and `dockHeight` are published once, when the shell comes to rest.
- **Expanded stack.** The other cards rise above the shell with transforms only, using `scene.card` and the expand stagger. Cards behind a collapsed stack are not drawn.

Not drawn yet: the extension shelf as a separate card (surface extensions show under the surface content instead) and peeking cards behind a collapsed stack.

Per-card overrides use `style` on the card (see [§6.1](#61-dockpageconfig-the-dock-key-of-usepage)). Custom buttons inside surfaces should use `useDockActionClass()` so they match.

## 18. Recipes and gotchas

| I want to…                                     | Do this                                                                                                                       |
| :--------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------- |
| Show a card for a page without a visible title | Register only behaviour: `dock: { actions, guard }`. No card is added.                                                        |
| Open a surface from a server-driven event      | `useDockActions().openSurface(...)` inside an effect; it returns a promise, so use `void`/`await` and ignore a falsy result.  |
| Make sure a result is meaningful               | Always `close({ success: true, data })` on success; treat `null` as dismissed.                                                |
| Keep a surface when the route changes          | Set the **destination** card's `dockPolicy: { dismissSurfaces: false }` (and navigate through that card, or pass `{ item }`). |
| Show a status from an API client               | Emit `EVENT_TYPES.API_ERROR` with `isCritical: true` and a `retry`.                                                           |
| Hide the card entirely on a page               | There is no switch; register an `isOverlay` surface or use a status instead.                                                  |
| Test dock code                                 | Use the harness in `tests/support` and pass a fake `scheduler` to `DockProvider`.                                             |

Gotchas:

- `useDockActions()` throws outside `DockProvider`; `useDockSelector()` re-renders only for the slice you select.
- `useDock()` is for the dock view only; calling it in a page re-runs the whole view model.
- `defineSurface().use()` / `defineHud().use()` are hooks; `.create()` / `.open()` are not.
- Status events are global: remember to emit `DOCK_STATUS_CLEAR` for sticky (`duration: 0`) statuses.
- Guards registered by an unmounted page disappear with it; `clearDockGuards()` drops every guard, including other pages'.
- No arbitrary durations or `z-*` classes in surface content: use your app's motion (`useDockMotion()`, or your own tokens) and your app's layers ([Rules 4 and 5](../architecture.md)).

## 19. File map

`src/modules/dock/` uses the feature layout ([architecture §2.3](../architecture.md#23-modules-split-by-feature)): one folder per feature, holding that feature's components, view-model hooks and logic.

| Path                      | Responsibility                                                                                                                                                                                                  |
| :------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `index.ts`                | Public barrel (named exports only).                                                                                                                                                                             |
| `module.tsx`              | `dockModule`, page slice (`selectPageDock`, `toDockEntries`, `validateDockEntry`, `mergeDockEntries`, `openPageSurface`), kernel type augmentation.                                                             |
| `constants.ts`            | Event names, attention kinds/priorities, surface phases, operation enums, card dimensions, status priorities, timeouts, `dockTheme`.                                                                            |
| `dock.tsx`, `use-dock.ts` | `Dock`, the root component, and its view model `useDock`.                                                                                                                                                       |
| `context.ts`              | `DockContext`, `EMPTY_DOCK_STATE`, `useDockState`, `useDockSelector`, `useDockActions`, `useDockHeight`, and the media peer.                                                                                    |
| `tabs.ts`                 | `createDockTabs`: the channel between the site's tabs, and who is still there.                                                                                                                                  |
| `provider.tsx`            | `DockProvider`: composes route bridge, expansion, operations, HUD registry, command registry, surface stack, continuity; local actions; publishes dock state.                                                   |
| `hooks.ts`                | Page-facing hooks: `useDockRegistration`, `useDockConfig`, `useDockBanner`, `useDockDimensions`.                                                                                                                |
| `theme.ts`                | `useDockTheme`, `useDockActionClass` and visual style resolution (`resolveDockVisualStyle`, `isValidBannerUrl`).                                                                                                |
| `motion.ts`               | `useDockMotion`, `useDockSurfaceTimings` (always immediate), and helpers that pick from the app's dock motion by state.                                                                                         |
| `utils.ts`                | Element and component helpers, `createDockScheduler`, small normalizers.                                                                                                                                        |
| `types/`                  | Contracts, and `index.ts`.                                                                                                                                                                                      |
| `stack/`                  | What the dock is drawn on: the scene (`scene.ts`), its steps (`sequence.ts`), the shell (`use-shell.ts`), the stage and layers, the surface header layers (`header.tsx`), layout, viewport, keyboard and focus. |
| `card/`                   | The card view model (`use-card.ts`), header with title, description and badge, banner, icon, content, compact row, and card rules (`model.ts`).                                                                 |
| `commands/`               | Context-action registry (`defineDockAction`, `useDockContextActions`), actions with `in: ["dock"]` from the action module (`use-actions.ts`), and the command bar (`bar.tsx`).                                  |
| `media/`                  | Media controls and their view model, the scrubber, media math.                                                                                                                                                  |
| `hud/`                    | `defineHud`, `useHud`, `useDockHud`, the HUD registry, HUD definitions and the HUD view.                                                                                                                        |
| `items/`                  | What the dock shows: the display pipeline, item identity and ordering, item building, attention.                                                                                                                |
| `routing/`                | `useDockNavigation`, guards, prefetch, route policy, topology, paths, the route bridge, `defineBreadcrumb` and its card, what a page returns to (`useDockContinuity`).                                          |
| `status/`                 | Status factories and `applyStatusOverlay`, app events → statuses, `useDockStatus`, update and expiry rules, status actions.                                                                                     |
| `surface/`                | Public surface API (`defineSurface`, `useSurface`), context, normalization, builder, view model and the surface UI.                                                                                             |
| `surface/runtime/`        | `useSurfaceStack` and its parts: the pure transition machine, choreography, open, records, URL sync.                                                                                                            |
| `residents/`              | Surfaces put away beside the dock: the row, one resident, its places, drag and width, and the hooks surface content uses (`hooks.ts`).                                                                          |
| `residents/runtime/`      | Placement, arranging, announcements and state (`residency.ts`), restoring after a reload (`memory.ts`, `storage.ts`), sharing between tabs.                                                                     |
| `operations/`             | Operations: the reducer and its hook, the surfaces that show them, sharing between tabs.                                                                                                                        |
| `hold/`                   | Things picked up and carried: gesture, flight, fan, the hand and its storage.                                                                                                                                   |

## 20. Dependencies

- **Uses:** `@omerdlw/core/kernel` (`defineModule`, `definePeer`, `useRegistryEntries`, `useModuleRegistration`), `@omerdlw/core/events`, `@omerdlw/core/hooks`, `@omerdlw/core/utils`, `@omerdlw/core/theme` (`ThemeButton`, `ThemeIcon`, `ThemeTooltip`), `@omerdlw/core/router`, `@omerdlw/motion` (`/react`, `/drag`, `/values`).
- **Peers:** `media` (session state and controls). It is read through `definePeer` with an inert stand-in, and listed in `uses`.
- **Used by:** `src/features/**` (surfaces, statuses, context actions, motion presets), `src/app/**` (`usePage({ dock })`, `registry.tsx`), `controls` (it locates the dock by DOM id `dock-card-stack`).
- **Never imports** another module's source (enforced by `npm run check:architecture`).
