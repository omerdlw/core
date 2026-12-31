"use client";

import { type RefObject, useEffect, useEffectEvent, useRef } from "react";

import {
  DOCK_FOCUS_RESTORE_BLOCKED_REASONS,
  DOCK_FOCUSABLE_SELECTOR,
} from "../constants";
import type { DockActions, DockItem } from "../types";

export const NO_FOCUSED_INDEX = -1;

export interface DockFocus {
  get: () => number;
  set: (index: number) => void;
}

/**
 * Which card the arrow keys start from. Only a key press reads it, so it is
 * not state: cards pass under a resting pointer while the stack opens, and
 * each of them would draw the whole dock again.
 */
export function createDockFocus(): DockFocus {
  let current = NO_FOCUSED_INDEX;
  return {
    get: () => current,
    set: (index) => {
      current = index;
    },
  };
}

export function blurActiveElement(): void {
  if (typeof document === "undefined") return;
  const activeElement = document.activeElement as HTMLElement | null;
  if (activeElement && typeof activeElement.blur === "function") {
    activeElement.blur();
  }
}

function closestMatches(target: unknown, selector: string): boolean {
  const element = target as Partial<Element> | null | undefined;
  return Boolean(
    element &&
    typeof element.closest === "function" &&
    element.closest(selector),
  );
}

export function isInteractiveTarget(target: unknown): boolean {
  return closestMatches(
    target,
    'button, a, input, textarea, select, [role="button"], [tabindex]:not([tabindex="-1"])',
  );
}

export function isModalDialogTarget(target: unknown): boolean {
  return closestMatches(target, 'dialog, [role="dialog"][aria-modal="true"]');
}

export function isEditableDockTarget(target: unknown): boolean {
  return closestMatches(
    target,
    'input, textarea, select, [contenteditable="true"]',
  );
}

function getDockFocusableElements(
  container: HTMLElement | null,
): HTMLElement[] {
  if (!container || typeof container.querySelectorAll !== "function") return [];
  return Array.from(
    container.querySelectorAll<HTMLElement>(DOCK_FOCUSABLE_SELECTOR),
  ).filter((element) => {
    if (
      !element ||
      element.tabIndex === -1 ||
      element.getAttribute("aria-hidden") === "true"
    )
      return false;
    const style =
      typeof window !== "undefined" ? window.getComputedStyle(element) : null;
    return (
      style?.display !== "none" &&
      style?.visibility !== "hidden" &&
      style?.pointerEvents !== "none"
    );
  });
}

function getDockControls(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-dock-controls]");
}

function getDockSurfaceHud(): HTMLElement | null {
  return document.querySelector<HTMLElement>("[data-dock-hud]");
}

export function getDockTabStop<T>(
  controls: readonly T[],
  surface: readonly T[],
  active: T | null,
  backward: boolean,
  onSurfaceItself = false,
): T | null {
  const head = controls[0] ?? surface[0] ?? null;
  const tail = surface.at(-1) ?? controls.at(-1) ?? null;

  if (backward) {
    if (onSurfaceItself || (surface.length > 0 && active === surface[0])) {
      return controls.at(-1) ?? tail;
    }
    return active === head ? tail : null;
  }
  if (controls.length > 0 && active === controls.at(-1)) {
    return surface[0] ?? head;
  }
  return active === tail ? head : null;
}

export function focusDockElement(element: HTMLElement | null): boolean {
  if (!element || typeof element.focus !== "function") return false;
  try {
    element.focus({ preventScroll: true });
    return document.activeElement === element;
  } catch {
    return false;
  }
}

export function shouldRestoreDockFocus(result: unknown): boolean {
  const blockedReason = (result as { blockedReason?: unknown } | null)
    ?.blockedReason;
  return (
    !result ||
    !(DOCK_FOCUS_RESTORE_BLOCKED_REASONS as readonly unknown[]).includes(
      blockedReason,
    )
  );
}

const DOCK_CARD_ATTRIBUTE = "data-dock-card";

export const getDockCardAttributes = (position: number) => ({
  [DOCK_CARD_ATTRIBUTE]: position,
});

function isDockCard(target: unknown): boolean {
  return (
    typeof HTMLElement !== "undefined" &&
    target instanceof HTMLElement &&
    target.hasAttribute(DOCK_CARD_ATTRIBUTE)
  );
}

function focusDockCard(dock: HTMLElement | null, position: number): void {
  focusDockElement(
    dock?.querySelector<HTMLElement>(
      `[${DOCK_CARD_ATTRIBUTE}="${position}"]`,
    ) ?? null,
  );
}

