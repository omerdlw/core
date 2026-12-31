"use client";

import { type KeyboardEvent, useState } from "react";

import { useModule } from "@/core/kernel";
import { useGlobalEvent } from "@/react/hooks";
import { usePathname, useRouter } from "@/react/router";

import { DOCK_EVENTS } from "../constants";
import { useDockHasMedia } from "../context";
import { shouldRenderInlineAction } from "../items/pipeline";
import { useDockMotion } from "../motion";
import { resolveDockRoutePolicy } from "../routing/policy";
import { useRoutePrefetch } from "../routing/use-prefetch";
import {
  getDockItemCardProps,
  resolveDockVisualStyle,
  useDockTheme,
} from "../theme";
import type { DockBadgeState, DockCardItemProps, DockItem } from "../types";
import {
  activateOnKey,
  applyStatusSlots,
  type DockActionSlot,
  isRenderableAction,
  isSurfaceLayerShown,
  mergeStatusStyle,
  ownsPathname,
  resolveCardRoleFlags,
  resolveVisibleCardCount,
} from "./model";

const NO_ITEM: DockItem = Object.freeze({});

export function useDockCardItemModel({
  activeItem = null,
  isStackHovered,
  onMouseEnter,
  onMouseLeave,
  expanded,
  hasExtensions = false,
  position,
  onClick,
  isTop = false,
  item: propItem,
  link,
  isActive = false,
  statusStyle = null,
  isStatusActive = false,
  isHudActive = false,
  isSurfaceActive = false,
  hud = null,
  routePathname,
}: DockCardItemProps) {
  const item = propItem ?? link ?? NO_ITEM;
  const [isHovered, setIsHovered] = useState(false);
  const currentPathname = usePathname();
  const pathname = routePathname ?? currentPathname;
  const router = useRouter();
  const navigation = useModule("navigation");
  const { cancelRoutePrefetch, prefetchRoute } = useRoutePrefetch(router, {
    navigator: navigation?.actions,
  });
  const hasMedia = useDockHasMedia();
  const {
    isCurrentActive,
    isCurrentHud,
    isCurrentStatus,
    isCurrentSurface,
    isTopHudActive,
    showVideoScrubber,
  } = resolveCardRoleFlags({
    activeItem,
    expanded,
    hasMedia,
    hud,
    isActive,
    isHudActive,
    isStatusActive,
    isSurfaceActive,
    isTop,
    item,
    pathname,
    statusStyle,
  });
  const badge = useDockBadge(item);
  const actionSlot = useActionSlot(item, pathname, { isTop });
  const showBorder = expanded ? isHovered : isHovered || isStackHovered;
  const effectiveStyle = mergeStatusStyle(item.style, statusStyle);
  const theme = useDockTheme();
  const isStatusCard = Boolean(item.isStatus || item.isNotFound || statusStyle);
  const resolvedStyle = resolveDockVisualStyle(effectiveStyle, {
    isActive,
    isHovered: showBorder,
  });
  const itemStyle = isStatusCard
    ? applyStatusSlots(resolvedStyle, theme.slots)
    : resolvedStyle;
  const showsSurfaceLayer = isSurfaceLayerShown(item);
  const renderedActionSlot =
    showsSurfaceLayer || isTopHudActive ? null : actionSlot;
  const dockMotion = useDockMotion();
  const handleMouseEnter = () => {
    if (item.isOverlay) return;
    setIsHovered(true);
    if (
      resolveDockRoutePolicy({ href: item.path ?? "", item }).prefetch &&
      item.path
    )
      prefetchRoute(item.path);
    if (!expanded) onMouseEnter?.();
  };
  const handleMouseLeave = () => {
    setIsHovered(false);
    if (!expanded) onMouseLeave?.();
    if (item.isOverlay) return;
    if (item.path) cancelRoutePrefetch(item.path);
  };
  const handleFocus = () => {
    if (item.isOverlay) return;
    setIsHovered(true);
    const targetHref = item.targetPath || item.path;
    if (
      resolveDockRoutePolicy({ href: targetHref ?? "", item }).prefetch &&
      targetHref
    ) {
      prefetchRoute(targetHref, { immediate: true });
    }
    onMouseEnter?.();
  };
  const handleBlur = () => {
    if (item.isOverlay) return;
    setIsHovered(false);
    onMouseLeave?.();
  };
  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) =>
    activateOnKey(event, onClick);
  const {
    className: cardClassName,
    data: cardData,
    style: cardStyle,
  } = getDockItemCardProps({
    expanded,
    position,
    cardStyle: itemStyle.card,
    cardScale: itemStyle.scale,
    theme,
    isAnchoredToBottom: item.isSurface,
    stacking: dockMotion.deck.stacking,
    visibleCount: resolveVisibleCardCount({
      expanded,
      hasExtensions,
      isStackHovered,
      item,
      stacking: dockMotion.deck.stacking,
    }),
    hasExtensions,
  });
  return {
    item,
    pathname,
    isCurrentActive,
    isCurrentHud,
    isCurrentStatus,
    isCurrentSurface,
    showVideoScrubber,
    badge,
    itemStyle,
    renderedActionSlot,
    handleMouseEnter,
    handleMouseLeave,
    handleFocus,
    handleBlur,
    handleKeyDown,
    cardClassName,
    cardData,
    cardStyle,
  };
}

function useActionSlot(
  item: DockItem,
  pathname: string,
  { isTop = false }: { isTop?: boolean } = {},
): DockActionSlot {
  const { isLoading, path, isStatus, isSurface, surfacePhase } = item;
  const isOverlay = Boolean(item.isOverlay && !isSurface);
  const action = isSurface ? item.restingAction : item.action;
  const showsSurface = isSurfaceLayerShown({ isSurface, surfacePhase });
  const hasMedia = useDockHasMedia();
  const actionPathname = item.isRoutePending && path ? path : pathname;

  if (isLoading || (isOverlay && !isStatus) || showsSurface) return null;
  if (isStatus) {
    return action && isRenderableAction(action)
      ? { kind: "action", action }
      : null;
  }
  if (isTop && hasMedia && ownsPathname(path, actionPathname)) {
    return { kind: "media" };
  }
  if (!isTop && !isOverlay) return null;

  if (
    !shouldRenderInlineAction(
      { action, isLoading, isOverlay, path },
      actionPathname,
    )
  ) {
    return null;
  }
  return action && isRenderableAction(action)
    ? { kind: "action", action }
    : null;
}

const toBadgeKey = (name: unknown): string =>
  typeof name === "string" ? name.trim().toLowerCase() : "";

function useDockBadge({ badge, name }: DockItem): DockBadgeState {
  const [updates, setUpdates] = useState<Record<string, DockBadgeState>>({});

  useGlobalEvent(
    DOCK_EVENTS.UPDATE_BADGE,
    (data?: {
      color?: string;
      key?: string;
      value?: string | number | null;
    }) => {
      const key = toBadgeKey(data?.key);
      if (!data || !key) return;
      setUpdates((current) => ({
        ...current,
        [key]: {
          color: data.color,
          value: data.value,
          visible: data.value != null && data.value !== "",
        },
      }));
    },
  );

  return (
    updates[toBadgeKey(name)] ?? {
      value: badge as DockBadgeState["value"],
      visible: Boolean(badge),
    }
  );
}
