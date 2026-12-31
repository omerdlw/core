"use client";

import { m, Presence } from "@omerdlw/motion/react";
import { type ReactNode, Suspense } from "react";

import { ThemeSpinner, viewProps } from "@/react/theme";

import { DockCompact } from "../card/compact";
import { LoadingItemContent, StandardItemContent } from "../card/content";
import { stopPropagationOnly } from "../card/model";
import { DockHudView, DockSurfaceHud } from "../hud/view";
import { DOCK_COMPOSITOR_STYLE, useDockMotion } from "../motion";
import { SurfaceReady } from "../residents/hooks";
import { DockSurfaceExtensionsBar } from "../surface/extensions/bar";
import { DockSurfaceShell } from "../surface/shell";
import { useDockTheme } from "../theme";
import type {
  DockActionDescriptor,
  DockBadgeState,
  DockCompactProps,
  DockHudDescriptor,
  DockItem,
  DockItemSurfaceFields,
  DockVisualStyle,
} from "../types";
import { isValidComponentType } from "../utils";
import { DOCK_SCENE_KIND, type DockSceneLayer } from "./scene";

export interface DockLayerContext {
  activeItem: DockItem | null;
  badge: DockBadgeState;
  clearHud: ((id?: string) => void) | null;
  compact: DockCompactProps | null;
  contextCommands: DockActionDescriptor[];
  footerNode: ReactNode;
  hud: DockHudDescriptor | null;
  itemStyle: DockVisualStyle;
  pathname: string;
  surfaceHud: DockHudDescriptor | null;
}

function SurfaceLoader() {
  const theme = useDockTheme();
  return (
    <div className={theme.slots.surfaceLoader}>
      <ThemeSpinner />
    </div>
  );
}

function SurfaceLayerContent({
  context,
  isActive,
  surface,
}: {
  context: DockLayerContext;
  isActive: boolean;
  surface: DockItemSurfaceFields;
}) {
  const theme = useDockTheme();
  const dockMotion = useDockMotion();
  const item = context.activeItem;
  const SurfaceComponent = surface.surfaceComponent;
  const title = surface.surfaceTitle ?? item?.title ?? item?.name ?? "";
  const onClose =
    surface.dismissible === false
      ? null
      : surface.minimizeSurface ||
        surface.closeAllSurfaces ||
        surface.closeSurface ||
        item?.onClose;
  const surfaceHud = isActive ? context.surfaceHud : null;
  return (
    <div className={theme.slots.surfaceHost} onClick={stopPropagationOnly}>
      <div className={theme.slots.surfaceHostInner}>
        <DockSurfaceShell
          title={title}
          onClose={onClose}
          allowSwipeDismiss={surface.allowSwipeDismiss !== false}
          autoFocus={surface.autoFocus !== false}
          isActive={isActive}
          surfaceId={surface.surfaceId}
          surfaceWidth={surface.width}
        >
          {isValidComponentType(SurfaceComponent) ? (
            <Suspense fallback={<SurfaceLoader />}>
              <SurfaceComponent
                close={surface.closeSurface}
                closeAll={surface.closeAllSurfaces}
                minimize={surface.minimizeSurface}
                surfaceWidth={surface.width}
                {...surface.surfaceProps}
              />
              <SurfaceReady />
            </Suspense>
          ) : (
            surface.surfaceContent
          )}
        </DockSurfaceShell>
      </div>
      {isActive ? <DockSurfaceExtensionsBar activeItem={item} /> : null}
      <Presence propagate={false} initial={false}>
        {surfaceHud ? (
          <m.div
            key={`dock-surface-hud:${surfaceHud.id || "active"}`}
            data-placement="surface"
            {...viewProps(dockMotion.variants.hud)}
            timing={dockMotion.transitions.hud}
            style={DOCK_COMPOSITOR_STYLE}
            className={theme.slots.cardHud}
          >
            <DockSurfaceHud clearHud={context.clearHud} hud={surfaceHud} />
          </m.div>
        ) : null}
      </Presence>
    </div>
  );
}

function RouteLayerContent({ context }: { context: DockLayerContext }) {
  const item = context.activeItem;
  if (!item) return null;
  return (
    <StandardItemContent
      item={item}
      activeItem={item}
      isTop
      isActive
      itemStyle={context.itemStyle}
      badge={context.badge}
      contextCommands={context.contextCommands}
      pathname={context.pathname}
      footerNode={
        context.footerNode ? <Suspense>{context.footerNode}</Suspense> : null
      }
    />
  );
}

function HudLayerContent({ context }: { context: DockLayerContext }) {
  const theme = useDockTheme();
  return (
    <div className={theme.slots.cardHud}>
      <DockHudView clearHud={context.clearHud} hud={context.hud} />
    </div>
  );
}

function CompactLayerContent({ context }: { context: DockLayerContext }) {
  if (!context.compact) return null;
  return (
    <DockCompact
      {...context.compact}
      action={
        context.footerNode ? <Suspense>{context.footerNode}</Suspense> : null
      }
    />
  );
}

export function DockLayerContent({
  context,
  layer,
}: {
  context: DockLayerContext;
  layer: DockSceneLayer;
}) {
  switch (layer.kind) {
    case DOCK_SCENE_KIND.SURFACE:
      return layer.surface ? (
        <SurfaceLayerContent
          context={context}
          isActive={layer.isActive}
          surface={layer.surface}
        />
      ) : null;
    case DOCK_SCENE_KIND.HUD:
      return <HudLayerContent context={context} />;
    case DOCK_SCENE_KIND.COMPACT:
      return <CompactLayerContent context={context} />;
    case DOCK_SCENE_KIND.LOADING:
      return <LoadingItemContent />;
    default:
      return <RouteLayerContent context={context} />;
  }
}
