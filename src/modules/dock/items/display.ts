"use client";

import { use, useEffect, useMemo, useState } from "react";

import { useRegistryEntries } from "@/core/kernel";
import {
  normalizePath,
  shallowEqual as areShallowCollectionsEqual,
} from "@/foundation/utils";
import { usePathname } from "@/react/router";
import { useTheme } from "@/react/theme";

import { DOCK_PENDING_ROUTE_HOLD_MS, dockTheme } from "../constants";
import {
  DockContext,
  useDockActions,
  useDockHasMedia,
  useDockMediaActions,
  useDockSelector,
} from "../context";
import { useDockHoldCard } from "../hold/hooks";
import { applyMediaAction } from "../media/action";
import { resolveHudOperation } from "../operations/operations";
import { isInlineActionPathMatch } from "../routing/paths";
import { createDockTopology } from "../routing/topology";
import { useDockStatus } from "../status/use-status";
import { createInlineSurfaceEntry } from "../surface/definition";
import { applySurfaceToDockItem } from "../surface/view-model";
import type { DockItem } from "../types";
import {
  applyAttentionToItem,
  type ResolveActiveItemOptions,
  resolveDockAttention,
} from "./attention";
import {
  buildDockItems,
  type DockBaseMatch,
  isNotFoundItem,
  resolveBaseActiveItemMatch,
  selectPendingRouteItem,
} from "./build";
import { resolveActiveIndex } from "./pipeline";

export function usePendingRouteHold(
  pathname: string,
  match: DockBaseMatch,
  {
    holdMs = DOCK_PENDING_ROUTE_HOLD_MS,
    isNavigating = false,
  }: { holdMs?: number; isNavigating?: boolean } = {},
): DockItem | null {
  const normalizedPathname = normalizePath(pathname);
  const [lastMatched, setLastMatched] = useState<DockItem | null>(() =>
    match.isFallback ? null : match.item,
  );
  const [hold, setHold] = useState(() => ({
    isOpen: false,
    pathname: normalizedPathname,
  }));

  if (!match.isFallback && match.item !== lastMatched) {
    setLastMatched(match.item);
  }
  if (hold.pathname !== normalizedPathname) {
    setHold({ isOpen: true, pathname: normalizedPathname });
  }

  useEffect(() => {
    if (!hold.isOpen || isNavigating) return;
    const timer = setTimeout(
      () =>
        setHold((current) =>
          current.pathname === hold.pathname
            ? { ...current, isOpen: false }
            : current,
        ),
      holdMs,
    );
    return () => clearTimeout(timer);
  }, [hold, holdMs, isNavigating]);

  const selected = selectPendingRouteItem({
    heldItem: lastMatched,
    isHolding: hold.isOpen && hold.pathname === normalizedPathname,
    match,
    pathname: normalizedPathname,
  });
  const isStale = Boolean(
    (hold.isOpen || isNavigating) &&
    selected?.path &&
    !isInlineActionPathMatch(selected.path, normalizedPathname),
  );
  const isPending = selected !== match.item || isStale;
  return useMemo(
    () =>
      isPending && selected ? { ...selected, isRoutePending: true } : selected,
    [isPending, selected],
  );
}

export function resolveActiveItem({
  rawItems,
  dockItems,
  pathname,
  isNotFoundPage,
  surfaceState,
  statusState,
  hasMedia,
  toggleMedia,
  mediaAction,
  actionStackClass,
  surfaceActions,
  attention,
  baseActiveItem: resolvedBaseActiveItem,
}: ResolveActiveItemOptions): DockItem | null {
  const baseActiveItem =
    resolvedBaseActiveItem !== undefined
      ? resolvedBaseActiveItem
      : resolveBaseActiveItemMatch({
          rawItems,
          dockItems,
          pathname,
          isNotFoundPage,
        }).item;
  if (!baseActiveItem) return null;

  const attentionItem = applyAttentionToItem(
    baseActiveItem,
    attention,
    surfaceState,
    statusState,
    surfaceActions,
  );
  if (attentionItem !== undefined) return attentionItem;

  const itemWithMediaAction = applyMediaAction(
    baseActiveItem,
    hasMedia,
    toggleMedia,
    mediaAction,
    actionStackClass,
  );
  const inlineSurface = createInlineSurfaceEntry(itemWithMediaAction?.surface);

  if (inlineSurface)
    return applySurfaceToDockItem(
      itemWithMediaAction,
      inlineSurface,
      surfaceActions,
    );
  return itemWithMediaAction;
}

