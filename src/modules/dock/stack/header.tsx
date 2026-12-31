"use client";

import { m, Presence } from "@omerdlw/motion/react";
import {
  cloneElement,
  type ComponentType,
  createElement,
  isValidElement,
  type MouseEvent,
  type ReactElement,
  type ReactNode,
  use,
  useSyncExternalStore,
} from "react";

import { cn } from "@/foundation/recipes";
import {
  exitOf,
  lookOf,
  type MotionViews,
  ThemeButton,
  ThemeIcon,
} from "@/react/theme";

import { CONTROL_ICON_SIZE } from "../constants";
import {
  ACTIVE_SURFACE_KEY,
  DockSurfaceHeaderRadiusContext,
  SurfaceExtensionsContext,
} from "../surface/context";
import {
  applyControlRadius,
  getControlRadiusClass,
} from "../surface/header-button";
import { useDockTheme } from "../theme";
import type { DockItemSurfaceFields, DockSlotContent } from "../types";
import { DOCK_SCENE_KIND, type DockScene } from "./scene";
import { type DockSceneSequence, getSequenceHolds } from "./sequence";
import { CENTRED } from "./stage";

const NOOP_SUBSCRIBE = () => () => {};

const OVERLAY_STYLE = Object.freeze({
  inset: 0,
  pointerEvents: "none",
  position: "absolute",
} as const);

export function useHeaderAction(
  surfaceId: DockItemSurfaceFields["surfaceId"],
): DockSlotContent | null {
  const store = use(SurfaceExtensionsContext)?.headerActions ?? null;
  return useSyncExternalStore(
    store?.subscribe ?? NOOP_SUBSCRIBE,
    () => (store ? store.getAction(surfaceId ?? ACTIVE_SURFACE_KEY) : null),
    () => null,
  );
}

function renderSlot(slot: DockSlotContent | null | undefined): ReactNode {
  if (slot == null) return null;
  return typeof slot === "function"
    ? createElement(slot as ComponentType)
    : (slot as ReactNode);
}

function withRadius(node: ReactNode, radius: string): ReactNode {
  if (!isValidElement(node)) return node;
  const element = node as ReactElement<{ className?: string }>;
  return cloneElement(element, {
    className: applyControlRadius(element.props?.className, radius),
  });
}

function DockSceneHeaderRow({ surface }: { surface: DockItemSurfaceFields }) {
  const theme = useDockTheme();
  const dynamicAction = useHeaderAction(surface.surfaceId);
  const action = renderSlot(dynamicAction ?? surface.surfaceHeaderAction);
  const close =
    surface.dismissible === false
      ? null
      : (surface.closeAllSurfaces ?? surface.closeSurface ?? null);
  const back =
    surface.onBack || (surface.canGoBack ? surface.closeSurface : null) || null;
  const keys = [
    action ? "action" : null,
    back ? "back" : null,
    close ? "close" : null,
  ].filter((key): key is string => key !== null);
  const radiusFor = (key: string) =>
    getControlRadiusClass(theme.slots, key, keys);
  const closeLabel = surface.surfaceCloseLabel || "Close surface";
  const backLabel = surface.surfaceBackLabel || "Go back";
  return (
    <>
      {action ? (
        <div className={cn(theme.slots.controlAction, radiusFor("action"))}>
          <DockSurfaceHeaderRadiusContext value={radiusFor("action")}>
            {withRadius(action, radiusFor("action"))}
          </DockSurfaceHeaderRadiusContext>
        </div>
      ) : null}
      {back ? (
        <div className={cn(theme.slots.controlBack, radiusFor("back"))}>
          <ThemeButton
            type="button"
            onClick={(event: MouseEvent) => {
              event.stopPropagation();
              back();
            }}
            className={cn(theme.slots.controlButton, radiusFor("back"))}
            aria-label={backLabel}
            title={backLabel}
            style={theme.styles.controlButton}
          >
            <ThemeIcon
              icon="back"
              size={CONTROL_ICON_SIZE}
              className={theme.slots.controlBackIcon}
            />
          </ThemeButton>
        </div>
      ) : null}
      {close ? (
        <div className={cn(theme.slots.controlClose, radiusFor("close"))}>
          <ThemeButton
            type="button"
            onClick={(event: MouseEvent) => {
              event.stopPropagation();
              close();
            }}
            className={cn(theme.slots.controlButton, radiusFor("close"))}
            aria-label={closeLabel}
            title={closeLabel}
            style={theme.styles.controlButton}
          >
            <ThemeIcon icon="close" size={CONTROL_ICON_SIZE} />
          </ThemeButton>
        </div>
      ) : null}
    </>
  );
}

export function DockSceneHeader({
  direction,
  isSequenced,
  lift,
  scene,
  sequence,
  variants,
  width,
}: {
  direction: number;
  isSequenced: boolean;
  /** How far the closed stack peeks above the card, which the row clears. */
  lift: number;
  scene: DockScene;
  sequence: DockSceneSequence;
  variants: MotionViews;
  width: number;
}) {
  const theme = useDockTheme();
  const { headerHeldKey: heldKey } = getSequenceHolds(
    useSyncExternalStore(
      sequence.subscribe,
      sequence.getSnapshot,
      sequence.getSnapshot,
    ),
    isSequenced,
  );
  const surfaces =
    scene.activeKind === DOCK_SCENE_KIND.SURFACE
      ? scene.layers.filter((layer) => !layer.isResident)
      : [];
  return (
    <div data-dock-controls="" style={OVERLAY_STYLE}>
      <Presence propagate={false} initial={false} data={direction}>
        {surfaces.map((layer) =>
          layer.surface ? (
            <m.div
              key={layer.key}
              enter={lookOf(variants.enter, direction)}
              animate={lookOf(
                variants[
                  layer.key === heldKey
                    ? "enter"
                    : layer.isActive
                      ? "visible"
                      : "hidden"
                ],
                direction,
              )}
              exit={exitOf(variants.exit)}
              aria-hidden={layer.isActive ? undefined : true}
              inert={layer.isActive ? undefined : true}
              className={theme.slots.controls}
              style={{
                ...theme.styles.controls,
                ...CENTRED,
                width,
                marginBottom: lift,
                pointerEvents: "none",
                willChange: "transform, opacity, filter",
              }}
            >
              <DockSceneHeaderRow surface={layer.surface} />
            </m.div>
          ) : null,
        )}
      </Presence>
    </div>
  );
}
