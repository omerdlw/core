"use client";

import { type RefObject, use, useEffect, useRef, useState } from "react";

import { useDockActions } from "../context";
import type {
  DockResidentSide,
  ResolvedSurfaceEntry,
  SurfaceId,
} from "../types";
import { SurfaceResidencyContext } from "./hooks";
import {
  findTarget,
  getCenter,
  getKeyboardTarget,
  isFarAway,
  measureTargets,
  type Point,
  type ResidentSideArea,
  type ResidentTarget,
  resolveDrop,
} from "./places";
import { getSidePlaces } from "./runtime/arrange";
import type { ResidentRelease } from "./use-drag";

export interface ResidentFlight {
  element: HTMLElement;
  hide: () => void;
  rect: DOMRect;
}

export interface HeldResident {
  height: number;
  id: SurfaceId;
  isLeaving: boolean;
  target: ResidentTarget | null;
  width: number;
}

export type ResidentFlights = ReadonlyMap<SurfaceId, ResidentFlight>;

interface ResidentArrival {
  flights: ResidentFlights;
  focusId: SurfaceId | null;
  from: readonly ResolvedSurfaceEntry[] | null;
}

interface ResidentGrip {
  center: Point;
  dock: DOMRect;
  targets: ResidentTarget[];
}

const SETTLED: ResidentArrival = Object.freeze({
  flights: new Map(),
  focusId: null,
  from: null,
});
export const RESIDENT_SIDES: readonly DockResidentSide[] = [
  "left",
  "top",
  "right",
];
const SIDE_WORDS: Record<DockResidentSide, string> = {
  left: "to the left of the dock",
  right: "to the right of the dock",
  top: "above the dock",
};
const DISCARD_KEYS = new Set(["Backspace", "Delete"]);

export const RESIDENT_SHORTCUTS = "ArrowLeft ArrowRight ArrowUp Delete";

export function getResidentLabel(entry: ResolvedSurfaceEntry): string {
  return entry.resident?.label ?? entry.title ?? "";
}

function readAreas(root: HTMLElement, above: number): ResidentSideArea[] {
  return RESIDENT_SIDES.flatMap((side) => {
    const element = root.querySelector<HTMLElement>(`[data-side="${side}"]`);
    if (!element) return [];
    const chips = [
      ...element.querySelectorAll<HTMLElement>("[data-dock-resident]"),
    ].map((chip) => ({
      element: chip,
      id: Number(chip.dataset.dockResident),
    }));
    const capacity = side === "top" ? above : getSidePlaces(side).length;
    return [{ capacity, chips, element, isOpen: capacity > 0, side }];
  });
}

export function useResidentBoard(
  rootRef: RefObject<HTMLElement | null>,
  residents: readonly ResolvedSurfaceEntry[],
  isCovered: boolean,
  placesAbove: RefObject<number>,
) {
  const { discardSurface, keepSurface, moveSurface } = useDockActions();
  const residency = use(SurfaceResidencyContext);
  const [arrival, setArrival] = useState(SETTLED);
  const [held, setHeld] = useState<HeldResident | null>(null);
  const [message, setMessage] = useState("");
  const grip = useRef<ResidentGrip | null>(null);

  useEffect(() => {
    if (!arrival.from || arrival.from === residents) return;
    const timer = setTimeout(() => setArrival(SETTLED), 0);
    return () => clearTimeout(timer);
  }, [arrival, residents]);

  const getAbove = () => (isCovered ? 0 : placesAbove.current);

  const canDiscard = (id: SurfaceId) => residency?.canDiscard(id) ?? false;

  const expect = (focusId: SurfaceId | null) => {
    const areas = rootRef.current ? readAreas(rootRef.current, 1) : [];
    const flights = areas
      .flatMap(({ chips }) => chips)
      .map(({ element, id }): [SurfaceId, ResidentFlight] => [
        id,
        {
          element,
          hide: () => {
            element.style.visibility = "hidden";
          },
          rect: element.getBoundingClientRect(),
        },
      ]);
    setArrival({ flights: new Map(flights), focusId, from: residents });
  };

  const move = (
    id: SurfaceId,
    { index, side }: { index: number; side: DockResidentSide },
    focusId: SurfaceId | null = null,
  ): boolean => {
    expect(focusId);
    if (moveSurface(id, side, index)) return true;
    setArrival(SETTLED);
    return false;
  };

  const getPoint = ({ center }: ResidentGrip, offset: Point): Point => ({
    x: center.x + offset.x,
    y: center.y + offset.y,
  });

  const release = () => {
    grip.current = null;
    setHeld(null);
  };

  return {
    arrival,
    drop: (id: SurfaceId, offset: Point, velocity: Point): ResidentRelease => {
      const current = grip.current;
      release();
      if (!current) return "home";
      const { center: start, dock, targets } = current;
      const point = getPoint(current, offset);
      const result = resolveDrop({
        dock,
        id,
        point,
        start,
        targets,
        velocity,
      });
      if (result.type === "discard" && discardSurface(id)) return "fly";
      if (result.type === "move") move(id, result.target);
      return "home";
    },
    end: release,
    held,
    hover: (id: SurfaceId, offset: Point) => {
      const current = grip.current;
      if (!current) return;
      const point = getPoint(current, offset);
      const target = findTarget(current.targets, point, id);
      const isLeaving =
        !target &&
        isFarAway(point, current.center, current.dock) &&
        canDiscard(id);
      setHeld((held) =>
        !held || (held.target === target && held.isLeaving === isLeaving)
          ? held
          : { ...held, isLeaving, target },
      );
    },
    keep: (id: SurfaceId, isKeyboard: boolean) => {
      if (isKeyboard)
        setArrival({ flights: new Map(), focusId: id, from: residents });
      keepSurface(id);
    },
    message,
    press: (id: SurfaceId, key: string): boolean => {
      if (DISCARD_KEYS.has(key)) {
        if (!canDiscard(id)) return false;
        setArrival({ flights: new Map(), focusId: id, from: residents });
        return discardSurface(id);
      }
      const target = getKeyboardTarget(key, id, residents, getAbove());
      const entry = residents.find((resident) => resident.id === id);
      if (!target || !entry || !move(id, target, id)) return false;
      setMessage(`${getResidentLabel(entry)}, ${SIDE_WORDS[target.side]}`);
      return true;
    },
    start: (id: SurfaceId, element: HTMLElement) => {
      const root = rootRef.current;
      const dock = root?.parentElement?.getBoundingClientRect();
      if (!root || !dock) return;
      const rect = element.getBoundingClientRect();
      grip.current = {
        center: getCenter(rect),
        dock,
        targets: measureTargets(readAreas(root, getAbove()), id),
      };
      setHeld({
        height: rect.height,
        id,
        isLeaving: false,
        target: null,
        width: rect.width,
      });
    },
  };
}

export type ResidentBoard = ReturnType<typeof useResidentBoard>;
