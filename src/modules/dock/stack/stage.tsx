"use client";

import { m, Presence, useIsPresent } from "@omerdlw/motion/react";
import {
  type CSSProperties,
  type ReactNode,
  type RefObject,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { exitOf, lookOf, type MotionViews } from "@/react/theme";

import { DOCK_SCENE_KIND, type DockScene, type DockSceneLayer } from "./scene";
import { type DockSceneSequence, getSequenceHolds } from "./sequence";

export interface DockLayerSize {
  width: number;
  height: number;
}

const COMPOSITOR = Object.freeze({
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
  willChange: "transform, opacity, filter",
} as const);

export type DockLayerAnchor = "bottom" | "top";

/**
 * Centres an absolute box, one wider than its parent too, and leaves `translate`
 * and `transform` to the looks that move and size it.
 */
export const CENTRED = {
  left: "-100vw",
  marginInline: "auto",
  right: "-100vw",
} as const;

function getLayerStyle({
  anchor,
  isContentSized,
  isLeaving,
  padding,
  width,
}: {
  anchor: DockLayerAnchor;
  isContentSized: boolean;
  isLeaving: boolean;
  padding: number;
  width: number;
}): CSSProperties {
  return {
    ...COMPOSITOR,
    [anchor]: padding,
    ...CENTRED,
    maxWidth: width,
    pointerEvents: isLeaving ? "none" : undefined,
    position: "absolute",
    width: isContentSized ? "max-content" : width,
  };
}

function readLayerSize(element: HTMLElement): DockLayerSize {
  return { height: element.offsetHeight, width: element.offsetWidth };
}

function useActiveLayerSize(
  elementRef: RefObject<HTMLElement | null>,
  dependency: string,
  onSize: (size: DockLayerSize) => void,
) {
  const live = useRef(onSize);
  useLayoutEffect(() => {
    live.current = onSize;
  });
  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    live.current(readLayerSize(element));
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(() => {
      live.current(readLayerSize(element));
    });
    observer.observe(element);
    return () => observer.disconnect();
  }, [dependency, elementRef]);
}

function DockStageLayer({
  anchor,
  children,
  direction,
  elementRef,
  isActive,
  isContentSized,
  isHeld,
  onLeft,
  onShown,
  padding,
  variants,
  width,
}: {
  anchor: DockLayerAnchor;
  isHeld: boolean;
  onLeft: () => void;
  onShown: (() => void) | null;
  children: ReactNode;
  direction: number;
  elementRef: RefObject<HTMLDivElement | null> | null;
  isActive: boolean;
  isContentSized: boolean;
  padding: number;
  variants: MotionViews;
  width: number;
}) {
  const isPresent = useIsPresent();
  const [isHiddenSettled, setIsHiddenSettled] = useState(!isActive);
  if (isActive && isHiddenSettled) setIsHiddenSettled(false);
  const [ownWidth, setOwnWidth] = useState(width);
  if (isActive && isPresent && ownWidth !== width) setOwnWidth(width);
  const isShown = isPresent && isActive;
  const state = isHeld ? "enter" : isActive ? "visible" : "hidden";
  const ownRef = useRef<HTMLDivElement | null>(null);
  useLayoutEffect(() => {
    const element = ownRef.current;
    if (!isShown || !elementRef || !element) return;
    elementRef.current = element;
    return () => {
      if (elementRef.current === element) elementRef.current = null;
    };
  }, [elementRef, isShown]);
  return (
    <m.div
      ref={ownRef}
      enter={lookOf(variants.enter, direction)}
      animate={lookOf(variants[state], direction)}
      animateKey={state}
      exit={exitOf(variants.exit)}
      onRest={(phase) => {
        const settled = phase === "exit" ? "exit" : state;
        if (settled === "hidden") setIsHiddenSettled(true);
        if (settled === "hidden" || settled === "exit") onLeft();
        if (settled === "visible") onShown?.();
      }}
      aria-hidden={isShown ? undefined : true}
      inert={isShown ? undefined : true}
      hidden={!isShown && isHiddenSettled}
      data-dock-layer={isShown ? "active" : "idle"}
      style={getLayerStyle({
        anchor,
        isContentSized,
        isLeaving: !isShown,
        padding,
        width: isShown ? width : ownWidth,
      })}
    >
      {children}
    </m.div>
  );
}

export function DockStage({
  anchor,
  contentWidth,
  direction,
  isSequenced,
  onActiveSize,
  padding,
  renderLayer,
  scene,
  sequence,
  variants,
}: {
  anchor: DockLayerAnchor;
  contentWidth: number;
  direction: number;
  isSequenced: boolean;
  onActiveSize: (size: DockLayerSize) => void;
  sequence: DockSceneSequence;
  padding: number;
  renderLayer: (layer: DockSceneLayer) => ReactNode;
  scene: DockScene;
  variants: MotionViews;
}) {
  const activeRef = useRef<HTMLDivElement | null>(null);
  const isContentSized = scene.activeKind === DOCK_SCENE_KIND.COMPACT;
  const live = useRef(onActiveSize);
  useLayoutEffect(() => {
    live.current = onActiveSize;
  });
  const remeasure = (key: string) => {
    const element = activeRef.current;
    if (element) live.current(readLayerSize(element));
    sequence.onLayerShown(key);
  };
  const { heldKey } = getSequenceHolds(
    useSyncExternalStore(
      sequence.subscribe,
      sequence.getSnapshot,
      sequence.getSnapshot,
    ),
    isSequenced,
  );
  const contents = useMemo(
    () => new Map(scene.layers.map((layer) => [layer.key, renderLayer(layer)])),
    [renderLayer, scene.layers],
  );
  useActiveLayerSize(
    activeRef,
    `${scene.activeKey}:${contentWidth}`,
    onActiveSize,
  );
  return (
    <Presence propagate={false} initial={false} data={direction}>
      {scene.layers.map((layer) => (
        <DockStageLayer
          key={layer.key}
          anchor={anchor}
          direction={direction}
          elementRef={layer.isActive ? activeRef : null}
          isActive={layer.isActive}
          isContentSized={isContentSized && layer.isActive}
          isHeld={layer.isActive && layer.key === heldKey}
          onLeft={() => sequence.onLayerLeft(layer.key)}
          onShown={layer.isActive ? () => remeasure(layer.key) : null}
          padding={padding}
          variants={variants}
          width={contentWidth}
        >
          {contents.get(layer.key)}
        </DockStageLayer>
      ))}
    </Presence>
  );
}
