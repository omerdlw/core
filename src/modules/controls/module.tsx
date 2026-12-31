"use client";

import { useMemo } from "react";

import {
  defineModule,
  type PageConfig,
  type PageModuleApi,
} from "@/core/kernel";

import { normalizePageControls, validateControlEntry } from "./entries";
import { Controls } from "./overlay";
import type {
  ControlsPageApi,
  ControlsPageConfig,
  PageControlEntry,
} from "./types";

function selectPageControls(config: PageConfig) {
  return normalizePageControls(config.controls);
}

function useControlsPage(
  _slice: PageControlEntry[] | null,
  page: PageModuleApi,
): ControlsPageApi {
  return useMemo(
    () => ({
      set: (controls: ControlsPageConfig | null) => page.set({ controls }),
    }),
    [page],
  );
}

export const controlsModule = defineModule({
  id: "controls",
  Overlay: Controls,
  registry: {
    keyPolicy: "named",
    lifecycle: "immediate",
    validate: validateControlEntry,
  },
  page: {
    select: selectPageControls,
    entries: (entry: PageControlEntry, { pathname }) => {
      const path = pathname || "/";
      return [{ key: `${path}::${entry.id}`, value: { ...entry, path } }];
    },
    use: useControlsPage,
  },
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    controls: typeof controlsModule;
  }
  interface PageConfig {
    controls?: ControlsPageConfig | null;
  }
}
