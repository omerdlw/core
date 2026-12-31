"use client";

import { m } from "@omerdlw/motion/react";
import type { ReactNode } from "react";
import { type MouseEvent } from "react";

import { cn } from "@/foundation/recipes";
import { useRouter } from "@/react/router";
import { ThemeButton, viewProps } from "@/react/theme";

import { useDockActions } from "../context";
import { useDockMotion } from "../motion";
import { useDockActionClass, useDockTheme } from "../theme";
import type { ErrorActionsProps, GuardActionsProps } from "../types";

interface ActionButtonProps {
  children: ReactNode;
  onPress: () => void;
}

export function ActionButton({ children, onPress }: ActionButtonProps) {
  const theme = useDockTheme();
  const actionClass = useDockActionClass();
  return (
    <ThemeButton
      type="button"
      onClick={(e: MouseEvent) => {
        e.stopPropagation();
        onPress();
      }}
      className={actionClass({
        variant: theme.slots.actionMuted,
        className: theme.slots.actionFill,
      })}
    >
      <span className={theme.slots.actionLabel}>{children}</span>
    </ThemeButton>
  );
}

export function ErrorActions({
  onRetry,
  onRefresh,
  retryLabel = "Retry",
  refreshLabel = "Refresh",
  retryText,
  refreshText,
  className = "",
}: ErrorActionsProps) {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  const effectiveRetry = retryLabel || retryText || "Retry";
  const effectiveRefresh = refreshLabel || refreshText || "Refresh";
  return (
    <m.div
      {...viewProps(dockMotion.variants.textCrossfade)}
      timing={dockMotion.transitions.fade}
      className={cn(theme.slots.actionRow, className)}
    >
      <ActionButton
        onPress={() => {
          onRefresh?.();
        }}
      >
        {effectiveRefresh}
      </ActionButton>
      <ActionButton
        onPress={() => {
          onRetry?.();
        }}
      >
        {effectiveRetry}
      </ActionButton>
    </m.div>
  );
}

export function GuardActions({
  onCancel,
  onConfirm,
  cancelLabel = "Stay",
  confirmLabel = "Leave",
  cancelText,
  confirmText,
  className = "",
}: GuardActionsProps) {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  const effectiveCancel = cancelLabel || cancelText || "Stay";
  const effectiveConfirm = confirmLabel || confirmText || "Leave";
  return (
    <m.div
      {...viewProps(dockMotion.variants.textCrossfade)}
      timing={dockMotion.transitions.fade}
      className={cn(theme.slots.actionRow, className)}
    >
      <ActionButton
        onPress={() => {
          onCancel?.();
        }}
      >
        {effectiveCancel}
      </ActionButton>
      <ActionButton
        onPress={() => {
          onConfirm?.();
        }}
      >
        {effectiveConfirm}
      </ActionButton>
    </m.div>
  );
}

export function NotFoundActions({ className = "" }: { className?: string }) {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  const router = useRouter();
  const { navigate } = useDockActions();
  return (
    <m.div
      {...viewProps(dockMotion.variants.textCrossfade)}
      timing={dockMotion.transitions.fade}
      className={cn(theme.slots.actionRow, className)}
    >
      <ActionButton
        onPress={() => {
          router.back();
        }}
      >
        Go back
      </ActionButton>
      <ActionButton
        onPress={() => {
          void navigate("/", { force: true });
        }}
      >
        Home
      </ActionButton>
    </m.div>
  );
}
