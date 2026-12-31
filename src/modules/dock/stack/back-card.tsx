"use client";

import { m, Presence, useValue } from "@omerdlw/motion/react";
import { useEffectEvent, useLayoutEffect, useRef, useState } from "react";

import { cn } from "@/foundation/recipes";

import { StandardItemContent } from "../card/content";
import { activateOnKey } from "../card/model";
import { getDockCardDelay, useDockMotion } from "../motion";
import { resolveDockVisualStyle, useDockTheme } from "../theme";
import type {
  DockCardItemProps,
  DockDeckStacking,
  DockSceneMotion,
} from "../types";
import { getDockCardAttributes } from "./focus";
import { getBackCardPose } from "./layout";

const CONTENT_LEAVE = { duration: 0.08 };
const REST = { opacity: 0, scale: 1, y: 0 };
/** A layer of its own for the whole way, so it is painted once and only moved. */
const COMPOSITOR = {
  backfaceVisibility: "hidden",
  WebkitBackfaceVisibility: "hidden",
  willChange: "transform, opacity",
} as const;
/** Tells a glass engine how much of its refraction the card should show. */
const GAIN_ATTRIBUTE = "data-glass-gain";
/** Shares of the way out between which the refraction comes in. */
const GAIN_FROM = 0.35;
const GAIN_FULL = 0.95;
const GAIN_STEPS = 20;

function getGlassGain(progress: number): number {
  const share = (progress - GAIN_FROM) / (GAIN_FULL - GAIN_FROM);
  const eased = Math.min(Math.max(share, 0), 1);
  return Math.round(eased * GAIN_STEPS) / GAIN_STEPS;
}

function getOuterHeight(card: HTMLElement, content: HTMLElement): number {
  const style = getComputedStyle(card);
  return [
    style.paddingTop,
    style.paddingBottom,
    style.borderTopWidth,
    style.borderBottomWidth,
  ].reduce(
    (sum, value) => sum + (parseFloat(value) || 0),
    content.offsetHeight,
  );
}

export function DockBackCard({
  card,
  cardMotion,
  expanded,
  isCovered,
  pathname,
  stacking,
}: {
  card: DockCardItemProps & { key: string };
  cardMotion: DockSceneMotion;
  expanded: boolean;
  /** Behind a surface the card only shows: a press on it counts as outside. */
  isCovered: boolean;
  pathname: string;
  stacking: DockDeckStacking;
}) {
  const theme = useDockTheme();
  const cardRef = useRef<HTMLDivElement>(null);
  const contentRef = useRef<HTMLDivElement>(null);
  const [cardHeight, setCardHeight] = useState(0);
  // The content is measured, not the card: at rest the card is as tall as the
  // one in front of it, and empty.
  useLayoutEffect(() => {
    if (!expanded) return;
    const element = cardRef.current;
    const content = contentRef.current;
    if (!element || !content) return;
    const measure = () => setCardHeight(getOuterHeight(element, content));
    measure();
    if (typeof ResizeObserver === "undefined") return;
    const observer = new ResizeObserver(measure);
    observer.observe(content);
    return () => observer.disconnect();
  }, [expanded]);
  const dockMotion = useDockMotion();
  const item = card.item!;
  const itemStyle = resolveDockVisualStyle(item.style, {
    isActive: false,
    isHovered: false,
  });
  const delay = getDockCardDelay(dockMotion, card.position);
  const { opacity, scale, y } = getBackCardPose({
    expanded,
    position: card.position,
    stacking,
  });
  const timing = {
    ...(cardMotion.card ?? dockMotion.transitions.cardExpanded),
    delay,
  };
  /*
   * Two boxes take the same way and change places by opacity. The plate is the
   * card at rest, empty and as tall as the dock; the card is as tall as its
   * content from its first frame on. A box that changed its height on the way
   * would be painted anew each frame, and every paint sets its text and edges
   * on whole pixels again, which shows as a tremble.
   */
  // How far the card is out of the stack, going the same way as the boxes.
  const out = useValue(0);
  const move = useEffectEvent((to: number) => out.animate(to, timing));
  useLayoutEffect(() => {
    const run = move(expanded ? 1 : 0);
    return () => run.stop();
  }, [expanded]);
  // Refraction smears into bright edges while cards overlap, so it follows
  // the card's way out of the stack and back.
  const followGain = (progress: number) => {
    const element = cardRef.current;
    const gain = String(getGlassGain(progress));
    if (element && element.getAttribute(GAIN_ATTRIBUTE) !== gain) {
      element.setAttribute(GAIN_ATTRIBUTE, gain);
    }
  };
  useLayoutEffect(() => {
    cardRef.current?.setAttribute(GAIN_ATTRIBUTE, "0");
  }, []);
  const follow = useEffectEvent(followGain);
  useLayoutEffect(() => out.on((progress) => follow(progress)), [out]);
  const boxStyle = {
    ...theme.styles.card,
    ...COMPOSITOR,
    top: 0,
    bottom: "auto",
    transformOrigin: "top center",
    zIndex: -card.position,
  };
  return (
    <>
      <m.div
        aria-hidden
        className={cn(theme.slots.card, itemStyle.card.className)}
        data-placement="bottom"
        enter={REST}
        animate={{ opacity: expanded ? 0 : opacity, scale, y }}
        exit={REST}
        timing={timing}
        style={{ ...boxStyle, height: "100%", pointerEvents: "none" }}
      />
      <m.div
        ref={cardRef}
        className={cn(theme.slots.card, itemStyle.card.className)}
        data-placement="bottom"
        role="button"
        tabIndex={expanded ? 0 : -1}
        aria-hidden={expanded ? undefined : true}
        enter={REST}
        animate={{ opacity: expanded ? 1 : 0, scale, y }}
        exit={REST}
        timing={timing}
        style={{
          ...boxStyle,
          height: cardHeight || "100%",
          pointerEvents: isCovered ? "none" : undefined,
        }}
        onClick={card.onClick}
        onFocus={card.onMouseEnter}
        onKeyDown={(event) => activateOnKey(event, card.onClick)}
        onMouseEnter={card.onMouseEnter}
        onMouseLeave={card.onMouseLeave}
        {...getDockCardAttributes(card.position)}
      >
        <Presence initial={false} propagate={false}>
          {expanded && (
            <m.div
              ref={contentRef}
              className="flow-root"
              style={COMPOSITOR}
              animate={{ opacity: 1 }}
              exit={{ opacity: 0, timing: CONTENT_LEAVE }}
            >
              <StandardItemContent
                item={item}
                activeItem={card.activeItem}
                itemStyle={itemStyle}
                pathname={pathname}
              />
            </m.div>
          )}
        </Presence>
      </m.div>
    </>
  );
}
