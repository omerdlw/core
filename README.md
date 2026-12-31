# @omerdlw/core

A microkernel and a set of declarative UI modules for app-like React 19 products.

[![npm](https://img.shields.io/npm/v/@omerdlw/core.svg)](https://www.npmjs.com/package/@omerdlw/core)
[![CI](https://github.com/omerdlw/core/actions/workflows/ci.yml/badge.svg)](https://github.com/omerdlw/core/actions/workflows/ci.yml)
[![License: MIT](https://img.shields.io/badge/license-MIT-blue.svg)](LICENSE)

[Documentation](docs/README.md) · [Changelog](CHANGELOG.md) · [npm](https://www.npmjs.com/package/@omerdlw/core)

A page describes the chrome it needs (its title, dock card, ambient colours) in one `usePage()` call. The kernel collects those declarations from every mounted route, resolves conflicts by priority and lifecycle, and hands each slice to the module that renders it.

## Features

- **No framework lock-in.** It depends on no application framework or router; you hand it yours.
- **No design inside.** Every class, timing and icon comes from the app's theme.
- **Isolated modules.** A module reaches another only through its public entry, and only when it declares it.
- **Server-safe foundation.** Results, events, persistence and recipes run without React or the DOM.

## Modules

| Module                                         | What it does                                                                    |
| :--------------------------------------------- | :------------------------------------------------------------------------------ |
| [`dock`](./docs/reference/dock.md)             | Floating app chrome: route cards, surfaces, HUD, guards.                        |
| [`navigation`](./docs/reference/navigation.md) | Exit holds, payloads for the next page, back-button holds, prefetch.            |
| [`scene`](./docs/reference/scene.md)           | Page enter/exit steps for GSAP, Motion or WAAPI, shared element handoff.        |
| [`action`](./docs/reference/action.md)         | Define an action once: dock command, shortcut, Spotlight.                       |
| [`data`](./docs/reference/data.md)             | Cached queries, background refresh, event invalidation, prefetch on link hover. |
| [`ambient`](./docs/reference/ambient.md)       | Palette extraction from media, applied as CSS variables.                        |
| [`controls`](./docs/reference/controls.md)     | Paired action rails beside the dock.                                            |
| [`spotlight`](./docs/reference/spotlight.md)   | Command palette over the actions a page declares.                               |
| [`media`](./docs/reference/media.md)           | One media session across players, with audible and leader displacement.         |

## Installation

```bash
npm install @omerdlw/core @omerdlw/motion
```

Peer dependencies: `react >= 19.2`, `react-dom >= 19.2`, `@omerdlw/motion` 1. Node 22 or later.

## Usage

### 1. Install the modules

Create your providers component (e.g. `src/providers.tsx`):

```tsx
import { CoreProvider } from "@omerdlw/core/provider";
import { dockModule } from "@omerdlw/core/dock";
import { ambientModule } from "@omerdlw/core/ambient";
import { navigationModule } from "@omerdlw/core/navigation";

const modules = [dockModule, ambientModule, navigationModule];

export function Providers({ children }: { children: React.ReactNode }) {
  return <CoreProvider modules={modules}>{children}</CoreProvider>;
}
```

Above it, hand the framework your router with a [`RouterProvider`](./docs/reference/router.md):

```tsx
<AppRouterProvider>
  <Providers>
    <App />
  </Providers>
</AppRouterProvider>
```

### 2. Declare a page

In any page component:

```tsx
import { usePage } from "@omerdlw/core/kernel";

export default function DashboardPage() {
  const page = usePage({
    title: "Analytics Dashboard",
    dock: {
      description: "Live system metrics and user activity",
      icon: "solar:widget-bold",
    },
    ambient: "/media/dashboard-bg.webp",
  });

  return (
    <main className="p-8">
      <h1 className="text-3xl font-bold">Analytics</h1>
      <button
        onClick={() => window.location.reload()}
        className="mt-4 rounded bg-white px-4 py-2 font-semibold text-black"
      >
        Refresh
      </button>
    </main>
  );
}
```

## Documentation

| Document                                        | Covers                                        |
| ----------------------------------------------- | --------------------------------------------- |
| [Getting started](docs/getting-started.md)      | Installation, router, providers               |
| [Architecture](docs/architecture.md)            | Layers, file structure and the rules          |
| [Theming](docs/guides/theming.md)               | `defineTheme`, `ThemeProvider`, motion tokens |
| [Custom modules](docs/guides/custom-modules.md) | Writing a module with `defineModule`          |
| [Testing](docs/guides/testing.md)               | The test harness and testing apps             |
| [Reference](docs/reference/README.md)           | One page per import path                      |

Only the import paths in the reference are public. File paths inside `dist/` are not part of the API.

## Development

```bash
npm install
npm run verify
```

[CONTRIBUTING.md](CONTRIBUTING.md) covers the workflow and releases.

## Ecosystem

These projects are developed together and share their tools and release process.

| Project                                                | Role                                                   |
| ------------------------------------------------------ | ------------------------------------------------------ |
| [`@omerdlw/core`](https://github.com/omerdlw/core)     | Microkernel and declarative UI modules for React apps  |
| [`@omerdlw/ui-sdk`](https://github.com/omerdlw/ui-sdk) | React components with an open look and motion          |
| [`@omerdlw/glass`](https://github.com/omerdlw/glass)   | Liquid glass refraction for the DOM                    |
| [`@omerdlw/motion`](https://github.com/omerdlw/motion) | Animation library for the web                          |
| [Guffin](https://github.com/omerdlw/guffin)            | Film and series diary, built on the packages           |
| [EQuakes](https://github.com/omerdlw/equakes)          | Live earthquake map and archive, built on the packages |

## License

[MIT](LICENSE) © Ömer Deliavcı
