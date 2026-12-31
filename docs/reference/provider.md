# Provider — `@omerdlw/core/provider`

> **Read this first if you need to:** install the modules in an app, or see what `CoreProvider` renders and in which order.

```tsx
// src/providers.tsx (simplified); a RouterProvider sits above this
<Compose
  providers={[
    AuthProvider,
    AccountProvider,
    [ThemeProvider, { themes }], // from src/config/index.ts
    [
      CoreProvider,
      { modules: defaultModules, registryEntries: APP_REGISTRY_ENTRIES },
    ],
  ]}
>
  {children}
</Compose>
```

| Prop              | Type                                           | Meaning                                                                                                                                                                      |
| :---------------- | :--------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `modules`         | `readonly AnyCoreModule[]`                     | **Required.** Which modules to install (order does not matter; `uses` sorts them). Listing only some (`[dockModule, mediaModule]`) ships only those. Read **once** at mount. |
| `registryEntries` | `readonly AppRegistryEntry[]`                  | Initial (static) registry entries: for example dock cards. `{ type, items: { key: value } }`.                                                                                |
| `providers`       | `readonly ProviderEntry[]`                     | Extra providers nested **inside** the module host (so they can use modules). A provider is a component or `[Component, props]`.                                              |
| `overlays`        | `ReactNode`                                    | Rendered after `children`, inside the pipeline.                                                                                                                              |
| `slots`           | `{ beforeContent?, afterContent?, overlays? }` | Positional content around `children`.                                                                                                                                        |

Resulting tree: `GlobalError` → `ModuleHost` (registry, page controller stack, module providers, backdrops, **children**, overlays; each module UI inside `ModuleError`) → your `providers` → `beforeContent`, `children`, `afterContent`, `overlays`, `slots.overlays`, `GlobalErrorListener`.

`Compose` (from `@omerdlw/core/kernel`) is the helper that nests provider lists; use it for your own pipelines.
