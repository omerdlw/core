import type {
  DockResidentSide,
  ResolvedSurfaceEntry,
  SurfaceId,
} from "../types";
import { getSidePlaces } from "./runtime/arrange";

export interface Point {
  x: number;
  y: number;
}

export interface ResidentSpot {
  id: SurfaceId | null;
  index: number;
  side: DockResidentSide;
}

export interface ResidentTarget extends ResidentSpot {
  center: Point;
}

export interface ResidentChip {
  element: HTMLElement;
  id: SurfaceId;
}

export interface ResidentSideArea {
  capacity: number;
  chips: readonly ResidentChip[];
  element: HTMLElement;
  isOpen: boolean;
  side: DockResidentSide;
}

const SPREAD_GAP = 8;
const REACH = 160;
const FLING_SPEED = 600;
const FLING_SECONDS = 0.2;
const FLING_DISTANCE = 60;
const AWAY_DISTANCE = 160;
const NEAR_TARGET = 72;

const getDistance = (from: Point, to: Point) =>
  Math.hypot(from.x - to.x, from.y - to.y);

export function getCenter(rect: DOMRect): Point {
  return { x: rect.left + rect.width / 2, y: rect.top + rect.height / 2 };
}

function getFreeCenter(
  { chips, element, side }: ResidentSideArea,
  size: DOMRect,
): Point {
  const area = element.getBoundingClientRect();
  const outer = chips.at(-1)?.element.getBoundingClientRect() ?? null;
  if (side === "top")
    return {
      x: outer
        ? outer.right + SPREAD_GAP + size.width / 2
        : area.left + area.width / 2,
      y: area.bottom - size.height / 2,
    };
  const outward = side === "left" ? -1 : 1;
  const edge = side === "left" ? area.right : area.left;
  const isColumn = getComputedStyle(element).flexDirection.startsWith("column");
  if (outer && !isColumn)
    return {
      x:
        (side === "left" ? outer.left : outer.right) +
        outward * (SPREAD_GAP + size.width / 2),
      y: area.bottom - size.height / 2,
    };
  return {
    x: edge + (outward * size.width) / 2,
    y: outer
      ? outer.top - SPREAD_GAP - size.height / 2
      : area.bottom - size.height / 2,
  };
}

export function measureTargets(
  areas: readonly ResidentSideArea[],
  id: SurfaceId,
): ResidentTarget[] {
  const held = areas
    .flatMap(({ chips }) => chips)
    .find((chip) => chip.id === id);
  if (!held) return [];
  const size = held.element.getBoundingClientRect();
  return areas
    .filter(({ isOpen }) => isOpen)
    .flatMap((area) => {
      const { capacity, chips, element, side } = area;
      const taken = chips.map((chip, index) => ({
        center: getCenter(chip.element.getBoundingClientRect()),
        id: chip.id,
        index,
        side,
      }));
      const hasRoom =
        element.getClientRects().length > 0 &&
        !chips.some((chip) => chip.id === id) &&
        chips.length < capacity;
      if (!hasRoom) return taken;
      const free = {
        center: getFreeCenter(area, size),
        id: null,
        index: chips.length,
        side,
      };
      return [...taken, free];
    });
}

export function findTarget(
  targets: readonly ResidentTarget[],
  point: Point,
  id: SurfaceId,
  reach = REACH,
): ResidentTarget | null {
  let nearest: ResidentTarget | null = null;
  let best = reach;
  for (const target of targets) {
    const distance = getDistance(target.center, point);
    if (distance > best) continue;
    nearest = target;
    best = distance;
  }
  return nearest?.id === id ? null : nearest;
}

export function getDistanceToRect(point: Point, rect: DOMRect): number {
  return Math.hypot(
    Math.max(rect.left - point.x, 0, point.x - rect.right),
    Math.max(rect.top - point.y, 0, point.y - rect.bottom),
  );
}

export function isFarAway(point: Point, start: Point, dock: DOMRect): boolean {
  return (
    getDistanceToRect(point, dock) >
    getDistanceToRect(start, dock) + AWAY_DISTANCE
  );
}

export type ResidentDrop =
  | { type: "discard" }
  | { type: "home" }
  | { target: ResidentTarget; type: "move" };

export function resolveDrop({
  dock,
  id,
  point,
  start,
  targets,
  velocity,
}: {
  dock: DOMRect;
  id: SurfaceId;
  point: Point;
  start: Point;
  targets: readonly ResidentTarget[];
  velocity: Point;
}): ResidentDrop {
  const isFlung = Math.hypot(velocity.x, velocity.y) >= FLING_SPEED;
  const landing = isFlung
    ? {
        x: point.x + velocity.x * FLING_SECONDS,
        y: point.y + velocity.y * FLING_SECONDS,
      }
    : point;
  const isLeaving =
    getDistanceToRect(landing, dock) >
    getDistanceToRect(point, dock) + FLING_DISTANCE;
  const near = findTarget(targets, landing, id, NEAR_TARGET);
  if (isFlung && isLeaving && !near) return { type: "discard" };
  if (isFarAway(point, start, dock) && !near) return { type: "discard" };
  const target = near ?? findTarget(targets, landing, id);
  return target ? { target, type: "move" } : { type: "home" };
}

export function getSideResidents(
  residents: readonly ResolvedSurfaceEntry[],
  side: DockResidentSide,
): ResolvedSurfaceEntry[] {
  const places = getSidePlaces(side);
  const getPlace = ({ residentPlace }: ResolvedSurfaceEntry) =>
    residentPlace ?? -1;
  return residents
    .filter((entry) => places.includes(getPlace(entry)))
    .sort((left, right) => getPlace(left) - getPlace(right));
}

export function getKeyboardTarget(
  key: string,
  id: SurfaceId,
  residents: readonly ResolvedSurfaceEntry[],
  above: number,
): ResidentSpot | null {
  const getSpots = (side: DockResidentSide): ResidentSpot[] => {
    const entries = getSideResidents(residents, side);
    if (entries.length === 0) return [{ id: null, index: 0, side }];
    return entries.map((entry, index) => ({ id: entry.id, index, side }));
  };
  const top = above > 0 ? getSpots("top") : [];
  const lastAbove = top.at(-1) ?? null;
  const end: ResidentSpot | null =
    lastAbove && lastAbove.id !== null && top.length < above
      ? { id: null, index: top.length, side: "top" }
      : lastAbove;
  const spots = [...getSpots("left").reverse(), ...top, ...getSpots("right")];
  const current = spots.findIndex((spot) => spot.id === id);
  if (current < 0) return null;
  const isAbove = spots[current].side === "top";
  if (key === "ArrowLeft") {
    const next = spots[current - 1] ?? null;
    return next?.side === "top" && !isAbove ? end : next;
  }
  if (key === "ArrowRight") return spots[current + 1] ?? null;
  if (key === "ArrowUp" && !isAbove) return end;
  return null;
}
