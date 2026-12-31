# Getting Started with `@omerdlw/core`

> **A complete step-by-step guide to installing, configuring, and building app-like React 19 web applications with `@omerdlw/core`.**

---

## 1. Prerequisites & Tech Stack

Before installing `@omerdlw/core`, verify your environment:

- **Node.js:** `>=22`
- **Router:** any; you connect it with `RouterProvider`
- **React:** React `19.2.0+` & React DOM `19.2.0+`
- **Styling:** Tailwind CSS v4

---

## 2. Installation

Install `@omerdlw/core` alongside its required peer dependencies:

```bash
npm install @omerdlw/core @omerdlw/motion tailwind-merge
```

### Peer Dependencies Breakdown

| Package               | Purpose in Core                                                                   |
| :-------------------- | :-------------------------------------------------------------------------------- |
| `motion` (`>=12.0.0`) | Hardware GPU-accelerated motion presets (`translate3d`, `scale`, spring physics). |
| `tailwind-merge`      | Conflict resolution behind `cn()` class merging.                                  |

---

## 3. Styling

The framework ships no CSS and no class names: Tailwind has nothing to scan in the package. Every class lives in your app, in your module themes ([theming.md](./guides/theming.md)) and in your own components ([design.md](./guides/design.md)), so Tailwind finds it in your own sources. Your stylesheet is entirely yours:

```css
/* src/globals.css */
@import "tailwindcss";
@import "./design/tokens.css"; /* your colours, type scale, utilities */
```

---

## 4. Setting Up Application Providers

Create a provider component (e.g., `src/providers.tsx`) to mount `CoreProvider` and install your desired UI modules:

```tsx
import { CoreProvider } from "@omerdlw/core/provider";
import { ThemeProvider } from "@omerdlw/core/theme";

// Import desired first-party modules
import { dockModule } from "@omerdlw/core/dock";
import { ambientModule } from "@omerdlw/core/ambient";
import { controlsModule } from "@omerdlw/core/controls";
import { navigationModule } from "@omerdlw/core/navigation";

// Define the modules your application uses
const modules = [dockModule, ambientModule, controlsModule, navigationModule];

export function Providers({ children }: { children: React.ReactNode }) {
  return <CoreProvider modules={modules}>{children}</CoreProvider>;
}
```

Wrap `CoreProvider` in `<ThemeProvider themes={…} motion={…}>`. Your themes style every module, and the modules that animate (dock, spotlight) also take their **motion** from those themes. Write that motion in your app (the framework ships no values), and see [`theming.md` §4–5](./guides/theming.md#5-motion-your-app-owns-every-animation).

Then connect your router **above** these providers. [`router.md`](./reference/router.md) has an example bridge.

```tsx
import { createRoot } from "react-dom/client";
import "./globals.css";

createRoot(document.getElementById("root")!).render(
  <AppRouterProvider>
    <Providers>
      <App />
    </Providers>
  </AppRouterProvider>,
);
```

---

## 5. Building Your First Route with `usePage()`

Downstream routes never manually render headers or docks. Instead, a route simply declares its desired visual state using `usePage()`:

Create a page component:

```tsx
import { usePage } from "@omerdlw/core/kernel";
import { Button, Icon } from "@/design/components"; // your own components

export default function HomePage() {
  const page = usePage({
    title: "Dashboard",
    dock: {
      description: "Application Overview & Analytics",
      icon: "solar:widget-bold",
    },
    ambient: "https://images.unsplash.com/photo-1618005182384-a83a8bd57fbe",
  });

  return (
    <main className="p-8">
      <h1 className="text-3xl font-bold tracking-tight">Dashboard Overview</h1>
      <p className="mt-2 text-white/60">
        Notice how the dock, colors, and title were automatically configured by
        the microkernel.
      </p>
    </main>
  );
}
```

---

## 6. Official Package Subpaths

`@omerdlw/core` exposes tree-shakable subpaths. Always import from the dedicated subpath:

| Subpath                  | Purpose                                     | Key Exports                                                                                                                 |
| :----------------------- | :------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- |
| `@omerdlw/core/kernel`   | Microkernel engine                          | `usePage()`, `defineModule()`, `definePeer()`, `useModule()`, `useModuleState()`                                            |
| `@omerdlw/core/router`   | Connects your router                        | `RouterProvider`, `usePathname()`, `useRouter()`, `Link`                                                                    |
| `@omerdlw/core/provider` | Root host component                         | `CoreProvider`                                                                                                              |
| `@omerdlw/core/<module>` | The UI modules                              | `dockModule`, `controlsModule`, `ambientModule`, etc.                                                                       |
| `@omerdlw/core/result`   | Functional error handling                   | `Result<T, E>`, `ok()`, `err()`, `isResult()`, `createSafeAction()`                                                         |
| `@omerdlw/core/events`   | Cross-cutting event bus                     | `globalEvents`, `EVENT_TYPES`, `FrameworkEventMap`                                                                          |
| `@omerdlw/core/theme`    | Declarative theme engine (slots and motion) | `defineThemeSpec()`, `defineTheme()`, `ThemeProvider`, `useTheme()`, `useModuleMotion()`, `useMotionTokens()`               |
| `@omerdlw/core/hooks`    | Universal React hooks                       | `useStore()`, `useClickOutside()`, `useGlobalEvent()`, `useRequiredContext()`                                               |
| `@omerdlw/core/utils`    | Pure runtime utilities                      | `clamp()`, `debounce()`, `throttle()`, `createStore()`, `createScheduler()`, `report()`, `defineMotion()`, `gpuTransform()` |
| `@omerdlw/core/error`    | Isolated error boundaries                   | `GlobalError`, `ModuleError`, `UserError`, `toUserMessage()`                                                                |

---

## 7. Next Steps

- Explore how visual design is configured via [Theming Guide (`theming.md`)](./guides/theming.md).
- Learn how to build custom modules via [Custom Module Authoring (`custom-modules.md`)](./guides/custom-modules.md).
- Read the [Architecture & 10 Rules (`architecture.md`)](./architecture.md) for strict architectural invariants.
