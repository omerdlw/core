import {
  DOCK_LIFECYCLE,
  DOCK_RESIDENT_PLACES,
  DOCK_RESIDENT_UNDO_MS,
} from "../../constants";
import type {
  SurfaceChoreography,
  SurfaceRuntimeContext,
} from "../../surface/runtime/choreography";
import {
  findSurfaceEntry,
  registerSurface,
  releaseSurfaceResources,
  resolveSurfaceEntry,
  type SurfaceRecord,
} from "../../surface/runtime/records";
import { getSurfaceUrlValue, syncSurfaceUrl } from "../../surface/runtime/url";
import type {
  DockResidentSide,
  NormalizedSurfaceDefinition,
  ResolvedSurfaceEntry,
  SurfaceId,
  SurfaceResult,
  SurfaceStackEntry,
} from "../../types";
import {
  arrangeResidents,
  DOCK_RESIDENT_MAX_ABOVE,
  getPlaceLimit,
  type ResidentPlaces,
} from "./arrange";
import type { StoredSurface } from "./storage";

const PUT_AWAY_RESULT = Object.freeze({
  cancelled: true,
  reason: "dock",
  success: false,
});

const isPlace = (place: number | null): place is number => place !== null;

const isRecord = (record: SurfaceRecord | undefined): record is SurfaceRecord =>
  record !== undefined;

function isShown(place: number | null, limit: number): place is number {
  return place !== null && place in DOCK_RESIDENT_PLACES && place < limit;
}

function placeResidents(
  records: readonly SurfaceRecord[],
  held: ReadonlySet<number>,
  limit: number,
): void {
  const taken = new Set(held);
  const waiting: SurfaceRecord[] = [];
  for (const record of records) {
    const { place } = record;
    if (!isShown(place, limit) || taken.has(place)) waiting.push(record);
    else taken.add(place);
  }
  for (const record of waiting) {
    const { place } = record;
    const free = findFreePlace(taken, limit);
    const isHidden =
      place !== null && place in DOCK_RESIDENT_PLACES && !taken.has(place);
    if (free !== null || !isHidden) record.place = free;
    if (record.place !== null) taken.add(record.place);
  }
}

function findFreePlace(
  taken: ReadonlySet<number>,
  limit: number,
): number | null {
  const free = DOCK_RESIDENT_PLACES.findIndex(
    (_, place) => place < limit && !taken.has(place),
  );
  return free < 0 ? null : free;
}

