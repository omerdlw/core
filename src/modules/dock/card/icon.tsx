"use client";

import { m, Presence } from "@omerdlw/motion/react";
import type { ReactNode } from "react";

import { cn } from "@/foundation/recipes";
import { isImageIconSource } from "@/foundation/utils";
import { ThemeIcon, viewProps } from "@/react/theme";

import { getDockActionMotionProps, useDockMotion } from "../motion";
import { getImageIconStyle, splitStyle, useDockTheme } from "../theme";
import type {
  DockIconOverlayProps,
  DockIconProps,
  DockIconSource,
} from "../types";
import { stopAndPrevent } from "./model";

const DEFAULT_ICON_SIZE = 24;
const OVERLAY_ICON_SIZE = 12;

function DockIconOverlay({ overlay }: DockIconOverlayProps) {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  if (!overlay?.icon) return null;
  const { icon, onClick, title = "" } = overlay;

  const isInteractive = typeof onClick === "function";
  const overlayKey = typeof icon === "string" ? icon : "icon-node";
  const content =
    typeof icon === "string" && isImageIconSource(icon) ? (
      <span
        className={theme.slots.iconOverlayImage}
        style={{ backgroundImage: `url(${icon})` }}
      />
    ) : (
      <span className={theme.slots.iconOverlayGlyph}>
        {renderIconNode(icon, OVERLAY_ICON_SIZE)}
      </span>
    );

  return (
    <Presence propagate={false} mode="popLayout">
      {isInteractive ? (
        <m.button
          key={overlayKey}
          type="button"
          onClick={(event) => {
            stopAndPrevent(event);
            onClick?.(event);
          }}
          title={title || undefined}
          aria-label={title || "Action"}
          {...viewProps(dockMotion.variants.badge)}
          timing={dockMotion.transitions.badge}
          data-interactive={isInteractive}
          className={theme.slots.iconOverlay}
          style={theme.styles.iconOverlay}
        >
          {content}
        </m.button>
      ) : (
        <m.div
          key={overlayKey}
          title={title || undefined}
          aria-label={title || undefined}
          {...viewProps(dockMotion.variants.badge)}
          timing={dockMotion.transitions.badge}
          data-interactive={isInteractive}
          className={theme.slots.iconOverlay}
          style={theme.styles.iconOverlay}
        >
          {content}
        </m.div>
      )}
    </Presence>
  );
}

export function DockIcon({
  icon,
  iconOverlay = null,
  style,
  onClick = null,
  ariaLabel = undefined,
  animated = true,
}: DockIconProps) {
  const dockMotion = useDockMotion();
  const theme = useDockTheme();
  const { className, inlineStyle } = splitStyle(style);
  const { size = DEFAULT_ICON_SIZE, ...iconStyle } = inlineStyle;

  const iconKey = typeof icon === "string" ? icon : "icon-node";
  const iconContent =
    typeof icon === "string" && isImageIconSource(icon) ? (
      <div
        className={cn(theme.slots.iconImage, className)}
        style={{ ...getImageIconStyle(iconStyle, icon) }}
      />
    ) : (
      <div className={cn(theme.slots.iconGlyph, className)} style={iconStyle}>
        <span className={theme.slots.iconGlyphInner}>
          {renderIconNode(icon, size)}
        </span>
      </div>
    );

  const iconElement = animated ? (
    <Presence propagate={false} mode="popLayout" initial={false}>
      <m.div
        key={iconKey}
        {...viewProps(dockMotion.variants.icon)}
        timing={dockMotion.transitions.icon}
        className={theme.slots.iconMotion}
      >
        {iconContent}
      </m.div>
    </Presence>
  ) : (
    <div className={theme.slots.iconMotion}>{iconContent}</div>
  );

  return (
    <div className={theme.slots.icon}>
      {typeof onClick === "function" ? (
        <m.button
          {...getDockActionMotionProps(dockMotion)}
          type="button"
          className={theme.slots.iconButton}
          onClick={onClick}
          aria-label={ariaLabel || "Open"}
        >
          {iconElement}
        </m.button>
      ) : (
        iconElement
      )}
      <DockIconOverlay overlay={iconOverlay} />
    </div>
  );
}

export function renderIconNode(icon: DockIconSource, size: number): ReactNode {
  return typeof icon === "string" ? (
    <ThemeIcon icon={icon} size={size} />
  ) : (
    icon
  );
}
