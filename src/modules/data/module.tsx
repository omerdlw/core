"use client";

import { defineModule } from "@/core/kernel";
import { useNavigationIntent } from "@/modules/navigation";

import { DataContext, DataProvider } from "./context";
import { useDataClient } from "./hooks";
import { matchRoute } from "./keys";
import type { AnyQuery, DataSettings, QueryParams, QueryRoute } from "./types";

const SETTINGS_KEY = Symbol.for("@omerdlw/core/data/settings");

type GlobalWithSettings = typeof globalThis & {
  [SETTINGS_KEY]?: DataSettings;
};

const globalScope = globalThis as GlobalWithSettings;

export function getDataSettings(): DataSettings {
  return (globalScope[SETTINGS_KEY] ??= Object.freeze({
    prefetch: Object.freeze([]),
  }));
}

export function configureData(input: {
  prefetch?: readonly AnyQuery[];
}): () => void {
  const previous = getDataSettings();
  const next: DataSettings = Object.freeze({
    prefetch: Object.freeze([...(input.prefetch ?? previous.prefetch)]),
  });
  globalScope[SETTINGS_KEY] = next;
  return () => {
    if (globalScope[SETTINGS_KEY] === next)
      globalScope[SETTINGS_KEY] = previous;
  };
}

export function DataPrefetch() {
  const client = useDataClient();
  useNavigationIntent((pathname) => {
    for (const query of getDataSettings().prefetch) {
      if (!query.route) continue;
      const params = matchRoute<QueryParams>(
        query.route as QueryRoute<QueryParams>,
        pathname,
      );
      if (params !== null) void client.prefetch(query, params);
    }
  });
  return null;
}

export const dataModule = defineModule({
  id: "data",
  context: DataContext,
  Provider: DataProvider,
  Overlay: DataPrefetch,
  uses: ["navigation"],
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    data: typeof dataModule;
  }
}