export function createSurfaceResidents(
  ctx: SurfaceRuntimeContext,
  {
    closeAllSurfaces,
    finishSurfaceTransition,
    restoreFocus,
    setResidentSurfaces,
    syncSurfaceStack,
  }: Pick<
    SurfaceChoreography,
    "finishSurfaceTransition" | "syncSurfaceStack"
  > & {
    closeAllSurfaces: (result?: SurfaceResult) => void;
    restoreFocus: (origin: HTMLElement | null) => void;
    setResidentSurfaces: (entries: ResolvedSurfaceEntry[]) => void;
  },
) {
  const { refs, setSurfaceLifecycleState } = ctx;
  const { payloads, records, residentsRef, stackRef } = refs;

  const leaving = new Map<SurfaceId, ReturnType<typeof setTimeout>>();
  let limit = getPlaceLimit(DOCK_RESIDENT_MAX_ABOVE);
  let returning: SurfaceRecord | null = null;

  const getHeldPlaces = (): Set<number> => {
    const root = stackRef.current[0];
    const holders = [returning, root ? records.get(root.id) : null];
    return new Set(
      holders.map((record) => record?.place ?? null).filter(isPlace),
    );
  };

  const getShownPlace = (surfaceId: SurfaceId): number | null => {
    const place = records.get(surfaceId)?.place ?? null;
    return isShown(place, limit) ? place : null;
  };

  const publish = (entries: SurfaceStackEntry[]) => {
    residentsRef.current = entries;
    placeResidents(
      entries.map(({ id }) => records.get(id)).filter(isRecord),
      getHeldPlaces(),
      limit,
    );
    setResidentSurfaces(
      entries.map((entry) => ({
        ...resolveSurfaceEntry(entry, payloads),
        residentLeaving: leaving.has(entry.id),
        residentPlace: getShownPlace(entry.id),
      })),
    );
  };

  const refresh = () => {
    const isWaiting = residentsRef.current.some(
      ({ id }) => getShownPlace(id) === null,
    );
    if (!isWaiting) return;
    const taken = getHeldPlaces();
    for (const { id } of residentsRef.current) {
      const place = getShownPlace(id);
      if (place !== null) taken.add(place);
    }
    if (findFreePlace(taken, limit) !== null) publish(residentsRef.current);
  };

  const setPlacesAbove = (above: number): void => {
    const next = getPlaceLimit(above);
    if (limit === next) return;
    limit = next;
    if (residentsRef.current.length > 0) publish(residentsRef.current);
  };

  const hasPlaceFor = (record: SurfaceRecord): boolean => {
    const taken = new Set(
      residentsRef.current.map(({ id }) => getShownPlace(id)).filter(isPlace),
    );
    if (returning?.place != null) taken.add(returning.place);
    return isShown(record.place, limit) && !taken.has(record.place)
      ? true
      : findFreePlace(taken, limit) !== null;
  };

  const setStack = (entries: SurfaceStackEntry[]) => {
    syncSurfaceStack(entries);
    setSurfaceLifecycleState({
      surfaceIds: entries.map((entry) => entry.id),
      surfaceLifecycle:
        entries.length > 0 ? DOCK_LIFECYCLE.OPEN : DOCK_LIFECYCLE.IDLE,
    });
  };

  const stopLeaving = (surfaceId: SurfaceId): boolean => {
    clearTimeout(leaving.get(surfaceId));
    return leaving.delete(surfaceId);
  };

  const keepSurface = (surfaceId: SurfaceId): boolean => {
    if (!stopLeaving(surfaceId)) return false;
    publish(residentsRef.current);
    return true;
  };

  const discardSurface = (surfaceId: SurfaceId): boolean => {
    const discard = records.get(surfaceId)?.discard;
    if (!findSurfaceEntry(residentsRef.current, surfaceId) || !discard)
      return false;
    if (typeof discard === "function") discard();
    else if (!leaving.has(surfaceId)) {
      const close = () => releaseResident(surfaceId, null);
      leaving.set(surfaceId, setTimeout(close, DOCK_RESIDENT_UNDO_MS));
      publish(residentsRef.current);
    }
    return true;
  };

  const placeSurfaces = (places: ResidentPlaces): void => {
    for (const [surfaceId, place] of places) {
      const record = records.get(surfaceId);
      if (record) record.place = place;
    }
    publish(residentsRef.current);
  };

  const moveSurface = (
    surfaceId: SurfaceId,
    side: DockResidentSide,
    index = 0,
  ): boolean => {
    const places = arrangeResidents(
      new Map(
        residentsRef.current.flatMap(({ id }) => {
          const place = getShownPlace(id);
          return place === null ? [] : [[id, place]];
        }),
      ),
      getHeldPlaces(),
      { id: surfaceId, index, limit, side },
    );
    if (!places) return false;
    placeSurfaces(places);
    refs.arrangeListener.current?.();
    return true;
  };

  const minimizeSurface = ({
    restoreFocus: shouldRestoreFocus = true,
  }: { restoreFocus?: boolean } = {}): boolean => {
    finishSurfaceTransition();
    const [root, ...above] = stackRef.current;
    if (!root?.resident) return false;
    const record = records.get(root.id);
    if (!record?.stays) return false;
    if (!hasPlaceFor(record))
      for (const id of [...leaving.keys()]) releaseResident(id, null);
    if (!hasPlaceFor(record)) return false;

    stackRef.current = [];
    for (const { id } of above.reverse())
      releaseSurfaceResources({ refs, result: PUT_AWAY_RESULT, surfaceId: id });
    syncSurfaceUrl(root, false, record.urlState);
    publish([...residentsRef.current, root]);
    setStack([]);
    if (shouldRestoreFocus) restoreFocus(record.focusOrigin);
    return true;
  };

  const restoreSurface = (surfaceId: SurfaceId): boolean => {
    const entry = findSurfaceEntry(residentsRef.current, surfaceId);
    if (!entry) return false;
    finishSurfaceTransition();
    stopLeaving(surfaceId);
    returning = records.get(surfaceId) ?? null;
    publish(residentsRef.current.filter(({ id }) => id !== surfaceId));
    if (
      stackRef.current.length > 0 &&
      !minimizeSurface({ restoreFocus: false })
    ) {
      closeAllSurfaces(PUT_AWAY_RESULT);
      finishSurfaceTransition();
    }
    const urlState = records.get(surfaceId)?.urlState;
    if (urlState) syncSurfaceUrl(entry, true, urlState);
    ctx.live.setExpanded(false);
    ctx.live.setSearchQuery("");
    setStack([entry]);
    returning = null;
    return true;
  };

  const releaseResident = (
    surfaceId: SurfaceId | null,
    result: SurfaceResult,
  ): boolean => {
    if (surfaceId === null) return false;
    if (!findSurfaceEntry(residentsRef.current, surfaceId)) return false;
    stopLeaving(surfaceId);
    const next = residentsRef.current.filter(({ id }) => id !== surfaceId);
    residentsRef.current = next;
    releaseSurfaceResources({ refs, result, surfaceId });
    publish(residentsRef.current);
    return true;
  };

  const reuseResident = (
    key: string | null | undefined,
    { restore }: { restore: boolean },
  ): Promise<SurfaceResult> | null => {
    if (!key) return null;
    const matches = (entry: SurfaceStackEntry) => entry.resident?.key === key;
    const resident = residentsRef.current.find(matches);
    if (resident && restore) restoreSurface(resident.id);
    else if (resident) keepSurface(resident.id);
    const entry = [...stackRef.current, ...residentsRef.current].find(matches);
    return entry ? (records.get(entry.id)?.promise ?? null) : null;
  };

  const startResident = (entry: SurfaceStackEntry): void => {
    const record = records.get(entry.id);
    if (!record) return;
    record.focusOrigin = null;
    record.urlState = {
      previousValue: null,
      value: getSurfaceUrlValue(entry),
    };
    publish([...residentsRef.current, entry]);
  };

  const adoptSurface = (
    definition: NormalizedSurfaceDefinition,
    {
      isOpen,
      place,
      sharedAt,
      stamps,
      state,
      stays,
      tries,
      uid,
    }: StoredSurface,
  ): void => {
    const key = definition.resident?.key;
    const isKept = [...stackRef.current, ...residentsRef.current].some(
      (entry) => key && entry.resident?.key === key,
    );
    if (isKept) return;
    const canOpen = isOpen && stackRef.current.length === 0;
    if (!canOpen && !stays) return;
    const { record, surfaceEntry } = registerSurface(refs, definition);
    Object.assign(record, {
      place,
      sharedAt,
      stamps,
      state,
      stays,
      tries,
      uid,
    });
    startResident(surfaceEntry);
    if (canOpen) restoreSurface(surfaceEntry.id);
  };

  return {
    adoptSurface,
    discardSurface,
    dispose: () => [...leaving.keys()].forEach(stopLeaving),
    keepSurface,
    minimizeSurface,
    moveSurface,
    placeSurfaces,
    refresh,
    releaseResident,
    restoreSurface,
    reuseResident,
    setPlacesAbove,
    startResident,
  };
}

export type SurfaceResidents = ReturnType<typeof createSurfaceResidents>;
