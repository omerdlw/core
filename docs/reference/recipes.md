# Recipes — `@omerdlw/core/recipes`

> **Read this first if you need to:** write a component's variants as data, split variant props from the rest, or join class names. Server-safe.

A recipe describes the classes of a component as data. The framework defines none of its own; these are the tools for the app's components. How recipes fit into an app's design is in [design.md](../guides/design.md#4-recipes).

```tsx
import {
  cn,
  compileRecipe,
  defineRecipe,
  splitVariants,
} from "@omerdlw/core/recipes";

const definition = defineRecipe({
  base: "rounded-full font-medium",
  variants: {
    size: { sm: "h-8 px-3", md: "h-10 px-4" },
    loud: { true: "bg-black text-white", false: "bg-neutral-100" },
  },
  compoundVariants: [{ size: "sm", loud: true, class: "uppercase" }],
  defaultVariants: { size: "md", loud: false },
});

const button = compileRecipe<(typeof definition)["variants"]>(definition, cn);

button({ size: "sm", loud: true, className: "mt-4" });
```

## 1. Functions

| Function                             | Returns                                                                                                                  |
| :----------------------------------- | :----------------------------------------------------------------------------------------------------------------------- |
| `defineRecipe(def)`                  | `def` itself, with its variants kept as types.                                                                           |
| `compileRecipe(def, merge)`          | A function from props to one class string, joined by `merge` (`cn` or your own `createCn`). `recipe.def` keeps the data. |
| `extendRecipe(base, override)`       | A new definition: the override's classes come after the base's. `{ reset: true }` drops the base.                        |
| `splitVariants(props, ...recipes)`   | `[variants, rest]`: the props that are variants of any of the recipes, and the others.                                   |
| `cn(...classes)`                     | One class string. A later Tailwind class wins over an earlier one.                                                       |
| `createCn({ theme?, classGroups? })` | A `cn` that also knows the app's own token names and utilities, so that they override one another.                       |

## 2. How classes are chosen

1. `base` comes first, then the class of each variant, in the order the variants are defined.
2. A variant left `undefined` takes its value from `defaultVariants`; `null` chooses none.
3. A compound variant applies when every variant it names matches. A list matches any of its values.
4. `class` and `className` from the props come last.

Classes may be strings, arrays or objects; an object contributes the keys whose value is truthy.
