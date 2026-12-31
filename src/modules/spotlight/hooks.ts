"use client";

import { useEffect, useLayoutEffect, useMemo } from "react";

import { useAction } from "@/modules/action";
import {
  useDockActions,
  useDockSelector,
  useSurfacePreload,
} from "@/modules/dock";
import { isOverlayOpen, useRequiredContext, useStore } from "@/react/hooks";

import { DEFAULT_SPOTLIGHT_SHORTCUT, SPOTLIGHT_ACTION_ID } from "./constants";
import { SpotlightContext } from "./context";
import type { SpotlightController } from "./controller";
import type {
  SpotlightActionOptions,
  SpotlightBox,
  SpotlightOptions,
} from "./types";

export function useSpotlightController(): SpotlightController {
  return useRequiredContext(
    SpotlightContext,
    "useSpotlight",
    "SpotlightProvider",
  );
}

export function useSpotlight(options: SpotlightOptions): void {
  const { configure } = useSpotlightController().actions;
  useLayoutEffect(() => configure(options), [configure, options]);
  useEffect(() => () => configure(null), [configure]);
}

export function useSpotlightAction({
  icon,
  label = "Spotlight",
  order,
  shortcut = DEFAULT_SPOTLIGHT_SHORTCUT,
  surface,
}: SpotlightActionOptions): void {
  const { closeSurface, openSurface } = useDockActions();
  const isOpen = useDockSelector(({ activeSurfaceEntry }) =>
    surface.shows(activeSurfaceEntry?.component),
  );
  const hasSurface = useDockSelector(({ activeSurfaceEntry }) =>
    Boolean(activeSurfaceEntry),
  );
  useSurfacePreload(surface);

  useAction({
    icon,
    id: SPOTLIGHT_ACTION_ID,
    in: ["dock"],
    label,
    order,
    run: ({ event, source }) => {
      if (event instanceof KeyboardEvent && event.repeat) return;
      if (isOpen) return closeSurface();
      if (source === "shortcut" && !hasSurface && isOverlayOpen()) return;
      void surface.open(openSurface);
    },
    shortcut,
  });
}

export function useSpotlightBox(): SpotlightBox {
  const { actions, store } = useSpotlightController();
  const { retry, run, undo } = actions;
  const entries = useStore(store, (state) => state.entries);
  const isDrafting = useStore(
    store,
    ({ box }) => box.sentenceId !== null || box.query.trim() !== "",
  );
  return useMemo(
    () => ({ entries, isDrafting, retry, run, undo }),
    [entries, isDrafting, retry, run, undo],
  );
}
