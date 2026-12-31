# Testing Guide

> **Read this first if you need to:** run package tests, understand the test harness (`happy-dom`, `renderHook`, `Themed`), write tests for new modules, or test downstream components that consume `@omerdlw/core`.
>
> **Stack:** Node's built-in test runner (`node:test`) + `node:assert/strict`, TypeScript executed directly through a resolver hook (`register.mjs`), `happy-dom` for React components and hooks, zero external framework overhead.

---

## 1. Running Tests

| Command                                                                                                           | Purpose                                                                                           |
| :---------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `npm test`                                                                                                        | Runs the full test suite (`tests/**/*.test.ts`) on the uncompiled source.                         |
| `npm run type-check`                                                                                              | Full TypeScript compiler validation (`tsc --noEmit`).                                             |
| `npm run check:architecture`                                                                                      | Static AST validation checking for 0 circular dependencies and verified `uses` peer declarations. |
| `node --import ./tests/support/register.mjs --test tests/core/kernel/`                                            | Run a single test file.                                                                           |
| `node --import ./tests/support/register.mjs --test --test-name-pattern="surface" tests/modules/dock/**/*.test.ts` | Run tests matching a specific pattern.                                                            |

**Pre-flight Verification:**  
`npm run verify` (format check, lint, type-check, architecture check, tests, build and the dist smoke tests)

---

## 2. Test Suite Layout

Tests mirror `src`, so the test of a file is where its source is:

```
tests/
  architecture.test.ts     The architecture and structure checks, and the public entries
  foundation/              events, persist, recipes, result, server, utils
  react/                   hooks, preferences, theme
  core/                    error, kernel, navigator
  modules/                 One file per module; ambient, dock and spotlight have a folder
  bundle/                  Smoke tests against dist
  types/                   Type-level checks
  support/                 Test harness: happy-dom, render, themed wrapper, stubs (§3)
```

A unit with one test file is `tests/<layer>/<unit>.test.ts`. A unit with more has a folder, and a feature with several files has a folder inside that (`tests/modules/dock/residents/`).

---

## 3. Test Harness (`tests/support`)

| File           | Provides                                                                                                                                                    |
| :------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `register.mjs` | Node module loader hook: resolves `@omerdlw/core` imports on the fly and transpiles TypeScript.                                                             |
| `dom.ts`       | Configures a **`happy-dom`** browser environment (`window`, `document`, `matchMedia`, observers) for React component and hook testing.                      |
| `render.ts`    | React 19 testing primitives: `render(element)`, `renderHook(hook, { wrapper })`, `flush()`. Automatically unmounts trees after every test to prevent leaks. |
| `themes.ts`    | `Themed` (`ThemeProvider` loaded with test themes) and `withThemes()`. Required when testing any module view or atom that consumes theme slots.             |
| `registry.ts`  | Test registry with `builtInModules` for microkernel and module integration testing.                                                                         |

---

## 4. Testing Patterns

### 4.1 Testing Pure Utils & Math

Import the utility directly and assert deterministic behavior:

```ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { clamp, toFiniteNumber } from "@omerdlw/core/utils";

describe("math utils", () => {
  test("clamp restricts numbers within min and max boundaries", () => {
    assert.equal(clamp(5, 0, 10), 5);
    assert.equal(clamp(-5, 0, 10), 0);
    assert.equal(clamp(15, 0, 10), 10);
  });

  test("toFiniteNumber handles non-numeric fallbacks", () => {
    assert.equal(toFiniteNumber("123"), 123);
    assert.equal(toFiniteNumber(NaN, 0), 0);
  });
});
```

### 4.2 Testing Hooks & Subscriptions

Render hooks inside `Themed` or `CoreProvider` using `renderHook`:

```ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { renderHook } from "../support/render.ts";
import { useGlobalEvent } from "@omerdlw/core/hooks";
import { globalEvents, EVENT_TYPES } from "@omerdlw/core/events";

describe("useGlobalEvent", () => {
  test("receives published event payloads", () => {
    let received = null;
    const { unmount } = renderHook(() => {
      useGlobalEvent(EVENT_TYPES.STATE_CHANGE, (payload) => {
        received = payload;
      });
    });

    globalEvents.publish(EVENT_TYPES.STATE_CHANGE, {
      key: "auth",
      value: true,
    });
    assert.deepEqual(received, { key: "auth", value: true });

    unmount();
  });
});
```

### 4.3 Testing Diagnostics & Error Reports

Install an ephemeral report sink with `setReportSink` and release it in cleanup:

```ts
import { describe, test } from "node:test";
import assert from "node:assert/strict";
import { report, setReportSink } from "@omerdlw/core/utils";

describe("error reporter", () => {
  test("routes diagnostic messages to the configured sink", () => {
    const logs: any[] = [];
    const release = setReportSink((scope, err, level) => {
      logs.push({ scope, err, level });
    });

    report("dock", new Error("Invalid surface state"), "warning");
    release();

    assert.equal(logs.length, 1);
    assert.equal(logs[0].scope, "dock");
    assert.equal(logs[0].level, "warning");
  });
});
```

---

## 5. Testing Downstream Applications

When testing components or pages that consume `@omerdlw/core`:

1. **Wrapping with `CoreProvider`:** Provide a test wrapper with a `RouterProvider` around the required modules:
   ```tsx
   import { CoreProvider } from "@omerdlw/core/provider";
   import { dockModule } from "@omerdlw/core/dock";
   import { mediaModule } from "@omerdlw/core/media";

   export function TestProviders({ children }: { children: React.ReactNode }) {
     return (
       <RouterProvider pathname="/" router={testRouter}>
         <CoreProvider modules={[dockModule, mediaModule]}>
           {children}
         </CoreProvider>
       </RouterProvider>
     );
   }
   ```
2. **Testing Declarative Routes (`usePage`):** Since `usePage()` accepts a static or reactive configuration object, verify that components invoke `usePage()` with the expected metadata, loading flags, or dock card configs.
3. **Asserting Server Action Results:** Verify that Server Actions return `Result<T, E>` (`ok()` or `err()`) rather than throwing raw unhandled exceptions.

---

## 6. What the Suite Protects

| Layer              | Enforced Invariants                                                                     |
| :----------------- | :-------------------------------------------------------------------------------------- |
| **Architecture**   | 0 circular dependencies, downward-only imports, clean barrel exports                    |
| **Microkernel**    | Registry ordering, topological provider nesting, `usePage` atomic reconciliation        |
| **Modules**        | Dock surfaces/guards/status, controls rails, media sessions                             |
| **Atoms**          | Accessibility contracts (ARIA), keyboard navigation, deterministic `cn()` class merging |
| **Tokens & Theme** | GPU-accelerated motion presets, OKLCH token boundaries, Z-index hierarchy               |
