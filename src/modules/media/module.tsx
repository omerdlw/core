"use client";

import { useMemo } from "react";

import {
  defineModule,
  type PageModuleApi,
  useRegistryValue,
} from "@/core/kernel";

import {
  MEDIA_REGISTRY_KEY,
  PAGE_MEDIA_ID,
  REGISTRY_CLEANUP_DELAY_MS,
} from "./constants";
import { MediaContext, MediaProvider } from "./context";
import { useMedia, useMediaActions } from "./hooks";
import { selectPageMedia } from "./session";
import {
  type MediaPageApi,
  type MediaPageConfig,
  type MediaPageOptions,
  type MediaSourceProps,
} from "./types";

export function MediaSource(props: MediaSourceProps) {
  useMedia(props);
  return null;
}

export function MediaOverlay() {
  const page = useRegistryValue<"media", MediaPageOptions>(
    "media",
    MEDIA_REGISTRY_KEY,
  );
  useMedia({ ...page, id: PAGE_MEDIA_ID, src: page?.src });
  return null;
}

function useMediaPage(
  _slice: MediaPageOptions | null,
  page: PageModuleApi,
): MediaPageApi {
  const actions = useMediaActions();
  return useMemo(
    () => ({
      ...actions,
      set: (media: MediaPageConfig) => page.set({ media }),
    }),
    [actions, page],
  );
}

export const mediaModule = defineModule({
  id: "media",
  context: MediaContext,
  Provider: MediaProvider,
  Overlay: MediaOverlay,
  registry: {
    cleanupDelayMs: REGISTRY_CLEANUP_DELAY_MS,
    keyPolicy: "singleton",
    lifecycle: "immediate",
    singletonKey: MEDIA_REGISTRY_KEY,
  },
  page: {
    select: (config) => selectPageMedia(config.media),
    entries: (slice: MediaPageOptions) => [
      { key: MEDIA_REGISTRY_KEY, value: slice },
    ],
    use: useMediaPage,
  },
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    media: typeof mediaModule;
  }
  interface PageConfig {
    media?: MediaPageConfig;
  }
}