function stripChildrenSystemFields(item: DockItem): DockItem {
  return {
    ...item,
    activeChild: null,
    children: null,
    hasActiveChild: false,
    isExpanded: false,
    isParent: false,
  };
}

function useDockItems(): { rawItems: DockItem[] } {
  const entries = useRegistryEntries<"dock", DockItem>("dock");
  const rawItems = useMemo(
    () => Object.values(entries).map(stripChildrenSystemFields),
    [entries],
  );
  return { rawItems };
}

export function useDockDisplay(
  overridePathname?: string,
  { isNavigating = false }: { isNavigating?: boolean } = {},
) {
  const routerPathname = usePathname();
  const pathname = overridePathname || routerPathname;
  const { rawItems } = useDockItems();

  const { closeAllSurfaces, goBackSurface, closeSurface, minimizeSurface } =
    useDockActions();

  const {
    expanded,
    searchQuery,
    activeSurfaceId,
    activeSurfaceEntry,
    hud,
    isSurfaceOpen,
    operation,
    surfaceStack,
    surfacePhase,
  } = useDockSelector(
    (state) => ({
      activeSurfaceEntry: state.activeSurfaceEntry,
      activeSurfaceId: state.activeSurfaceId,
      expanded: state.expanded,
      hud: state.hud,
      isSurfaceOpen: state.isSurfaceOpen,
      operation: resolveHudOperation(state.operations),
      searchQuery: state.searchQuery,
      surfacePhase: state.surfacePhase,
      surfaceStack: state.surfaceStack,
    }),
    areShallowCollectionsEqual,
  );

  const surfaceState = useMemo(
    () => ({
      activeSurfaceId,
      activeSurfaceEntry,
      isSurfaceOpen,
      surfaceStack,
      surfacePhase,
    }),
    [
      activeSurfaceId,
      activeSurfaceEntry,
      isSurfaceOpen,
      surfaceStack,
      surfacePhase,
    ],
  );

  const dockCtx = use(DockContext);
  const mediaAction = dockCtx?.runtimeActions?.mediaAction ?? null;
  const notFoundAction = dockCtx?.runtimeActions?.notFoundAction ?? null;
  const statusState = useDockStatus({ notFoundAction });
  const hasMedia = useDockHasMedia();
  const actionStackClass = useTheme(dockTheme).slots.actionStack;
  const { toggle: toggleMedia } = useDockMediaActions();

  const hold = useDockHoldCard();
  const attention = useMemo(
    () =>
      resolveDockAttention({
        hold,
        hud,
        operation,
        status: statusState,
        surface: surfaceState,
      }),
    [hold, hud, operation, statusState, surfaceState],
  );

  const isNotFoundPage = rawItems.some(isNotFoundItem);

  const dockItems = useMemo(
    () => buildDockItems({ rawItems, expanded, searchQuery, isNotFoundPage }),
    [rawItems, expanded, searchQuery, isNotFoundPage],
  );

  const baseMatch = useMemo(
    () =>
      resolveBaseActiveItemMatch({
        rawItems,
        dockItems,
        pathname,
        isNotFoundPage,
      }),
    [rawItems, dockItems, pathname, isNotFoundPage],
  );
  const baseActiveItem = usePendingRouteHold(pathname, baseMatch, {
    isNavigating,
  });

  const activeItem = useMemo(
    () =>
      resolveActiveItem({
        baseActiveItem,
        rawItems,
        dockItems,
        pathname,
        isNotFoundPage,
        surfaceState,
        statusState,
        hasMedia,
        toggleMedia,
        mediaAction,
        actionStackClass,
        surfaceActions: {
          closeSurface,
          closeAllSurfaces,
          goBackSurface,
          minimizeSurface,
          surfaceStack,
        },
        attention,
      }),
    [
      baseActiveItem,
      rawItems,
      dockItems,
      pathname,
      isNotFoundPage,
      surfaceState,
      statusState,
      hasMedia,
      toggleMedia,
      mediaAction,
      actionStackClass,
      closeSurface,
      closeAllSurfaces,
      goBackSurface,
      minimizeSurface,
      surfaceStack,
      attention,
    ],
  );

  const activeIndex = resolveActiveIndex({ dockItems, activeItem, pathname });

  const topology = useMemo(
    () => createDockTopology(dockItems, { pathname }),
    [dockItems, pathname],
  );

  return useMemo(
    () => ({
      dockItems,
      activeItem,
      activeIndex,
      statusState,
      attention,
      topology,
    }),
    [dockItems, activeItem, activeIndex, statusState, attention, topology],
  );
}
