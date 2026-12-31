"use client";

import { m, Presence } from "@omerdlw/motion/react";
import { type KeyboardEvent, type ReactNode, useRef, useState } from "react";

import { clamp } from "@/foundation/utils";
import { useStore } from "@/react/hooks";

import { renderIconNode } from "../card/icon";
import { VISUALLY_HIDDEN } from "../constants";
import { useDockTheme } from "../theme";
import type { DockHoldMotion, DockHoldThing } from "../types";
import { type DockHoldController } from "./controller";
import { liftWithKeys, trackPress } from "./gesture";
import type { Size } from "./model";

const PIECE_ICON_SIZE = 22;
const DEFAULT_FAN = { lift: 34, spread: 50, step: 26, turn: 7 };
const FAN_PADDING = 40;

export function getFanWidth(
  count: number,
  hand: Size,
  fan: DockHoldMotion["fan"],
): number {
  return Math.max(0, count - 1) * (fan?.step ?? DEFAULT_FAN.step) + hand.width;
}

export function DockHoldPiece({
  hold,
  thing,
}: {
  hold: DockHoldController;
  thing: DockHoldThing;
}): ReactNode {
  const theme = useDockTheme();
  const render = useStore(hold.store, ({ options }) => options?.render);
  const drawn = render?.(thing, "hand") ?? null;
  if (drawn !== null) return drawn;
  if (thing.picture)
    return (
      <img
        alt=""
        className={theme.slots.holdPicture}
        draggable={false}
        src={thing.picture}
        style={theme.styles.holdPicture}
      />
    );
  return (
    <span className={theme.slots.holdPiece} style={theme.styles.holdPiece}>
      {thing.icon ? renderIconNode(thing.icon, PIECE_ICON_SIZE) : null}
      <span aria-hidden>{thing.title}</span>
    </span>
  );
}

export function DockHoldFan({
  hand,
  hold,
  isAway,
  liftedKey,
  motion: { fan, home },
  things,
}: {
  hand: Size;
  hold: DockHoldController;
  isAway: boolean;
  liftedKey: string | null;
  motion: DockHoldMotion;
  things: readonly DockHoldThing[];
}) {
  const theme = useDockTheme();
  const [isSpread, setSpread] = useState(false);
  const listRef = useRef<HTMLUListElement | null>(null);
  const { lift, spread, step, turn } = { ...DEFAULT_FAN, ...fan };
  const transition = fan?.transition ?? home;
  const middle = (things.length - 1) / 2;
  const gap = isSpread ? spread : step;
  const width = Math.max(0, things.length - 1) * gap + hand.width + FAN_PADDING;

  const focusAt = (index: number) => {
    const items =
      listRef.current?.querySelectorAll<HTMLElement>("[data-dock-held]");
    items?.[clamp(index, 0, things.length - 1)]?.focus({ preventScroll: true });
  };

  const onKeyDown = (
    event: KeyboardEvent<HTMLElement>,
    thing: DockHoldThing,
    index: number,
  ) => {
    if (event.altKey || event.ctrlKey || event.metaKey) return;
    if (event.key === "ArrowLeft") focusAt(index - 1);
    else if (event.key === "ArrowRight") focusAt(index + 1);
    else if (event.key === "Delete" || event.key === "Backspace") {
      focusAt(index === things.length - 1 ? index - 1 : index + 1);
      hold.putDownKey(thing.key);
    } else if (
      event.key === "Enter" ||
      event.key.toLowerCase() === hold.getLiftKey()
    )
      liftWithKeys(hold, event.currentTarget, thing, "hand");
    else return;
    event.preventDefault();
    event.stopPropagation();
  };

  return (
    <div className={theme.slots.holdFan} data-dock-hold-fan="">
      <m.ul
        ref={listRef}
        aria-label={hold.store.getSnapshot().labels.hand}
        animate={{ opacity: 1, y: isAway ? hand.height + FAN_PADDING : 0 }}
        className={theme.slots.holdFanItems}
        inert={isAway}
        enter={false}
        style={{
          ...theme.styles.holdFanItems,
          height: hand.height,
          marginLeft: -width / 2,
          width,
        }}
        timing={transition}
        onBlur={(event) => {
          if (!event.currentTarget.contains(event.relatedTarget))
            setSpread(false);
        }}
        onFocus={() => setSpread(true)}
        onPointerEnter={() => setSpread(true)}
        onPointerLeave={() => setSpread(false)}
      >
        <Presence initial={false} propagate={false}>
          {things.map((thing, index) => {
            const place = index - middle;
            return (
              <m.li
                key={thing.key}
                animate={{
                  opacity: 1,
                  rotate: place * turn * (isSpread ? 0.7 : 1),
                  x: place * gap,
                  y: Math.abs(place) * 4 + (isSpread ? lift * 0.4 : lift),
                }}
                exit={{ opacity: 0, y: hand.height + FAN_PADDING }}
                enter={{
                  opacity: 1,
                  rotate: 0,
                  x: place * gap,
                  y: lift * 2,
                }}
                style={{
                  height: hand.height,
                  left: "50%",
                  visibility: thing.key === liftedKey ? "hidden" : undefined,
                  marginLeft: -hand.width / 2,
                  position: "absolute",
                  top: 0,
                  width: hand.width,
                }}
                timing={transition}
              >
                <button
                  type="button"
                  className={theme.slots.holdFanItem}
                  data-dock-held={thing.key}
                  style={{
                    ...theme.styles.holdFanItem,
                    height: "100%",
                    touchAction: "none",
                    userSelect: "none",
                    WebkitTouchCallout: "none",
                    width: "100%",
                  }}
                  onClick={(event) => event.stopPropagation()}
                  onKeyDown={(event) => onKeyDown(event, thing, index)}
                  onPointerDown={({ currentTarget, nativeEvent }) => {
                    if (nativeEvent.button === 0 && nativeEvent.isPrimary)
                      trackPress(
                        hold,
                        nativeEvent,
                        currentTarget,
                        thing,
                        "hand",
                      );
                  }}
                >
                  <DockHoldPiece hold={hold} thing={thing} />
                  <span style={VISUALLY_HIDDEN}>{thing.title}</span>
                </button>
              </m.li>
            );
          })}
        </Presence>
      </m.ul>
    </div>
  );
}
