import type { AnimateOptions, Look, SpringOptions } from "@omerdlw/motion";
import type { CSSProperties } from "react";

import type { MotionViews, ResolvedTheme } from "@/react/theme";

export type DockStyleSectionName = "card" | "icon" | "title" | "description";

export type DockVisualStyleSection = Omit<CSSProperties, "scale"> & {
  className?: string;
  scale?: number;
  size?: number;
};

export type DockVisualStyleSections = Partial<
  Record<DockStyleSectionName, DockVisualStyleSection>
>;

export interface DockVisualStyleInput extends DockVisualStyleSections {
  active?: DockVisualStyleSections;
  background?: CSSProperties["background"];
  borderColor?: CSSProperties["borderColor"];
  hover?: DockVisualStyleSections;
  inactive?: DockVisualStyleSections;
  scale?: number;
}

export interface DockVisualStyle extends Record<
  DockStyleSectionName,
  DockVisualStyleSection
> {
  scale?: number;
}

export interface DockStatusTheme {
  card?: { className?: string };
  icon?: { className?: string };
  title?: { className?: string };
  description?: { className?: string; opacity?: number };
}

export interface DockItemCardPropsOptions {
  cardScale?: number;
  cardStyle?: DockVisualStyleSection;
  expanded?: boolean;
  hasExtensions?: boolean;
  isAnchoredToBottom?: boolean;
  position: number;
  stacking: DockDeckStacking;
  theme: DockTheme;
  visibleCount?: number;
}

export type DockThemeSlot =
  | "stack"
  | "backdrop"
  | "card"
  | "cardContent"
  | "cardSurface"
  | "cardShelf"
  | "cardStandard"
  | "cardHud"
  | "cardBody"
  | "cardFooter"
  | "cardAction"
  | "bannerRoot"
  | "bannerSharpImage"
  | "bannerScrim"
  | "surfaceLoader"
  | "header"
  | "headerRow"
  | "headerIcon"
  | "headerIconEmpty"
  | "headerBody"
  | "headerText"
  | "headerTitleRow"
  | "headerTitle"
  | "title"
  | "titleWrap"
  | "description"
  | "descriptionText"
  | "icon"
  | "iconMotion"
  | "iconImage"
  | "iconGlyph"
  | "iconGlyphInner"
  | "iconButton"
  | "iconBadge"
  | "iconOverlay"
  | "iconOverlayImage"
  | "iconOverlayGlyph"
  | "commandBar"
  | "commandTooltip"
  | "command"
  | "commandBadge"
  | "compact"
  | "compactFrame"
  | "compactView"
  | "compactActions"
  | "compactDivider"
  | "compactStatus"
  | "compactStatusIcon"
  | "compactStatusText"
  | "statusCard"
  | "statusIcon"
  | "statusTitle"
  | "statusDescription"
  | "surfaceHost"
  | "surfaceHostInner"
  | "surfaceShell"
  | "surfaceBody"
  | "residents"
  | "residentSide"
  | "resident"
  | "residentContent"
  | "residentTarget"
  | "hold"
  | "holdTargets"
  | "holdTarget"
  | "holdTargetLight"
  | "holdTargetContent"
  | "holdSeat"
  | "holdHalo"
  | "holdCarried"
  | "holdPicture"
  | "holdPiece"
  | "holdSide"
  | "holdButton"
  | "holdFan"
  | "holdFanItems"
  | "holdFanItem"
  | "holdCount"
  | "progress"
  | "progressRing"
  | "progressTrack"
  | "progressValue"
  | "operation"
  | "operationNews"
  | "operationText"
  | "operationValue"
  | "controls"
  | "controlAction"
  | "controlBack"
  | "controlClose"
  | "controlButton"
  | "controlBackIcon"
  | "controlHeaderButton"
  | "controlRadiusSingle"
  | "controlRadiusFirst"
  | "controlRadiusLast"
  | "controlRadiusMiddle"
  | "extensions"
  | "extensionsLeft"
  | "extensionsCenterLayer"
  | "extensionsCenter"
  | "extensionsRight"
  | "extensionPill"
  | "extensionBare"
  | "scrubber"
  | "scrubberTrack"
  | "scrubberProgress"
  | "scrubberTooltip"
  | "media"
  | "mediaGroup"
  | "mediaSpeed"
  | "mediaSkip"
  | "mediaToggle"
  | "mediaMute"
  | "mediaVolume"
  | "mediaVolumeTrack"
  | "mediaVolumeRail"
  | "mediaVolumeFill"
  | "mediaVolumeThumb"
  | "breadcrumbs"
  | "breadcrumbsNav"
  | "breadcrumbsEllipsis"
  | "breadcrumbsItem"
  | "breadcrumbsCurrent"
  | "breadcrumbsLink"
  | "breadcrumbsSeparator"
  | "loading"
  | "loadingIcon"
  | "loadingText"
  | "loadingTitle"
  | "loadingDescription"
  | "loadingAction"
  | "action"
  | "actionActive"
  | "actionFill"
  | "actionLabel"
  | "actionMuted"
  | "actionRow"
  | "actionStack"
  | "actionSurface";

