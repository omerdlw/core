"use client";

import { m, Presence } from "@omerdlw/motion/react";
import { type SyntheticEvent, useEffect, useState } from "react";

import { cn } from "@/foundation/recipes";
import { lookOf, viewProps } from "@/react/theme";

import { useDockMedia, useDockMediaActions } from "../context";
import { DockHudView } from "../hud/view";
import { DOCK_COMPOSITOR_STYLE, useDockMotion } from "../motion";
import { useDockTheme } from "../theme";
import type { StandardItemContentProps } from "../types";
import { DockCardHeader } from "./header";
import {
  shouldShowMediaIcon,
  stopAndPrevent,
  stopPropagationOnly,
} from "./model";

export function LoadingItemContent() {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  return (
    <div className={theme.slots.loading}>
      <div className={cn(theme.slots.loadingIcon, dockMotion.skeleton)} />
      <div className={theme.slots.loadingText}>
        <div className={cn(theme.slots.loadingTitle, dockMotion.skeleton)} />
        <div
          className={cn(theme.slots.loadingDescription, dockMotion.skeleton)}
        />
      </div>
    </div>
  );
}

export function StandardItemContent({
  item: propItem,
  link,
  activeItem = null,
  isTop = false,
  itemStyle,
  badge,
  isActive = false,
  footerNode,
  isActionDismissed = false,
  isHudActive = false,
  hud = null,
  clearHud = null,
  contextCommands = [],
  pathname,
}: StandardItemContentProps) {
  const dockMotion = useDockMotion();
  const footerViews = dockMotion.variants.textCrossfade;
  const {
    item,
    isPlaying,
    showVideoIcon,
    description,
    effectiveIconOverlay,
    isIconInteractive,
    handleIconClick,
  } = useStandardItemContentModel({
    item: propItem,
    link,
    activeItem,
    isTop,
    itemStyle,
    badge,
    isActive,
    footerNode,
    isHudActive,
    hud,
    clearHud,
    contextCommands,
    pathname,
  });
  const theme = useDockTheme();
  const isSkeleton = usePendingSkeleton(
    Boolean(isTop && item.isRoutePending && !item.isStatus && !isHudActive),
  );
  const footerAnimate = lookOf(
    isActionDismissed
      ? dockMotion.variants.actionDismiss.exit
      : footerViews.visible,
  );
  const footerTransition = isActionDismissed
    ? dockMotion.transitions.actionDismiss
    : dockMotion.transitions.fade;
  const footer = footerNode ? (
    <m.div
      key="dock-card-footer"
      {...viewProps(footerViews)}
      animate={footerAnimate}
      timing={footerTransition}
      className={theme.slots.cardFooter}
      style={theme.styles.cardFooter}
    >
      <Presence propagate={false} mode="popLayout" initial={false}>
        <m.div
          key={isSkeleton ? "dock-card-action:skeleton" : "dock-card-action"}
          {...viewProps(dockMotion.variants.textCrossfade)}
          timing={dockMotion.transitions.fade}
          className={theme.slots.cardAction}
          onClick={stopPropagationOnly}
        >
          {isSkeleton ? (
            <div
              className={cn(theme.slots.loadingAction, dockMotion.skeleton)}
            />
          ) : (
            footerNode
          )}
        </m.div>
      </Presence>
    </m.div>
  ) : null;
  return (
    <Presence propagate={false} mode="wait" initial={false}>
      {isTop && isHudActive ? (
        <m.div
          key={`dock-hud:${hud?.id || "active"}`}
          {...viewProps(dockMotion.variants.hud)}
          timing={dockMotion.transitions.hud}
          style={DOCK_COMPOSITOR_STYLE}
          className={theme.slots.cardHud}
        >
          <DockHudView clearHud={clearHud || undefined} hud={hud} />
        </m.div>
      ) : (
        <m.div
          key="dock-standard-content"
          {...viewProps(dockMotion.variants.fade)}
          enter={false}
          timing={dockMotion.transitions.text}
          style={
            isTop
              ? { ...DOCK_COMPOSITOR_STYLE, willChange: "transform" }
              : undefined
          }
          className={theme.slots.cardBody}
        >
          <DockCardHeader
            item={item}
            activeItem={activeItem}
            itemStyle={itemStyle}
            badge={badge}
            showVideoIcon={showVideoIcon}
            isPlaying={isPlaying}
            effectiveIconOverlay={effectiveIconOverlay}
            isIconInteractive={isIconInteractive}
            handleIconClick={handleIconClick}
            description={description}
            isTop={isTop}
            contextCommands={contextCommands}
            isSkeleton={isSkeleton}
          />
          <Presence propagate={false} mode="popLayout" initial={false}>
            {footer}
          </Presence>
        </m.div>
      )}
    </Presence>
  );
}

function useStandardItemContentModel({
  item: propItem,
  link,
  isActive = false,
}: StandardItemContentProps) {
  const item = (propItem ?? link)!;
  const { hasMedia, isPlaying } = useDockMedia();
  const { toggle: toggleMedia } = useDockMediaActions();
  const showVideoIcon = shouldShowMediaIcon({
    isActive,
    hasMedia,
    isStatus: item.isStatus,
  });
  const description = item.description;
  const effectiveIconOverlay = showVideoIcon ? null : item.iconOverlay;
  const isIconInteractive = Boolean(item.onClick || showVideoIcon);
  const handleIconClick = (event: SyntheticEvent) => {
    if (showVideoIcon) {
      stopAndPrevent(event);
      toggleMedia();
      return;
    }
    if (item.onClick) {
      stopAndPrevent(event);
      item.onClick(event);
    }
  };

  return {
    item,
    isPlaying,
    showVideoIcon,
    description,
    effectiveIconOverlay,
    isIconInteractive,
    handleIconClick,
  };
}

function usePendingSkeleton(isPending: boolean): boolean {
  const delay = useDockMotion().timings.pendingSkeleton ?? 0;
  const [isDue, setIsDue] = useState(false);
  if (!isPending && isDue) setIsDue(false);

  useEffect(() => {
    if (!isPending || delay <= 0) return;
    const timer = setTimeout(() => setIsDue(true), delay * 1000);
    return () => clearTimeout(timer);
  }, [delay, isPending]);

  return isPending && (delay <= 0 || isDue);
}
