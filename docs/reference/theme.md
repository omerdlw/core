# Theme — `@omerdlw/core/theme`

> **Read this first if you need to:** declare a module's theme slots, supply a design for them, or read a theme inside a component. The full customization guide is [theming.md](../guides/theming.md).

All visual design of modules is data, not code.

```ts
// 1. The module declares the contract (slot names)
export const dockTheme = defineThemeSpec<DockThemeSlot>("dock");

// 2. The project supplies the design (src/config/dock.module.theme.ts)
export const dockThemeConfig = defineTheme(dockTheme, {
  slots:  { card: "rounded-[30px] bg-black/60 …", header: "…" },   // Tailwind classes — all slots required
  styles: { card: { zIndex: 110 } },                       // optional inline CSS per slot
});

// 3. src/config/index.ts lists it in `themes`; src/app/providers.tsx passes it to <ThemeProvider themes={themes}>

// 4. Components read it
const theme = useTheme(dockTheme);   // → { slots, styles }
<div className={theme.slots.card} style={theme.styles.card} />
```

| API                                     | Notes                                                                                                                                                                          |
| :-------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `defineThemeSpec<Slots>(id)`            | Creates the spec object `{ id }`; the generic carries the slot-name union.                                                                                                     |
| `defineTheme(spec, { slots, styles? })` | Type-checked: every slot must be present in `slots`; `styles` is optional and partial.                                                                                         |
| `ThemeProvider({ themes })`             | Builds an `id → config` map.                                                                                                                                                   |
| `useTheme(spec)`                        | Returns `{ slots, styles }` (empty `styles` default). **Throws** `Theme "<id>" is missing. Add its theme file to src/config/ and list it in src/config/index.ts.` when absent. |
| `@omerdlw/core/theme`                   | Re-exports `ThemeProvider`, `defineTheme`, `defineThemeSpec` and `useTheme` for module authors.                                                                                |

Theme files in this repo: `ambient`, `controls`, `dock`, `spotlight` (module themes), and `error` (core theme).
