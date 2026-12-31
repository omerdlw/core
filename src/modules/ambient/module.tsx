"use client";

import { useMemo } from "react";

import {
  defineModule,
  type PageConfig,
  type PageModuleApi,
} from "@/core/kernel";

import { AmbientContext, AmbientProvider } from "./context";
import { useAmbientTheme } from "./hooks";
import type {
  AmbientConfig,
  AmbientPageApi,
  AmbientPageConfig,
  AmbientPageSlice,
} from "./types";

const firstString = (...values: unknown[]): string | null =>
  (values.find((value) => typeof value === "string" && value) as string) ??
  null;

export function resolvePageAmbientTheme(
  slice: AmbientPageSlice | null,
): Partial<AmbientConfig> | null {
  const ambient = slice?.ambient;
  const banner = slice?.banner ?? null;
  if (ambient === false) return null;
  if (ambient === true || typeof ambient === "string") {
    return { image: typeof ambient === "string" ? ambient : banner };
  }
  if (ambient && typeof ambient === "object") {
    return { image: ambient.image ?? banner, ...ambient };
  }
  if (banner) return { image: banner };
  return null;
}

function selectPageAmbient(config: PageConfig): AmbientPageSlice {
  return {
    ambient: config.ambient,
    banner: firstString(config.dock?.banner, config.dock?.bannerUrl),
  };
}

function useAmbientPage(
  slice: AmbientPageSlice | null,
  page: PageModuleApi,
): AmbientPageApi {
  useAmbientTheme(resolvePageAmbientTheme(slice));
  return useMemo(
    () => ({ set: (ambient: AmbientPageConfig) => page.set({ ambient }) }),
    [page],
  );
}

export const ambientModule = defineModule({
  id: "ambient",
  context: AmbientContext,
  Provider: AmbientProvider,
  page: {
    select: selectPageAmbient,
    use: useAmbientPage,
  },
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    ambient: typeof ambientModule;
  }
  interface PageConfig {
    ambient?: AmbientPageConfig;
  }
}