export function useDockKeyboard({
  dockRef,
  expanded,
  focus,
  isOverlayActive,
  navigate,
  dockItems,
  setExpanded,
}: {
  dockRef: RefObject<HTMLElement | null>;
  expanded: boolean;
  focus: DockFocus;
  isOverlayActive: boolean;
  navigate: DockActions["navigate"];
  dockItems: DockItem[];
  setExpanded: (expanded: boolean) => void;
}) {
  const moveFocus = (step: number) => {
    const count = dockItems.length;
    if (count === 0) return;
    const focusedIndex = focus.get();
    const next =
      focusedIndex === NO_FOCUSED_INDEX && step < 0
        ? count - 1
        : (focusedIndex + step + count) % count;
    focus.set(next);
    focusDockCard(dockRef.current, next);
  };

  const handleKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.defaultPrevented || isEditableDockTarget(event.target)) return;
    if (isOverlayActive || !expanded) return;

    const { key } = event;
    if (key === "Escape") {
      event.preventDefault();
      if (dockRef.current?.contains(document.activeElement))
        focusDockCard(dockRef.current, 0);
      setExpanded(false);
      return;
    }
    if (isInteractiveTarget(event.target) && !isDockCard(event.target)) return;
    const focusedIndex = focus.get();
    if (key === "Enter" && focusedIndex !== NO_FOCUSED_INDEX) {
      event.preventDefault();
      const focusedItem = dockItems[focusedIndex];
      if (focusedItem?.path) {
        void navigate(focusedItem.path, { item: focusedItem });
      }
      return;
    }

    if (key === "ArrowDown") {
      event.preventDefault();
      moveFocus(1);
      return;
    }
    if (key === "ArrowUp") {
      event.preventDefault();
      moveFocus(-1);
    }
  });

  useEffect(() => {
    if (!expanded) return;
    const onKeyDown = (event: KeyboardEvent) => handleKeyDown(event);
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [expanded]);
}

export function useDockFocusTrap({
  autoFocus = true,
  containerRef,
  enabled = true,
  onDismiss = null,
}: {
  autoFocus?: boolean;
  containerRef: RefObject<HTMLElement | null>;
  enabled?: boolean;
  onDismiss?: (() => void) | null;
}) {
  const hasAutoFocusedRef = useRef(false);

  useEffect(() => {
    if (!enabled) {
      hasAutoFocusedRef.current = false;
      return;
    }

    const container = containerRef?.current;
    if (!container) return;

    const focusFrameId = window.requestAnimationFrame(() => {
      if (hasAutoFocusedRef.current) return;
      hasAutoFocusedRef.current = true;

      const preferredTarget = container.querySelector("[data-dock-autofocus]");
      const firstTarget = autoFocus
        ? getDockFocusableElements(container)[0]
        : null;
      focusDockElement(
        preferredTarget instanceof HTMLElement
          ? preferredTarget
          : firstTarget || container,
      );
    });

    const handleKeyDown = (event: KeyboardEvent) => {
      if (
        event.key === "Escape" &&
        !event.defaultPrevented &&
        typeof onDismiss === "function"
      ) {
        event.preventDefault();
        event.stopPropagation();
        onDismiss();
        return;
      }

      if (event.key !== "Tab") return;

      const surface = [
        ...getDockFocusableElements(container),
        ...getDockFocusableElements(getDockSurfaceHud()),
      ];
      const controls = getDockFocusableElements(getDockControls());
      if (surface.length === 0 && controls.length === 0) {
        event.preventDefault();
        focusDockElement(container);
        return;
      }

      const active = document.activeElement as HTMLElement | null;
      const stop = getDockTabStop(
        controls,
        surface,
        active,
        event.shiftKey,
        active === container ||
          Boolean(active?.hasAttribute("data-dock-autofocus")),
      );
      if (!stop) return;
      event.preventDefault();
      focusDockElement(stop);
    };

    const handleFocusIn = (event: FocusEvent) => {
      const target = event.target;
      if (
        !(target instanceof Node) ||
        container.contains(target) ||
        getDockControls()?.contains(target) ||
        getDockSurfaceHud()?.contains(target)
      ) {
        return;
      }

      if (isModalDialogTarget(target)) return;

      const firstElement = getDockFocusableElements(container)[0] || container;
      focusDockElement(firstElement);
    };

    document.addEventListener("keydown", handleKeyDown);
    document.addEventListener("focusin", handleFocusIn);
    return () => {
      window.cancelAnimationFrame(focusFrameId);
      document.removeEventListener("keydown", handleKeyDown);
      document.removeEventListener("focusin", handleFocusIn);
    };
  }, [autoFocus, containerRef, enabled, onDismiss]);
}
