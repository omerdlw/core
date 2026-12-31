"use client";

import { m, Presence } from "@omerdlw/motion/react";
import {
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
  useSyncExternalStore,
} from "react";

import { viewProps } from "@/react/theme";

import { VISUALLY_HIDDEN } from "../constants";
import { useDockActions, useDockSelector } from "../context";
import { useIsDockHoldCarrying } from "../hold/hooks";
import { createResidentPresentations } from "../surface/view-model";
import { useDockTheme } from "../theme";
import { RESIDENT_SIDES, useResidentBoard } from "./board";
import { SurfaceResidencyContext } from "./hooks";
import { getSideResidents } from "./places";
import {
  DockResident,
  DockResidentUndo,
  FALLBACK_VARIANTS,
  ResidentFlightsContext,
} from "./resident";
import { countPlacesAbove, DOCK_RESIDENT_MAX_ABOVE } from "./runtime/arrange";

const DEFAULT_GAP = 8;
const DEFAULT_UNIT = 72;
const NOOP_SUBSCRIBE = () => () => {};
const NOTHING = () => null;

function useAnnouncements() {
  const store = use(SurfaceResidencyContext)?.announcements ?? null;
  return useSyncExternalStore(
    store?.subscribe ?? NOOP_SUBSCRIBE,
    store?.getSnapshot ?? NOTHING,
    NOTHING,
  );
}

export function useDockResidents() {
  const residents = useDockSelector((state) => state.residentSurfaces);
  const actions = useDockActions();
  return useMemo(
    () => createResidentPresentations(residents, actions),
    [actions, residents],
  );
}

function usePlacesAbove(
  rootRef: RefObject<HTMLElement | null>,
  width: number,
  isCovered: boolean,
  count: number,
): RefObject<number> {
  const residency = use(SurfaceResidencyContext);
  const placesAbove = useRef(DOCK_RESIDENT_MAX_ABOVE);
  const measure = useEffectEvent(() => {
    const root = rootRef.current;
    if (!root || isCovered || width <= 0) return;
    const top = root.querySelector('[data-side="top"]');
    const chip = root.querySelector("[data-dock-resident] > button");
    if (!top || !chip) return;
    const { columnGap, display } = getComputedStyle(top);
    const above = countPlacesAbove({
      gap: parseFloat(columnGap) || DEFAULT_GAP,
      isSharedRow: display === "contents",
      unit: parseFloat(getComputedStyle(chip).minWidth) || DEFAULT_UNIT,
      width,
    });
    placesAbove.current = above;
    residency?.setPlacesAbove(above);
  });
  useLayoutEffect(() => measure(), [count, isCovered, width]);
  useEffect(() => {
    const onResize = () => measure();
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, []);
  return placesAbove;
}

export function DockResidents({ width }: { width: number }) {
  const { isCovered, residents } = useDockSelector(
    (state) => ({
      isCovered: state.expanded || state.isSurfaceOpen,
      residents: state.residentSurfaces,
    }),
    (left, right) =>
      left.isCovered === right.isCovered && left.residents === right.residents,
  );
  const isCarrying = useIsDockHoldCarrying();
  const announcements = useAnnouncements();
  const theme = useDockTheme();
  const rootRef = useRef<HTMLDivElement | null>(null);
  const placesAbove = usePlacesAbove(
    rootRef,
    width,
    isCovered,
    residents.length,
  );
  const board = useResidentBoard(rootRef, residents, isCovered, placesAbove);
  const { held, message } = board;
  const sides = RESIDENT_SIDES.map((side) => ({
    entries:
      side === "top" && (isCovered || isCarrying)
        ? []
        : getSideResidents(residents, side),
    side,
  }));
  return (
    <div
      ref={rootRef}
      className={theme.slots.residents}
      data-dock-residents=""
      style={theme.styles.residents}
    >
      <ResidentFlightsContext value={board.arrival.flights}>
        {sides.map(({ entries, side }) => (
          <div
            key={side}
            className={theme.slots.residentSide}
            data-side={side}
            style={theme.styles.residentSide}
          >
            <Presence initial={false} mode="popLayout" propagate={false}>
              {entries.map((entry) => {
                const props = { board, entry, side };
                return entry.residentLeaving ? (
                  <DockResidentUndo key={`${entry.id}:undo`} {...props} />
                ) : (
                  <DockResident
                    key={entry.id}
                    announcement={announcements?.get(entry.id) ?? null}
                    {...props}
                  />
                );
              })}
              {held?.target?.id === null && held.target.side === side ? (
                <m.span
                  key="target"
                  aria-hidden
                  {...viewProps(FALLBACK_VARIANTS)}
                  className={theme.slots.residentTarget}
                  style={{
                    ...theme.styles.residentTarget,
                    flexShrink: 0,
                    height: held.height,
                    width: held.width,
                  }}
                />
              ) : null}
            </Presence>
          </div>
        ))}
      </ResidentFlightsContext>
      <span role="status" style={VISUALLY_HIDDEN}>
        {[
          message,
          ...[...(announcements?.values() ?? [])].map((a) => a.message),
        ]
          .filter(Boolean)
          .join(". ")}
      </span>
    </div>
  );
}
