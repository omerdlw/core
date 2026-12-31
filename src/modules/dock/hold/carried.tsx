"use client";

import { m, useDerived, useFollow } from "@omerdlw/motion/react";
import {
  type ReactPortal,
  type RefObject,
  useLayoutEffect,
  useRef,
} from "react";
import { createPortal } from "react-dom";

import { clamp } from "@/foundation/utils";

import { useDockTheme } from "../theme";
import type { DockHoldMotion } from "../types";
import { type DockHoldController } from "./controller";
import { fitScale, getGap } from "./model";
import { type DockCarry } from "./state";

const TILT = { damping: 16, stiffness: 180 };
const HALO = { bounce: 0, duration: 0.36 };

function cloneElement(element: HTMLElement): HTMLElement {
  const clone = element.cloneNode(true) as HTMLElement;
  const fields = "input, select, textarea";
  const sources = [element, ...element.querySelectorAll<HTMLElement>("*")];
  const copies = [clone, ...clone.querySelectorAll<HTMLElement>("*")];
  copies.forEach((copy, index) => {
    const source = sources[index];
    if (copy.matches(fields)) {
      const field = copy as HTMLInputElement;
      const { checked, value } = source as HTMLInputElement;
      field.removeAttribute("name");
      if (field.type !== "file") field.value = value;
      if (checked) field.checked = true;
    }
    copy.removeAttribute("id");
    copy.removeAttribute("autofocus");
    copy.removeAttribute("data-dock-lifted");
  });
  const { color, font, letterSpacing, lineHeight, textAlign } =
    getComputedStyle(element);
  Object.assign(clone.style, {
    color,
    font,
    height: "100%",
    inset: "auto",
    letterSpacing,
    lineHeight,
    margin: "0",
    opacity: "1",
    position: "relative",
    textAlign,
    transform: "none",
    width: "100%",
  });
  return clone;
}

export function DockHoldCarried({
  carry,
  hold,
}: {
  carry: DockCarry;
  hold: DockHoldController;
}): ReactPortal {
  const theme = useDockTheme();
  const hostRef = useRef<HTMLDivElement | null>(null);
  const { height, width } = carry.size;
  const { opacity, scale, tilt } = hold.values;
  const rotate = useFollow(tilt, TILT);
  const left = useDerived(() => hold.getCenter().x - width / 2);
  const top = useDerived(() => hold.getCenter().y - height / 2);
  const transform = useDerived(
    () =>
      `translate3d(${left.get()}px, ${top.get()}px, 0) rotate(${rotate.get()}deg) scale(${scale.get()})`,
  );
  const drawn =
    hold.store.getSnapshot().options?.render?.(carry.thing, "carried") ?? null;
  const { element } = carry;
  const isCloned = drawn === null;

  useLayoutEffect(() => {
    if (!isCloned || !element) return;
    const clone = cloneElement(element);
    hostRef.current?.append(clone);
    return () => clone.remove();
  }, [element, isCloned]);

  return createPortal(
    <m.div
      ref={hostRef}
      aria-hidden
      inert
      className={theme.slots.holdCarried}
      data-dock-hold-carried=""
      style={{
        ...theme.styles.holdCarried,
        height,
        left: 0,
        opacity,
        pointerEvents: "none",
        position: "fixed",
        top: 0,
        transform,
        width,
      }}
    >
      {drawn}
    </m.div>,
    document.body,
  );
}

export function DockHoldHalo({
  carry,
  getDock,
  halo: { far, margin, near },
  hold,
  rootRef,
}: {
  carry: DockCarry;
  getDock: () => DOMRect | null;
  halo: NonNullable<DockHoldMotion["halo"]>;
  hold: DockHoldController;
  rootRef: RefObject<HTMLElement | null>;
}) {
  const theme = useDockTheme();
  const { scale } = hold.values;
  const closeness = useDerived(() => {
    const center = hold.getCenter();
    const dock = getDock();
    return dock ? clamp((far - getGap(dock, center)) / (far - near), 0, 1) : 0;
  });
  const shown = useFollow(closeness, HALO);
  const carriedScale = fitScale(carry.size, hold.getCarriedBox());
  const size = useDerived(() => (shown.get() * scale.get()) / carriedScale);
  const width = carry.size.width * carriedScale + margin * 2;
  const height = carry.size.height * carriedScale + margin * 2;
  const x = useDerived(
    () =>
      hold.getCenter().x -
      (rootRef.current?.getBoundingClientRect().left ?? 0) -
      width / 2,
  );
  const y = useDerived(
    () =>
      hold.getCenter().y -
      (rootRef.current?.getBoundingClientRect().top ?? 0) -
      height / 2,
  );
  return (
    <m.div
      aria-hidden
      data-dock-hold-halo=""
      style={{
        height,
        left: 0,
        pointerEvents: "none",
        position: "absolute",
        top: 0,
        width,
        x,
        y,
      }}
    >
      <m.div
        className={theme.slots.holdHalo}
        style={{ ...theme.styles.holdHalo, height, scale: size, width }}
      />
    </m.div>
  );
}
