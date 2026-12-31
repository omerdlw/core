import { DOCK_RESIDENT_PLACES } from "../../constants";
import type { DockResidentSide, SurfaceId } from "../../types";

export type ResidentPlaces = ReadonlyMap<SurfaceId, number>;

const BESIDE_COUNT = DOCK_RESIDENT_PLACES.filter(
  (side) => side !== "top",
).length;

export const DOCK_RESIDENT_MAX_ABOVE =
  DOCK_RESIDENT_PLACES.length - BESIDE_COUNT;

export function getPlaceLimit(above: number): number {
  return BESIDE_COUNT + above;
}

export function countPlacesAbove({
  gap,
  isSharedRow,
  unit,
  width,
}: {
  gap: number;
  isSharedRow: boolean;
  unit: number;
  width: number;
}): number {
  const fitting = Math.floor((width + gap) / (unit + gap)) - 1;
  const above = isSharedRow ? fitting - BESIDE_COUNT : fitting;
  return Math.min(DOCK_RESIDENT_MAX_ABOVE, Math.max(1, above));
}

export function getSidePlaces(side: DockResidentSide): number[] {
  return DOCK_RESIDENT_PLACES.flatMap((name, place) =>
    name === side ? [place] : [],
  );
}

export function arrangeResidents(
  places: ResidentPlaces,
  held: ReadonlySet<number>,
  {
    id,
    index,
    limit,
    side,
  }: { id: SurfaceId; index: number; limit: number; side: DockResidentSide },
): ResidentPlaces | null {
  const from = places.get(id);
  if (from === undefined) return null;
  const open = getSidePlaces(side).filter(
    (place) => place < limit && !held.has(place),
  );
  const others = [...places]
    .filter(([other, place]) => other !== id && open.includes(place))
    .sort(([, left], [, right]) => left - right);
  const next = new Map(places);

  if (others.length < open.length) {
    const order = others.map(([other]) => other);
    order.splice(Math.max(0, index), 0, id);
    order.forEach((other, at) => next.set(other, open[at]));
  } else {
    const displaced = others[index];
    if (!displaced) return null;
    next.set(id, displaced[1]);
    next.set(displaced[0], from);
  }
  return [...next].some(([other, place]) => places.get(other) !== place)
    ? next
    : null;
}
