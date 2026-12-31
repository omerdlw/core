# Theming System Guide — `@omerdlw/core/theme`

> **Read this first if you need to:** customize the visual design or the animation of any first-party module (`dock`, `loading`, `controls`, etc.), supply custom Tailwind styles, set your app's motion tempo, or understand the theme slot and motion contracts.

---

## 1. Philosophy: Logic Decoupled from Aesthetics

`@omerdlw/core` enforces a strict rule: **Modules own interaction mechanics, accessibility, and state machines; consumer applications own visual design.**

Modules ship with **zero hardcoded visual Tailwind colors or aesthetic choices**. Instead, each module declares a typed **Theme Spec** defining required "slots" (e.g. `card`, `backdrop`, `header`, `item`).

The same holds for **animation**. Modules that animate (`dock`, `spotlight`) ship no durations, curves, springs or travel distances. Their spec also declares a typed **motion contract**, and your theme file supplies it next to `slots` (§5). The module keeps only the mechanics: which phase plays when, what comes from layout, and accessibility.

If a required theme is not provided to `<ThemeProvider>`, `useTheme()` throws an informative error at mount time:

```
Theme "dock" is missing. Add its theme configuration to your ThemeProvider.
```

---

## 2. The Theme API

Import the theming primitives from `@omerdlw/core/theme`:

```ts
import {
  defineThemeSpec,
  defineTheme,
  ThemeProvider,
  useTheme,
  type ThemeSpec,
  type ThemeConfig,
  type ThemeEntry,
} from "@omerdlw/core/theme";
```

### 2.1 `defineThemeSpec<Slots, Motion?>(id)`

Used by module authors to define the contract:

```ts
export type DockThemeSlot =
  "card" | "header" | "title" | "description" | "icon" | "surface";
export const dockTheme = defineThemeSpec<DockThemeSlot, DockMotion>("dock");
```

The second type parameter is the module's motion contract. Leave it out for a module that doesn't animate (`ambient`, `controls`, `loading`, `error`).

### 2.2 `defineTheme(spec, { slots, styles?, motion })`

Used by application developers to implement the styling contract. TypeScript enforces that **every required slot** is provided, and that `motion` is given exactly when the spec declares a motion contract (§5):

```ts
export const dockThemeConfig = defineTheme(dockTheme, {
  slots: {
    card: "rounded-[28px] bg-neutral-900/80 backdrop-blur-xl border border-white/10 shadow-2xl p-4",
    header: "flex items-center gap-3",
    title: "text-sm font-medium text-white",
    description: "text-xs text-white/50",
    icon: "text-white/80",
    surface: "rounded-3xl bg-neutral-900 border border-white/10 p-6",
  },
  styles: {
    // Optional inline CSS styles (e.g. tokenized Z-Index)
    card: { zIndex: 100 },
  },
});
```

### 2.3 `ThemeProvider({ themes, motion?, children })`

Wraps your application or `CoreProvider` to supply the theme map and your motion tokens (§5.1):

```tsx
<ThemeProvider
  themes={[dockThemeConfig, spotlightThemeConfig, errorThemeConfig]}
  motion={appMotion}
>
  <CoreProvider modules={modules}>{children}</CoreProvider>
</ThemeProvider>
```

### 2.4 `useTheme(spec)`

Consumed internally by module overlays to read the active slots:

```tsx
const { slots, styles } = useTheme(dockTheme);
return <div className={slots.card} style={styles.card} />;
```

---

## 3. Module Theme Slot Reference

Below is the complete reference of theme specs exported by the first-party modules:

| Module             | Spec Export     | Import Path              | Primary Slots                                                         |
| :----------------- | :-------------- | :----------------------- | :-------------------------------------------------------------------- |
| **Dock**           | `dockTheme`     | `@omerdlw/core/dock`     | `card`, `header`, `title`, `description`, `icon`, `surface`, `status` |
| **Ambient**        | `ambientTheme`  | `@omerdlw/core/ambient`  | `container`, `canvas`                                                 |
| **Controls**       | `controlsTheme` | `@omerdlw/core/controls` | `rail`, `button`, `icon`                                              |
| **Error Boundary** | `errorTheme`    | `@omerdlw/core/error`    | `boundary`, `card`, `title`, `message`, `retryButton`                 |

---

## 4. Complete Starter Theme Configuration

Create a theme definitions file in your project (e.g. `src/config/themes.ts`):

```ts
import { defineTheme } from "@omerdlw/core/theme";
import { dockTheme } from "@omerdlw/core/dock";
import { errorTheme } from "@omerdlw/core/error";

export const appThemes = [
  defineTheme(dockTheme, {
    slots: {
      card: "rounded-[24px] bg-neutral-900/90 backdrop-blur-2xl border border-white/10 shadow-2xl p-4 text-white",
      header: "flex items-center gap-3",
      title: "text-sm font-semibold tracking-tight",
      description: "text-xs text-white/50",
      icon: "text-white/80",
      surface:
        "rounded-3xl bg-neutral-900/95 border border-white/10 p-6 backdrop-blur-3xl",
      status: "rounded-xl bg-white/5 px-3 py-1.5 text-xs text-white/70",
    },
  }),

  defineTheme(errorTheme, {
    slots: {
      boundary: "center min-h-[300px] w-full p-6",
      card: "rounded-2xl bg-red-950/20 border border-red-500/20 p-6 max-w-md text-center",
      title: "text-base font-semibold text-red-400",
      message: "text-xs text-red-200/70 mt-2",
      retryButton:
        "mt-4 inline-flex h-8 items-center px-3 rounded-lg bg-red-500/20 text-red-300 text-xs font-medium hover:bg-red-500/30",
    },
  }),
];
```

