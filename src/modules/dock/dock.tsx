"use client";

import { m, Presence } from "@omerdlw/motion/react";
import {
  lazy,
  type ReactPortal,
  Suspense,
  useEffect,
  useInsertionEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";
import { createPortal } from "react-dom";

import { useClickOutside, useIsFullscreenStateActive } from "@/react/hooks";
import { usePortalTarget } from "@/react/hooks/use-client-value";
import { type MotionViews, viewProps } from "@/react/theme";

import { DockCardBanner } from "./card/banner";
import { useDockCardItemModel } from "./card/use-card";
import { DOCK_HEIGHT_BUFFER, DOCK_SHRINK_HOLD_MS } from "./constants";
import { useDockActions, useDockSelector } from "./context";
import { DockHoldLayer } from "./hold/layer";
import { resolveDockScene } from "./items/attention";
import { getDockBackdropTransition, useDockMotion } from "./motion";
import { DockResidents, useDockResidents } from "./residents/residents";
import { useDockBreadcrumbs } from "./routing/breadcrumbs";
import { useDockViewConnection } from "./routing/use-navigation";
import { DockBackCard } from "./stack/back-card";
import {
  createDockCardProps,
  dismissSurfaceFromOutside,
  OUTSIDE_DISMISS_HANDLED,
} from "./stack/cards";
import {
  createDockFocus,
  getDockCardAttributes,
  isModalDialogTarget,
  NO_FOCUSED_INDEX,
  useDockKeyboard,
} from "./stack/focus";
import { DockSceneHeader } from "./stack/header";
import { DockLayerContent, type DockLayerContext } from "./stack/layers";
import {
  getContainerHeight,
  getDockCardPadding,
  getDockCardWidth,
  getTargetItemWidth,
  publishDockHeightCssVar,
} from "./stack/layout";
import {
  deriveDockScene,
  DOCK_SCENE_KIND,
  type DockScene,
  getSceneDirection,
} from "./stack/scene";
import { createDockSceneSequence } from "./stack/sequence";
import { type DockLayerSize, DockStage } from "./stack/stage";
import { toEvenPixel, useDockShell } from "./stack/use-shell";
import { renderActionSlot } from "./surface/extensions/extensions";
import { useDockTheme } from "./theme";
import type { DockItem } from "./types";
import { useDock } from "./use-dock";

const NOOP = () => {};

function useDockViewport(activeItem: DockItem | null = null) {
  const targetWidth = getTargetItemWidth(activeItem);
  const [, setViewportRevision] = useState(0);
  const portalTarget = usePortalTarget();

  const { deck } = useDockMotion();
  const stackWidth = getDockCardWidth({
    fallback: deck.width,
    width: targetWidth,
  });

  useEffect(() => {
    if (typeof window === "undefined") return undefined;
    let resizeFrameId: number | null = null;

    const handleResize = () => {
      if (resizeFrameId !== null) return;
      resizeFrameId = window.requestAnimationFrame(() => {
        resizeFrameId = null;
        setViewportRevision((revision) => revision + 1);
      });
    };

    window.addEventListener("resize", handleResize, { passive: true });

    return () => {
      window.removeEventListener("resize", handleResize);
      if (resizeFrameId !== null) window.cancelAnimationFrame(resizeFrameId);
    };
  }, []);

  return { portalTarget, stackWidth };
}

const DockBreadcrumbsCard = lazy(() =>
  import("./routing/breadcrumbs").then((m) => ({
    default: m.DockBreadcrumbsCard,
  })),
);

const DockMediaScrubber = lazy(() =>
  import("./media/scrubber").then((m) => ({ default: m.DockMediaScrubber })),
);

function useSceneDirection(scene: DockScene): number {
  const [memory, setMemory] = useState({ direction: 0, scene });
  if (memory.scene.activeKey !== scene.activeKey) {
    setMemory({ direction: getSceneDirection(memory.scene, scene), scene });
  }
  return memory.direction;
}

export function Dock(): ReactPortal | null {
  const dockMotion = useDockMotion();
  const sceneMotion = dockMotion.scene;
  const theme = useDockTheme();
  const {
    activeItem,
    dockItems,
    setDockHeight,
    setIsHovered,
    setExpanded,
    activeIndex,
    isHudActive,
    expanded,
    locationKey,
    navigate,
    pathname,
    routePathname,
  } = useDock();
  useDockViewConnection({ activeItem, locationKey, navigate, pathname });
  const isFullscreen = useIsFullscreenStateActive();
  const { compact, contextActions, hud } = useDockSelector(
    (state) => ({
      compact: state.compact,
      contextActions: state.contextActions,
      hud: state.hud,
    }),
    (left, right) =>
      left.compact === right.compact &&
      left.contextActions === right.contextActions &&
      left.hud === right.hud,
  );
  const { clearHud, setCompact } = useDockActions();
  const residents = useDockResidents();
  const [focus] = useState(createDockFocus);
  const dockRef = useRef<HTMLDivElement>(null);
  const viewport = useDockViewport(activeItem);
  const { portalTarget } = viewport;
  const stackWidth = toEvenPixel(viewport.stackWidth);
  const padding = Math.round(getDockCardPadding(dockMotion.deck.padding));
  const isOverlay = Boolean(activeItem?.isOverlay);
  const isBackdropVisible = !isFullscreen && (expanded || isOverlay);
  const { breadcrumbs } = useDockBreadcrumbs();
  const companion = resolveDockScene({
    expanded,
    hasBreadcrumbs: Boolean(breadcrumbs && breadcrumbs.length > 1),
    isHudActive,
    isOverlayActive: isOverlay,
  });
  const isStatus = Boolean(activeItem?.isStatus || activeItem?.isNotFound);
  const isCompact = Boolean(
    compact &&
    !expanded &&
    !activeItem?.isSurface &&
    !activeItem?.isHold &&
    !isOverlay &&
    !isHudActive &&
    !isStatus,
  );
  const scene = deriveDockScene({
    activeItem,
    dockItems,
    expanded,
    hud,
    isCompact,
    isHudActive,
    residents,
    stackDepth: activeItem?.isStatus
      ? dockMotion.deck.stacking.visible.status
      : dockMotion.deck.stacking.visible.stack,
  });
  const direction = useSceneDirection(scene);
  const contentWidth = Math.max(0, stackWidth - padding * 2);
  const clearHoverState = () => setIsHovered(false);
  const cards = createDockCardProps({
    activeItem,
    clearHoverState,
    clearHud,
    contextActions,
    dockItems,
    expanded,
    handleContentHeightChange: NOOP,
    hud,
    compact: isCompact
      ? {
          activeItem,
          contextCommands: contextActions,
          onWidthChange: NOOP,
          setCompact,
        }
      : null,
    contentWidth,
    isExtensionsVisible: false,
    isHudActive,
    isStackHovered: false,
    isStatusActive: isStatus,
    navigate,
    setExpanded,
    setFocusedIndex: focus.set,
    setIsHovered,
    setIsStackHovered: NOOP,
    statusStyle: isStatus ? activeItem?.style || null : null,
  });
  const topCard = cards.find((card) => card.isTop) ?? null;
  const backCards = scene.backCards.length
    ? cards.filter(
        (card) => !card.isTop && card.position <= scene.backCards.length,
      )
    : [];
  const topModel = useDockCardItemModel({
    ...(topCard ?? { position: 0 }),
    activeItem,
    isTop: true,
    item: topCard?.item ?? activeItem ?? undefined,
    onContentHeightChange: null,
    onMouseEnter: undefined,
    onMouseLeave: undefined,
    routePathname,
  });
  const [sequence] = useState(() => createDockSceneSequence(scene.activeKey));
  const isSequenced = Boolean(sceneMotion.sequence);
  sequence.sync(scene.activeKey, isSequenced);
  const shell = useDockShell({
    elementRef: dockRef,
    onSettle: ({ height }) => {
      const spacer = height + DOCK_HEIGHT_BUFFER;
      publishDockHeightCssVar(spacer, dockMotion.deck.heightVar);
      setDockHeight(
        spacer,
        !expanded &&
          !isHudActive &&
          !activeItem?.isSurface &&
          !activeItem?.isTransient,
      );
      sequence.onShellSettled();
    },
    transition: sceneMotion.shell,
  });
  useInsertionEffect(() => {
    sequence.configure({ enterAt: sceneMotion.sequence?.enterAt, shell });
  });
  useLayoutEffect(() => {
    sequence.run();
  });
  useEffect(() => () => sequence.dispose(), [sequence]);
  const committedScene = useRef({ isSurface: false, keys: [] as string[] });
  const shrinkHold = useRef<{ key: string; until: number } | null>(null);
  useLayoutEffect(() => {
    committedScene.current = {
      isSurface: scene.activeKind === DOCK_SCENE_KIND.SURFACE,
      keys: scene.layers.map((layer) => layer.key),
    };
  });
  const getShrinkHold = (): number => {
    const previous = committedScene.current;
    const isFreshSurface =
      previous.isSurface &&
      scene.activeKind === DOCK_SCENE_KIND.SURFACE &&
      !previous.keys.includes(scene.activeKey);
    if (isFreshSurface && shrinkHold.current?.key !== scene.activeKey) {
      shrinkHold.current = {
        key: scene.activeKey,
        until: performance.now() + DOCK_SHRINK_HOLD_MS,
      };
    }
    return shrinkHold.current?.key === scene.activeKey
      ? shrinkHold.current.until
      : 0;
  };
  const handleActiveSize = (size: DockLayerSize) => {
    const width =
      scene.activeKind === DOCK_SCENE_KIND.COMPACT
        ? Math.min(size.width + padding * 2, stackWidth)
        : stackWidth;
    const height = getContainerHeight({
      cardContentHeight: size.height,
      fitContent: scene.fitsContent,
      isHud: scene.activeKind === DOCK_SCENE_KIND.HUD,
      padding: dockMotion.deck.padding,
    });
    sequence.move({ height, width }, getShrinkHold());
  };
  const layerContext: DockLayerContext = {
    activeItem,
    badge: topModel.badge,
    clearHud,
    compact: topCard?.compact ?? null,
    contextCommands: contextActions,
    footerNode: renderActionSlot(topModel.renderedActionSlot),
    hud,
    itemStyle: topModel.itemStyle,
    pathname: topModel.pathname,
    surfaceHud: scene.surfaceHud,
  };
  const handleOutsideDismiss = (event: PointerEvent) => {
    if (isModalDialogTarget(event.target)) return;
    const outcome = dismissSurfaceFromOutside(activeItem);
    if (outcome === OUTSIDE_DISMISS_HANDLED) return;
    if (isOverlay) return;
    setExpanded(false);
  };
  useDockKeyboard({
    dockRef,
    expanded,
    focus,
    isOverlayActive: isOverlay,
    navigate,
    dockItems,
    setExpanded,
  });
  useClickOutside(dockRef, handleOutsideDismiss);
  useEffect(() => {
    queueMicrotask(() => {
      setIsHovered(false);
      focus.set(expanded ? activeIndex : NO_FOCUSED_INDEX);
    });
  }, [activeIndex, expanded, focus, setIsHovered]);
  useEffect(() => {
    if (!isFullscreen) return;
    queueMicrotask(() => setExpanded(false));
  }, [isFullscreen, setExpanded]);
  const layerVariants: MotionViews = sceneMotion.layer;
  const isSurface = scene.activeKind === DOCK_SCENE_KIND.SURFACE;
  const isInteractive = scene.isInteractive && !isSurface;
  const dockContent = (
    <>
      <Presence propagate={false}>
        {isBackdropVisible && (
          <m.div
            key="dock-backdrop"
            {...viewProps(dockMotion.variants.backdrop)}
            timing={getDockBackdropTransition(dockMotion, {
              expanded,
              isSurface: isOverlay,
            })}
            className={theme.slots.backdrop}
            style={theme.styles.backdrop}
          />
        )}
      </Presence>
      <m.div
        id="dock-card-stack"
        ref={dockRef}
        className={theme.slots.stack}
        data-controls-hidden={expanded || isSurface ? "true" : "false"}
        style={{
          ...theme.styles.stack,
          transformOrigin: dockMotion.deck.origin,
          width: shell.width,
          height: shell.height,
          opacity: isFullscreen ? dockMotion.deck.fullscreenOpacity : 1,
          pointerEvents: isFullscreen ? "none" : undefined,
        }}
        enter={false}
        animate={{
          y: companion.isCompanionVisible
            ? dockMotion.deck.breadcrumbOffset
            : 0,
        }}
        timing={dockMotion.transitions.stack}
      >
        <DockResidents width={stackWidth} />
        <DockHoldLayer width={stackWidth} />
        <DockSceneHeader
          direction={direction}
          isSequenced={isSequenced}
          lift={
            scene.backCards.length *
            Math.max(0, -dockMotion.deck.stacking.collapsed.offsetY)
          }
          sequence={sequence}
          scene={scene}
          variants={layerVariants}
          width={stackWidth}
        />
        <Presence propagate={false}>
          {companion.companion === "breadcrumbs" && (
            <Suspense key="breadcrumbs" fallback={null}>
              <DockBreadcrumbsCard onNavigate={navigate} />
            </Suspense>
          )}
        </Presence>
        <Presence propagate={false}>
          {backCards.map(({ key, ...card }) => (
            <DockBackCard
              key={key}
              card={{ key, ...card }}
              cardMotion={sceneMotion}
              expanded={expanded && !isSurface}
              isCovered={isSurface}
              stacking={dockMotion.deck.stacking}
              pathname={topModel.pathname}
            />
          ))}
        </Presence>
        <div
          className={topModel.cardClassName}
          {...topModel.cardData}
          {...getDockCardAttributes(0)}
          data-placement="top"
          data-controls-anchor="true"
          data-compact={isCompact ? "true" : undefined}
          role={isInteractive ? "button" : "group"}
          tabIndex={isInteractive ? 0 : -1}
          style={{
            ...topModel.cardStyle,
            height: "100%",
            inset: 0,
            transform: undefined,
            willChange: undefined,
          }}
          onClick={isSurface ? undefined : topCard?.onClick}
          onMouseEnter={topModel.handleMouseEnter}
          onMouseLeave={topModel.handleMouseLeave}
          onFocus={topModel.handleFocus}
          onBlur={topModel.handleBlur}
          onKeyDown={topModel.handleKeyDown}
        >
          <DockCardBanner
            banner={activeItem?.banner}
            bannerUrl={activeItem?.bannerUrl}
            bannerPosition={activeItem?.bannerPosition}
            bannerSize={activeItem?.bannerSize}
            bannerRepeat={activeItem?.bannerRepeat}
            bannerOpacity={activeItem?.bannerOpacity}
            isActive={topModel.isCurrentActive}
            isSurfaceActive={topModel.isCurrentSurface}
            isHudActive={topModel.isCurrentHud}
            isStatusActive={topModel.isCurrentStatus}
          />
          {topModel.showVideoScrubber && (
            <Suspense fallback={null}>
              <DockMediaScrubber />
            </Suspense>
          )}
          <DockStage
            anchor={sceneMotion.anchor ?? "top"}
            contentWidth={contentWidth}
            direction={direction}
            isSequenced={isSequenced}
            onActiveSize={handleActiveSize}
            sequence={sequence}
            padding={padding}
            renderLayer={(layer) => (
              <DockLayerContent context={layerContext} layer={layer} />
            )}
            scene={scene}
            variants={layerVariants}
          />
        </div>
      </m.div>
    </>
  );
  if (!portalTarget || !dockItems?.length) return null;
  return createPortal(dockContent, portalTarget);
}
