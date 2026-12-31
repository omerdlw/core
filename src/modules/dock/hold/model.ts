import type { DockHoldAdded, DockHoldThing } from "../types";

export interface Point {
  x: number;
  y: number;
}

export interface Size {
  height: number;
  width: number;
}

export function addThing(
  things: readonly DockHoldThing[],
  thing: DockHoldThing,
  limit: number,
): {
  outcome: Extract<DockHoldAdded, "already" | "full" | "held">;
  things: readonly DockHoldThing[];
} {
  if (things.some(({ key }) => key === thing.key))
    return { outcome: "already", things };
  if (things.length >= limit) return { outcome: "full", things };
  return { outcome: "held", things: [...things, thing] };
}

export function putBack(
  things: readonly DockHoldThing[],
  thing: DockHoldThing,
  index: number,
): readonly DockHoldThing[] {
  return things.some(({ key }) => key === thing.key)
    ? things
    : [...things.slice(0, index), thing, ...things.slice(index)];
}

export function ownerKeeps(
  previous: string | null,
  next: string | null,
): boolean {
  return previous === null || previous === next;
}

export function clampToFloor(
  center: Point,
  height: number,
  floor: number,
): Point {
  return { x: center.x, y: Math.min(center.y, floor - height / 2) };
}

export function getGap(rect: DOMRect, { x, y }: Point): number {
  return Math.hypot(
    Math.max(rect.left - x, 0, x - rect.right),
    Math.max(rect.top - y, 0, y - rect.bottom),
  );
}

export function findTarget(
  point: Point,
  targets: readonly { id: string; rect: DOMRect }[],
  reach: number,
): string | null {
  let nearest: string | null = null;
  let distance = reach;
  for (const { id, rect } of targets) {
    const gap = getGap(rect, point);
    if (gap >= distance) continue;
    distance = gap;
    nearest = id;
  }
  return nearest;
}

export function fitScale(size: Size, box: Size): number {
  if (size.width <= 0 || size.height <= 0) return 1;
  return Math.min(1, box.width / size.width, box.height / size.height);
}