Modules that animate also need their `motion` (§5): write it in your app (e.g. `src/config/theme/motion/`) and add `motion: dockMotion` and so on next to each `slots`.

Then in `src/app/providers.tsx`:

```tsx
"use client";

import { ThemeProvider } from "@omerdlw/core/theme";
import { CoreProvider } from "@omerdlw/core/provider";
import { appThemes } from "@/config/themes";
import { motion } from "@/config/theme/motion/tokens";
import { modules } from "@/config/modules";

export function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider themes={appThemes} motion={motion}>
      <CoreProvider modules={modules}>{children}</CoreProvider>
    </ThemeProvider>
  );
}
```

---

## 5. Motion: Your App Owns Every Animation

Animation is part of your design, so it lives in your theme files like your slots do. The framework applies two things to whatever you write: your **tempo** and your **reduced-motion policy**.

### 5.1 `defineMotion({ tempo?, reducedMotion?, still?, durations?, easings?, springs? })`

```ts
// src/config/theme/motion/tokens.ts
import { defineMotion } from "@omerdlw/core/utils";

export const motion = defineMotion({
  tempo: 1, // stretches everything a module animates
  reducedMotion: "user", // "user" (OS setting) | "always" | "never"
  still: { duration: 0.08, ease: [0, 0, 1, 1] }, // what a transition becomes under reduced motion
  durations: { fast: 0.28, base: 0.36, slow: 0.58 },
  easings: { enter: [0.25, 1, 0.5, 1], exit: [0.5, 0, 1, 1] },
  springs: {
    press: { stiffness: 420, damping: 34 },
  },
});
```

- `durations`, `easings` and `springs` are **your vocabulary**: name them as you like. The framework never reads them. Your module motion files use them, so changing one easing re-times every module that refers to it.
- `tempo` stretches every duration, delay, stagger and choreography timer the modules play, including the ones you wrote. Springs are retuned to take tempo× as long at the same damping ratio. Write values at tempo 1.
- Pass the result to `<ThemeProvider motion={motion}>`. App code can read it back with `useMotionTokens()`, which also returns `reduced`: whether reduced motion is in effect. A nested `ThemeProvider` without `motion` keeps the one above it.

### 5.2 Module motion: `defineTheme(spec, { slots, motion })`

Each animating module exports its contract type. Give it a full value, the same way you give `slots`:

| Module | Spec        | Contract type | What it holds                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| :----- | :---------- | :------------ | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Dock   | `dockTheme` | `DockMotion`  | `scene` (the shell, the layers and the expanded stack), `transitions` (stack, expand, layout, cards, text, header swap, press, …), `variants` (fade, text crossfade, header swap, command bar, badge, hud, …), `deck` (`stacking`, breadcrumb offset, fullscreen opacity, origin, width, padding), `opacity` (banner and description rest), `drag` (swipe feel and the dismiss distance and speed), `skeleton`, `timings` (card staggers, in seconds) |

```ts
// src/config/theme/dock.ts
import { defineTheme } from "@omerdlw/core/theme";
import { dockTheme } from "@omerdlw/core/dock";
import { dockMotion } from "./motion/dock";

export const dockThemeConfig = defineTheme(dockTheme, { slots: { … }, motion: dockMotion });
```

Values are [`@omerdlw/motion`](https://github.com/omerdlw/motion) looks and timing options: a look names `opacity`, `x`, `y`, `scale`, … and may carry its own `timing`; a transition is `{ duration, ease }` (the ease as four bezier numbers), `{ duration, bounce }` or `{ stiffness, damping }`. `x`, `y`, `scale` and `rotate` are written to the CSS properties of the same effect, so a slot whose look uses them should not place itself with `translate`, `scale` or `rotate`; `transform` stays free. A look can be a function (e.g. `commandBar.visible(index)`, and `scene.layer` gets `1` on push, `-1` on pop). Everything else about those values is yours.

If an animating module's theme has no `motion`, mounting it throws:

```
Motion for theme "dock" is missing. Add `motion` to its defineTheme(...) next to `slots` (see docs/theming.md).
```

`DockProvider` alone (without the dock theme) still runs, since nothing is drawn.

### 5.3 No starter values

The framework ships no motion values: not as defaults, not as templates. The contract types (`DockMotion`, `BackgroundMotion`, …) tell you every field a module plays; the values are your design. `defineMotion`, `retime` and `retimeModuleMotion` are server-safe and live in `@omerdlw/core/utils`.

### 5.4 Reduced motion

Reduced motion is an accessibility mechanic, so the framework handles it once for every module:

- When it is in effect (`reducedMotion: "always"`, or `"user"` with the OS setting on), every module transition, including your own, collapses to your `still` transition (instant when you give none). Every `timings` entry is capped at its duration, so choreography doesn't hold the dock still on animations that aren't playing.
- `CoreProvider` wraps every module backdrop and overlay in `ModuleMotionConfig`, which hands your policy to the motion engine (`configure({ reduced })`), so positional values (`width`, `height`, `x`, `scale`, …) jump instead of animating. The engine has one policy for the page, so while a module is mounted it also applies to app content animated with `@omerdlw/motion`.
