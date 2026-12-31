"use client";

import {
  type MouseEvent,
  type RefObject,
  useCallback,
  useEffect,
  useRef,
} from "react";

import { ThemeButton } from "@/react/theme";

import { DockDescription, DockTitle } from "../card/header";
import { renderIconNode } from "../card/icon";
import { DOCK_FOCUSABLE_SELECTOR, DOCK_HUD_RENDER_MODE } from "../constants";
import { useDockActionClass, useDockTheme } from "../theme";
import type { DockHudDescriptor } from "../types";
import { isValidComponentType } from "../utils";

const HUD_ICON_SIZE = 20;
const HUD_ACTIONS_STYLE = { display: "flex", flexShrink: 0, gap: 8 } as const;

const withoutEmpty = (fields: Record<string, unknown>) =>
  Object.fromEntries(
    Object.entries(fields).filter(([, value]) => value != null),
  );

function DockHudText({
  actions = [],
  description,
  icon,
  title,
}: Pick<DockHudDescriptor, "actions" | "description" | "icon" | "title">) {
  const theme = useDockTheme();
  const actionClass = useDockActionClass();
  return (
    <>
      <div className={theme.slots.headerRow}>
        {renderIconNode(icon, HUD_ICON_SIZE)}
        <div className={theme.slots.headerText}>
          {title ? <DockTitle animated={false} text={title} /> : null}
          {description ? (
            <DockDescription animated={false} text={description} />
          ) : null}
        </div>
      </div>
      <div style={HUD_ACTIONS_STYLE}>
        {actions.map(({ label, onClick, tone, variant = tone }) => (
          <ThemeButton
            key={label}
            type="button"
            data-tone={variant}
            onClick={(event: MouseEvent) => {
              event.stopPropagation();
              onClick();
            }}
            className={actionClass({ isActive: variant === "primary" })}
          >
            <span className={theme.slots.actionLabel}>{label}</span>
          </ThemeButton>
        ))}
      </div>
    </>
  );
}

export function DockHudView({
  clearHud,
  hud,
}: {
  clearHud?: ((id?: string) => void) | null;
  hud: DockHudDescriptor | null;
}) {
  const { dismiss } = useDockHudViewModel({ clearHud, hud });
  if (!hud?.isActive) return null;
  const { actions, description, icon, title } = hud;
  if (
    hud.renderMode === DOCK_HUD_RENDER_MODE.COMPONENT &&
    isValidComponentType(hud.component)
  ) {
    const Component = hud.component;
    return (
      <Component
        {...withoutEmpty({ actions, description, icon, title })}
        {...hud.props}
        onDismiss={dismiss}
      />
    );
  }
  return (
    hud.content ?? (
      <DockHudText
        actions={actions}
        description={description}
        icon={icon}
        title={title}
      />
    )
  );
}

function useDockHudViewModel({
  clearHud,
  hud,
}: {
  clearHud?: ((id?: string) => void) | null;
  hud: DockHudDescriptor | null;
}) {
  const dismiss = useCallback(() => {
    hud?.onDismiss?.();
    if (hud?.id) clearHud?.(hud.id);
  }, [clearHud, hud]);
  useEffect(() => {
    if (!hud?.isActive || !hud?.dismissOnEscape) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key !== "Escape") return;
      event.stopPropagation();
      dismiss();
    };
    window.addEventListener("keydown", onKeyDown, {
      capture: true,
    });
    return () =>
      window.removeEventListener("keydown", onKeyDown, {
        capture: true,
      });
  }, [dismiss, hud?.dismissOnEscape, hud?.isActive]);
  useEffect(() => {
    if (!hud?.isActive || !hud?.autoDismissMs) return;
    const timer = setTimeout(dismiss, hud.autoDismissMs);
    return () => clearTimeout(timer);
  }, [dismiss, hud?.autoDismissMs, hud?.isActive]);

  return { dismiss };
}

export function DockSurfaceHud({
  clearHud,
  hud,
}: {
  clearHud?: ((id?: string) => void) | null;
  hud: DockHudDescriptor | null;
}) {
  const containerRef = useRef<HTMLDivElement>(null);
  useDockHudFocus(containerRef, Boolean(hud?.isActive));
  return (
    <div ref={containerRef} data-dock-hud="" style={{ display: "contents" }}>
      <DockHudView clearHud={clearHud} hud={hud} />
    </div>
  );
}

function useDockHudFocus(
  containerRef: RefObject<HTMLElement | null>,
  active: boolean,
) {
  useEffect(() => {
    if (!active) return;
    const container = containerRef.current;
    if (!container) return;
    const previous =
      document.activeElement instanceof HTMLElement
        ? document.activeElement
        : null;
    const frame = window.requestAnimationFrame(() => {
      const target =
        container.querySelector<HTMLElement>("[data-dock-autofocus]") ??
        container.querySelector<HTMLElement>(DOCK_FOCUSABLE_SELECTOR);
      target?.focus({ preventScroll: true });
    });
    return () => {
      window.cancelAnimationFrame(frame);
      const current = document.activeElement;
      const focusLeft =
        !current || current === document.body || container.contains(current);
      if (focusLeft && previous?.isConnected) {
        previous.focus({ preventScroll: true });
      }
    };
  }, [active, containerRef]);
}