export type DockTheme = ResolvedTheme<DockThemeSlot>;

export interface DockSurfaceTimings {
  dismissAction: number;
  anticipation: number;
  expandBody: number;
  collapseBody: number;
  restoreHeader: number;
}

export interface DockDeckStacking {
  collapsed: {
    offsetY: number;
    scale: number;
    opacityStep: number;
    opacityMin: number;
  };
  expanded: { offsetY: number };
  shelf: { offsetY: number; scale: number };
  visible: { stack: number; extensions: number; status: number };
}

export interface DockSceneSequence {
  enterAt?: number;
}

export interface DockHoldBox {
  height: number;
  width: number;
}

export interface DockHoldMotion {
  aimed?: DockHoldBox;
  carried?: DockHoldBox;
  drop?: AnimateOptions;
  fan?: {
    lift?: number;
    spread?: number;
    step?: number;
    transition?: AnimateOptions;
    turn?: number;
  };
  halo?: { far: number; margin: number; near: number };
  hand?: DockHoldBox;
  home?: AnimateOptions;
  pick?: AnimateOptions;
  target?: MotionViews;
}

export interface DockSceneMotion {
  anchor?: "bottom" | "top";
  sequence?: DockSceneSequence;
  shell: AnimateOptions;
  layer: MotionViews;
  resident?: MotionViews;
  residentContent?: MotionViews;
  hold?: DockHoldMotion;
  progress?: AnimateOptions;
  card?: AnimateOptions;
}

export interface DockMotion {
  scene: DockSceneMotion;
  transitions: {
    stack: AnimateOptions;
    expand: AnimateOptions;
    layout: AnimateOptions;
    cardExpanded: AnimateOptions;
    fade: AnimateOptions;
    text: AnimateOptions;
    headerSwap: AnimateOptions;
    actionDismiss: AnimateOptions;
    icon: AnimateOptions;
    badge: AnimateOptions;
    hud: AnimateOptions;
    press: AnimateOptions;
    scrubberTooltip: AnimateOptions;
    scrubberFollow: SpringOptions;
    mediaVolume: AnimateOptions;
  };
  variants: {
    fade: MotionViews;
    textCrossfade: MotionViews;
    description: (opacity: number) => MotionViews;
    headerSwap: MotionViews;
    actionDismiss: MotionViews;
    commandBar: MotionViews;
    icon: MotionViews;
    badge: MotionViews;
    hud: MotionViews;
    scrubberTooltip: MotionViews;
    breadcrumbs: MotionViews;
    compact: MotionViews;
    backdrop: MotionViews;
    press: MotionViews;
    mediaVolumeThumb: {
      idle: Look;
      dragging: Look;
    };
  };
  deck: {
    stacking: DockDeckStacking;
    breadcrumbOffset: number;
    fullscreenOpacity: number;
    origin: string;
    width?: number;
    padding?: number;
    heightVar?: string | false;
  };
  opacity: {
    banner: number;
    description: number;
  };
  drag: {
    elastic: { top: number; bottom: number };
    range: readonly [number, number];
    opacity: readonly [number, number];
    scale: readonly [number, number];
    dismiss: { offset: number; velocity: number };
  };
  skeleton: string;
  timings: {
    expandStagger: number;
    expandStaggerCap: number;
    staggerExponent?: number;
    pendingSkeleton?: number;
  };
}
