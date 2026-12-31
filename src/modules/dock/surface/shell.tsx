"use client";

import { drag, type DragInfo } from "@omerdlw/motion/drag";
import { m, useDerived, useValue } from "@omerdlw/motion/react";
import {
  type PointerEvent,
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
} from "react";

import { cn } from "@/foundation/recipes";
import { interpolate } from "@/foundation/utils/interpolate";
import { useOverlay } from "@/react/hooks";

import { VISUALLY_HIDDEN } from "../constants";
import {
  DOCK_COMPOSITOR_STYLE,
  DOCK_SURFACE_DRAG_CONSTRAINTS,
  useDockMotion,
} from "../motion";
import { useDockFocusTrap } from "../stack/focus";
import { useDockTheme } from "../theme";
import type { DockSurfaceShellProps } from "../types";
import { ACTIVE_SURFACE_KEY, SurfaceItemContext } from "./context";

const SURFACE_DRAG_IGNORE_SELECTOR =
  'input, textarea, select, [role="slider"], [data-no-surface-drag], [data-lenis-prevent]';

export function DockSurfaceShell({
  ref,
  title = "",
  onClose = null,
  allowSwipeDismiss = true,
  autoFocus = true,
  className = "",
  contentClassName = "",
  children,
  isActive = true,
  surfaceId = null,
  surfaceWidth = null,
}: DockSurfaceShellProps) {
  const {
    setSurfaceElementRef,
    titleId,
    dragY,
    dragOpacity,
    dragScale,
    canDragDismiss,
    handleSurfacePointerDown,
    surfaceItemValue,
  } = useDockSurfaceShellModel({
    ref,
    title,
    onClose,
    allowSwipeDismiss,
    autoFocus,
    className,
    contentClassName,
    children,
    isActive,
    surfaceId,
    surfaceWidth,
  });
  const theme = useDockTheme();
  return (
    <SurfaceItemContext value={surfaceItemValue}>
      <m.section
        ref={setSurfaceElementRef}
        role="dialog"
        aria-modal="true"
        aria-hidden={isActive ? undefined : true}
        aria-labelledby={titleId}
        inert={isActive ? undefined : true}
        tabIndex={-1}
        className={cn(theme.slots.surfaceShell, className)}
        style={{
          WebkitBackfaceVisibility:
            DOCK_COMPOSITOR_STYLE.WebkitBackfaceVisibility,
          backfaceVisibility: DOCK_COMPOSITOR_STYLE.backfaceVisibility,
          WebkitFontSmoothing: DOCK_COMPOSITOR_STYLE.WebkitFontSmoothing,
          y: dragY,
          opacity: dragOpacity,
          scale: dragScale,
          outline: "none",
          // A finger pans sideways; up and down belongs to the drag.
          touchAction: canDragDismiss ? "pan-x" : undefined,
        }}
        onPointerDown={handleSurfacePointerDown}
      >
        {title && (
          <h2 id={titleId} style={VISUALLY_HIDDEN}>
            {title}
          </h2>
        )}
        <div
          style={DOCK_COMPOSITOR_STYLE}
          className={cn(theme.slots.surfaceBody, contentClassName)}
        >
          {children}
        </div>
      </m.section>
    </SurfaceItemContext>
  );
}

function forwardRef(
  ref: DockSurfaceShellProps["ref"],
  node: HTMLElement | null,
) {
  if (typeof ref === "function") ref(node);
  else if (ref) (ref as { current: HTMLElement | null }).current = node;
}

export function useDockSurfaceShellModel({
  ref,
  onClose = null,
  allowSwipeDismiss = true,
  autoFocus = true,
  isActive = true,
  surfaceId = null,
  surfaceWidth = null,
}: DockSurfaceShellProps) {
  const surfaceElementRef = useRef<HTMLElement | null>(null);
  const setSurfaceElementRef = useCallback(
    (node: HTMLElement | null) => {
      surfaceElementRef.current = node;
      forwardRef(ref, node);
    },
    [ref],
  );
  const titleId =
    surfaceId == null ? undefined : `dock-surface-title-${surfaceId}`;
  const dockMotion = useDockMotion();
  const { opacity, range, scale } = dockMotion.drag;
  const dragY = useValue(0);
  const dragOpacity = useDerived(() =>
    interpolate(dragY.get(), range, opacity),
  );
  const dragScale = useDerived(() => interpolate(dragY.get(), range, scale));
  useOverlay(isActive);
  useDockFocusTrap({
    autoFocus,
    containerRef: surfaceElementRef,
    enabled: isActive,
    onDismiss: typeof onClose === "function" ? onClose : null,
  });
  const canDragDismiss = Boolean(
    isActive && allowSwipeDismiss && typeof onClose === "function",
  );
  const handleDragEnd = useEffectEvent((info: DragInfo) => {
    if (!canDragDismiss) return;
    if (isSwipeDismissGesture(info, dockMotion.drag.dismiss)) onClose?.();
  });
  const dragRef = useRef<ReturnType<typeof drag> | null>(null);
  const { elastic } = dockMotion.drag;
  useEffect(() => {
    const element = surfaceElementRef.current;
    if (!element || !canDragDismiss) return;
    const controller = drag(element, {
      constraints: DOCK_SURFACE_DRAG_CONSTRAINTS,
      elastic,
      listen: false,
      onEnd: (info) => handleDragEnd(info),
      y: dragY,
    });
    dragRef.current = controller;
    return () => {
      dragRef.current = null;
      controller.stop();
    };
  }, [canDragDismiss, dragY, elastic]);
  const handleSurfacePointerDown = (event: PointerEvent<HTMLElement>) => {
    const target = event.target as HTMLElement | null;
    if (target?.closest?.(SURFACE_DRAG_IGNORE_SELECTOR)) return;
    dragRef.current?.start(event.nativeEvent);
  };
  const resolvedSurfaceId = surfaceId || ACTIVE_SURFACE_KEY;
  const surfaceItemValue = useMemo(
    () => ({ id: resolvedSurfaceId, width: surfaceWidth }),
    [resolvedSurfaceId, surfaceWidth],
  );

  return {
    setSurfaceElementRef,
    titleId,
    dragY,
    dragOpacity,
    dragScale,
    canDragDismiss,
    handleSurfacePointerDown,
    surfaceItemValue,
  };
}

export function isSwipeDismissGesture(
  info: DragInfo,
  dismiss: { offset: number; velocity: number },
) {
  return info.offset.y > dismiss.offset || info.velocity.y > dismiss.velocity;
}
