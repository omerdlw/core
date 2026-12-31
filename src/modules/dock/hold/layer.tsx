"use client";

import { m, Presence, useReducedMotion } from "@omerdlw/motion/react";
import {
  type ReactNode,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { useStore } from "@/react/hooks";
import { viewProps } from "@/react/theme";

import { renderIconNode } from "../card/icon";
import { VISUALLY_HIDDEN } from "../constants";
import { useDockSelector } from "../context";
import { useDockMotion } from "../motion";
import { FALLBACK_VARIANTS } from "../residents/resident";
import { useDockTheme } from "../theme";
import type { DockHoldAction, DockHoldMotion, DockHoldThing } from "../types";
import { DockHoldCarried, DockHoldHalo } from "./carried";
import { type DockHoldController } from "./controller";
import { DockHoldFan, DockHoldPiece, getFanWidth } from "./fan";
import { useDockHoldController } from "./hooks";
import { getHoldActions, getHoldText, KEEP_TARGET } from "./state";

const TARGET_ICON_SIZE = 18;
const SIDE_GAP = 8;
const NO_MOTION: DockHoldMotion = {};
const DEFAULT_HAND = { height: 90, width: 120 };

const labelOf = (action: DockHoldAction, things: readonly DockHoldThing[]) =>
  typeof action.label === "function" ? action.label(things) : action.label;

function getDockRect(root: HTMLElement | null): DOMRect | null {
  return (
    root
      ?.closest("#dock-card-stack")
      ?.querySelector(':scope > [data-placement="top"]')
      ?.getBoundingClientRect() ?? null
  );
}

function useHoldPlaces(
  hold: DockHoldController,
  rootRef: RefObject<HTMLElement | null>,
  carryId: number | null,
) {
  useLayoutEffect(() => {
    hold.place({
      getDock: () => getDockRect(rootRef.current),
      getTargets: () =>
        [
          ...(rootRef.current?.querySelectorAll<HTMLElement>(
            "[data-dock-hold-target]",
          ) ?? []),
        ].map((element) => ({
          id: element.dataset.dockHoldTarget ?? "",
          rect: element.getBoundingClientRect(),
        })),
    });
    return () => hold.place(null);
  }, [hold, rootRef]);
  useLayoutEffect(() => {
    const card = rootRef.current
      ?.closest("#dock-card-stack")
      ?.querySelector(':scope > [data-placement="top"]');
    if (carryId === null) return;
    hold.measure();
    if (!card || typeof ResizeObserver === "undefined") return;
    const sizes = new ResizeObserver(() => hold.measure());
    sizes.observe(card);
    return () => sizes.disconnect();
  }, [carryId, hold, rootRef]);
}

function useAboveHeight(
  rootRef: RefObject<HTMLElement | null>,
  isCovered: boolean,
  count: number,
  width: number,
): number {
  const [height, setHeight] = useState(0);
  useLayoutEffect(() => {
    const stack = rootRef.current?.closest("#dock-card-stack");
    const dock = getDockRect(rootRef.current);
    if (!stack || !dock || isCovered) return;
    const tops = [
      ...stack.querySelectorAll<HTMLElement>("[data-dock-resident]"),
    ]
      .map((element) => ({
        bottom: element.getBoundingClientRect().bottom,
        height: element.offsetHeight,
      }))
      .filter((chip) => chip.height > 0 && chip.bottom <= dock.top + 1);
    setHeight(Math.max(0, ...tops.map((chip) => chip.height)));
  }, [count, isCovered, rootRef, width]);
  return height;
}

function HoldTarget({
  action,
  carried,
  isAimed,
  isBusy,
  isDone,
}: {
  action: DockHoldAction;
  carried: DockHoldThing | null;
  isAimed: boolean;
  isBusy: boolean;
  isDone: boolean;
}) {
  const theme = useDockTheme();
  const { hold: holdMotion, resident } = useDockMotion().scene;
  const [label, setLabel] = useState(() =>
    labelOf(action, carried ? [carried] : []),
  );
  const [isRefused, setRefused] = useState(false);
  const nextLabel = carried ? labelOf(action, [carried]) : label;
  const nextRefused = carried ? Boolean(action.refuse?.([carried])) : isRefused;
  if (nextLabel !== label) setLabel(nextLabel);
  if (nextRefused !== isRefused) setRefused(nextRefused);
  return (
    <div data-dock-hold-target={action.id}>
      <m.div
        className={theme.slots.holdTarget}
        data-aimed={isAimed && !nextRefused ? "" : undefined}
        data-busy={isBusy ? "" : undefined}
        data-done={isDone ? "" : undefined}
        data-refused={nextRefused && !isDone ? "" : undefined}
        style={theme.styles.holdTarget}
        {...viewProps(
          holdMotion?.target ?? resident ?? FALLBACK_VARIANTS,
          "top",
        )}
      >
        <span
          className={theme.slots.holdTargetLight}
          style={theme.styles.holdTargetLight}
        />
        <span
          className={theme.slots.holdTargetContent}
          style={theme.styles.holdTargetContent}
        >
          {renderIconNode(
            isDone ? (action.doneIcon ?? action.icon) : action.icon,
            TARGET_ICON_SIZE,
          )}
          {nextLabel}
        </span>
      </m.div>
    </div>
  );
}

function HoldButton({
  children,
  label,
  onClick,
  isExpanded,
}: {
  children: ReactNode;
  isExpanded?: boolean;
  label?: string;
  onClick: () => void;
}) {
  const theme = useDockTheme();
  const { hold: holdMotion, resident } = useDockMotion().scene;
  return (
    <div style={{ display: "flex" }}>
      <m.button
        type="button"
        aria-expanded={isExpanded}
        aria-label={label}
        className={theme.slots.holdButton}
        style={theme.styles.holdButton}
        {...viewProps(
          holdMotion?.target ?? resident ?? FALLBACK_VARIANTS,
          "top",
        )}
        onClick={(event) => {
          event.stopPropagation();
          onClick();
        }}
      >
        {children}
      </m.button>
    </div>
  );
}

export function DockHoldLayer({ width }: { width: number }): ReactNode {
  const hold = useDockHoldController();
  const isOn = useStore(hold.store, ({ options }) => options !== null);
  return isOn ? <HoldLayer hold={hold} width={width} /> : null;
}

function HoldLayer({
  hold,
  width,
}: {
  hold: DockHoldController;
  width: number;
}) {
  const theme = useDockTheme();
  const { scene } = useDockMotion();
  const holdMotion = scene.hold ?? NO_MOTION;
  const isReduced = Boolean(useReducedMotion());
  const state = useStore(hold.store);
  const { carry, done, labels, notice, options, pending, things } = state;
  const { isCovered, residents } = useDockSelector(
    (dock) => ({
      isCovered: dock.expanded || dock.isSurfaceOpen,
      residents: dock.residentSurfaces.length,
    }),
    (left, right) =>
      left.isCovered === right.isCovered && left.residents === right.residents,
  );
  const rootRef = useRef<HTMLDivElement | null>(null);
  const sidesRef = useRef<HTMLDivElement | null>(null);
  const [isCramped, setCramped] = useState(false);
  const [isOpened, setOpened] = useState(false);
  const above = useAboveHeight(
    rootRef,
    isCovered || carry !== null,
    residents,
    width,
  );
  const hand = holdMotion.hand ?? DEFAULT_HAND;

  useHoldPlaces(hold, rootRef, carry?.id ?? null);
  useLayoutEffect(() => {
    const { aimed, carried, drop, home, pick } = holdMotion;
    hold.setFeel({
      hand,
      isReduced,
      ...(aimed && { aimed }),
      ...(carried && { carried }),
      ...(drop && { drop }),
      ...(home && { home }),
      ...(pick && { pick }),
    });
  }, [hand, hold, holdMotion, isReduced]);

  useEffect(() => {
    const root = document.documentElement;
    if (!carry) return;
    root.setAttribute("data-dock-carrying", "");
    return () => root.removeAttribute("data-dock-carrying");
  }, [carry]);

  useEffect(() => {
    if (isCovered) hold.cancel();
  }, [hold, isCovered]);

  const [subject, setSubject] = useState<DockHoldThing | null>(null);
  if (carry && carry.thing !== subject) setSubject(carry.thing);

  const isLive = carry !== null || pending.length > 0 || done !== null;
  const isBusyElsewhere =
    isLive &&
    !carry &&
    ![...pending.map(({ action }) => action), done].some((id) =>
      options?.actions.some(
        (action) => action.id === id && action.takes === "one",
      ),
    );
  const areTargetsShown = isLive && !isBusyElsewhere && !isCovered;
  const targets =
    areTargetsShown && subject ? getHoldActions(options, subject) : [];
  const isResting = !isLive && !isCovered;
  const groups = (options?.actions ?? [])
    .filter(({ takes }) => takes === "many")
    .map((action) => ({
      action,
      matching: things.filter(({ kind }) => action.kinds.includes(kind)),
    }))
    .filter(({ matching }) => matching.length > 1);

  const isShared = above > 0;
  const isTight = isShared || isCramped;
  const isFanShown = things.length > 0 && (!isTight || isOpened);

  useLayoutEffect(() => {
    const row = sidesRef.current;
    if (!row || !isResting || isOpened) return;
    const sides = [...row.children].map(
      (side) => (side as HTMLElement).offsetWidth,
    );
    const free = width - 2 * (Math.max(0, ...sides) + SIDE_GAP);
    setCramped(
      things.length > 0 &&
        width > 0 &&
        free < getFanWidth(things.length, hand, holdMotion.fan),
    );
  }, [
    groups.length,
    hand,
    holdMotion.fan,
    isOpened,
    isResting,
    notice,
    things.length,
    width,
  ]);

  useEffect(() => {
    if (!isOpened) return;
    const close = (event: PointerEvent) => {
      if (!(event.target as Element).closest?.("[data-dock-hold]"))
        setOpened(false);
    };
    window.addEventListener("pointerdown", close, true);
    return () => window.removeEventListener("pointerdown", close, true);
  }, [isOpened]);
  if (isOpened && (carry !== null || things.length === 0)) setOpened(false);

  const text = getHoldText(state);
  const spoken = carry?.thing ?? notice?.thing;
  const top = things.at(-1);

  return (
    <>
      <div
        ref={rootRef}
        className={theme.slots.hold}
        data-dock-hold=""
        style={{
          ...theme.styles.hold,
          ...(isShared && isResting
            ? { transform: `translateY(${-(above + SIDE_GAP)}px)` }
            : null),
        }}
      >
        {isFanShown || carry?.from === "hand" ? (
          <DockHoldFan
            hand={hand}
            hold={hold}
            isAway={isLive || isCovered}
            motion={holdMotion}
            things={things}
            liftedKey={carry?.from === "hand" ? carry.thing.key : null}
          />
        ) : null}
        <div
          aria-hidden
          className={theme.slots.holdTargets}
          style={theme.styles.holdTargets}
        >
          <Presence propagate={false}>
            {targets.map((action) => (
              <HoldTarget
                key={action.id}
                action={action}
                carried={carry?.thing ?? null}
                isAimed={carry?.target === action.id}
                isBusy={pending.some((entry) => entry.action === action.id)}
                isDone={!carry && done === action.id}
              />
            ))}
          </Presence>
        </div>
        <div ref={sidesRef} style={{ display: "contents" }}>
          <div className={theme.slots.holdSide} data-side="left">
            <Presence propagate={false}>
              {isResting && notice?.undo ? (
                <HoldButton key="undo" onClick={notice.undo}>
                  {labels.undo}
                </HoldButton>
              ) : null}
            </Presence>
          </div>
          <div className={theme.slots.holdSide} data-side="right">
            <Presence propagate={false}>
              {isResting && isTight && top && !isOpened ? (
                <HoldButton
                  key="hand"
                  isExpanded={false}
                  label={labels.count(things.length)}
                  onClick={() => setOpened(true)}
                >
                  <span className={theme.slots.holdCount}>
                    <DockHoldPiece hold={hold} thing={top} />
                    {things.length}
                  </span>
                </HoldButton>
              ) : null}
              {isResting && !isOpened
                ? groups.map(({ action, matching }) => (
                    <HoldButton
                      key={action.id}
                      onClick={() => hold.runMany(action, matching)}
                    >
                      {labelOf(action, matching)}
                    </HoldButton>
                  ))
                : null}
            </Presence>
          </div>
        </div>
        {carry && holdMotion.halo && !isReduced ? (
          <DockHoldHalo
            key={carry.id}
            carry={carry}
            getDock={() => getDockRect(rootRef.current)}
            halo={holdMotion.halo}
            hold={hold}
            rootRef={rootRef}
          />
        ) : null}
        <span role="status" style={VISUALLY_HIDDEN}>
          {spoken && text ? `${spoken.title}. ${text}` : ""}
        </span>
      </div>
      <div
        aria-hidden
        className={theme.slots.holdSeat}
        data-aimed={carry?.target === KEEP_TARGET ? "" : undefined}
        style={theme.styles.holdSeat}
      />
      {carry ? (
        <DockHoldCarried key={carry.id} carry={carry} hold={hold} />
      ) : null}
    </>
  );
}
