import type { SurfaceRuntimeContext } from "../../surface/runtime/choreography";
import type { SurfaceRecord } from "../../surface/runtime/records";
import { createDockId, type DockTabMessage, type DockTabs } from "../../tabs";
import type { SurfaceId, SurfaceResult } from "../../types";
import type { SurfaceMemory } from "./memory";
import type { SurfaceResidents } from "./placement";
import { isStorable, parseStoredSurface, type StoredSurface } from "./storage";

const CLOSED_MAX_ENTRIES = 50;
const CLOSED_ELSEWHERE = Object.freeze({
  cancelled: true,
  reason: "tab",
  success: false,
});

type SharedMessage<T extends DockTabMessage["type"]> = Extract<
  DockTabMessage,
  { type: T }
>;

export function createSurfaceSharing(
  { refs }: SurfaceRuntimeContext,
  {
    announce,
    closeSurface,
    memory,
    onState,
    placeSurfaces,
    tabs,
  }: Pick<SurfaceResidents, "placeSurfaces"> & {
    announce: (id: SurfaceId, news: SharedMessage<"surface-news">) => void;
    closeSurface: (result: SurfaceResult, id: SurfaceId) => void;
    memory: Pick<SurfaceMemory, "drop" | "find" | "list" | "offer" | "store">;
    onState: (id: SurfaceId, key: string, value: unknown) => void;
    tabs: DockTabs;
  },
) {
  const { arrangeListener, records, releaseListener, residentsRef } = refs;
  const closed = new Map<string, number>();
  let arrangedAt = 0;
  let lastTick = 0;
  let unlisten: (() => void) | null = null;

  const tick = () => {
    lastTick = Math.max(Date.now(), lastTick + 1);
    return lastTick;
  };

  const findRecord = (uid: string): SurfaceRecord | null => {
    const all = [...records.values()];
    return (
      all.find((record) => record.uid === uid) ??
      all.find((record) => getKeyedUid(record) === uid) ??
      null
    );
  };

  const markClosed = (uid: string, at: number) => {
    closed.delete(uid);
    closed.set(uid, at);
    if (closed.size <= CLOSED_MAX_ENTRIES) return;
    const [oldest] = closed.keys();
    if (oldest !== undefined) closed.delete(oldest);
  };

  const share = () => {
    const fresh = residentsRef.current.flatMap(({ id }) => {
      const record = records.get(id);
      if (!record || record.sharedAt !== null) return [];
      if (!record.entry.resident?.shared) return [];
      if (memory.store(id, false).length === 0) return [];
      record.uid ??= getKeyedUid(record) ?? createDockId();
      record.sharedAt = tick();
      closed.delete(record.uid);
      return memory.store(id, false);
    });
    if (fresh.length > 0)
      tabs.post({ closed: [], surfaces: fresh, type: "surfaces" });
  };

  const sharePlaces = () => {
    if (arrangedAt === 0) return;
    const places = [...records.values()].flatMap(
      ({ place, sharedAt, uid }): [string, number][] =>
        uid && sharedAt !== null && place !== null ? [[uid, place]] : [],
    );
    if (places.length > 0)
      tabs.post({ at: arrangedAt, places, type: "surface-places" });
  };

  const receivePlaces = ({ at, places }: SharedMessage<"surface-places">) => {
    if (at <= arrangedAt) return;
    arrangedAt = at;
    lastTick = Math.max(lastTick, at);
    placeSurfaces(
      new Map(
        places.flatMap(([uid, place]): [SurfaceId, number][] => {
          const record = findRecord(uid);
          return record ? [[record.entry.id, place]] : [];
        }),
      ),
    );
  };

  const shareAll = () => {
    const surfaces = memory
      .list()
      .filter(({ sharedAt }) => sharedAt !== null)
      .map((stored) => ({ ...stored, isOpen: false }));
    if (surfaces.length + closed.size > 0)
      tabs.post({ closed: [...closed], surfaces, type: "surfaces" });
    sharePlaces();
  };

  const applyState = (
    record: SurfaceRecord,
    key: string,
    value: unknown,
    at: number,
    isJoining = false,
  ) => {
    const current = record.stamps[key] ?? 0;
    if (
      Object.hasOwn(record.state, key) &&
      (at < current || (at === current && !isJoining))
    )
      return;
    lastTick = Math.max(lastTick, at);
    record.stamps = { ...record.stamps, [key]: at };
    record.state = { ...record.state, [key]: value };
    onState(record.entry.id, key, value);
  };

  const receiveClosed = (uid: string, at: number) => {
    const record = findRecord(uid);
    const sharedAt = record?.sharedAt ?? memory.find(uid)?.sharedAt ?? 0;
    if (sharedAt > at) return;
    markClosed(uid, at);
    memory.drop(uid);
    if (!record || record.sharedAt === null) return;
    record.sharedAt = null;
    closeSurface(CLOSED_ELSEWHERE, record.entry.id);
  };

  const receiveSurface = (input: unknown) => {
    const incoming = parseStoredSurface(input);
    if (!incoming?.uid || incoming.sharedAt === null) return;
    const { sharedAt, stamps, state, uid } = incoming;
    const closedAt = closed.get(uid);
    if (closedAt !== undefined && closedAt >= sharedAt) {
      tabs.post({ at: closedAt, type: "surface-closed", uid });
      return;
    }
    const record = findRecord(uid);
    if (!record) {
      const known = memory.find(uid);
      if (known) mergeStored(known, incoming);
      else memory.offer({ ...incoming, isOpen: false, tries: 0 });
      return;
    }
    const isJoining = record.sharedAt === null;
    record.uid = uid;
    record.sharedAt = Math.max(record.sharedAt ?? 0, sharedAt);
    for (const [key, value] of Object.entries(state))
      applyState(record, key, value, stamps[key] ?? 0, isJoining);
    const isAhead = Object.entries(record.stamps).some(
      ([key, at]) => at > (stamps[key] ?? 0),
    );
    if (isJoining && isAhead) shareAll();
  };

  const receiveState = ({
    at,
    key,
    uid,
    value,
  }: SharedMessage<"surface-state">) => {
    const record = findRecord(uid);
    if (record && record.sharedAt !== null) {
      applyState(record, key, value, at);
      return;
    }
    const known = memory.find(uid);
    if (!known || at <= (known.stamps[key] ?? 0)) return;
    known.stamps = { ...known.stamps, [key]: at };
    known.state = { ...known.state, [key]: value };
  };

  const receive = (message: DockTabMessage) => {
    switch (message.type) {
      case "hello":
        shareAll();
        break;
      case "surface-closed":
        receiveClosed(message.uid, message.at);
        break;
      case "surface-news": {
        const record = findRecord(message.uid);
        if (record) announce(record.entry.id, message);
        break;
      }
      case "surface-places":
        receivePlaces(message);
        break;
      case "surface-state":
        receiveState(message);
        break;
      case "surfaces":
        for (const [uid, at] of message.closed) receiveClosed(uid, at);
        for (const surface of message.surfaces) receiveSurface(surface);
        break;
      default:
    }
  };

  return {
    share,
    sharedNews: (surfaceId: SurfaceId, message: string, duration?: number) => {
      const record = records.get(surfaceId);
      if (record?.uid && record.sharedAt !== null)
        tabs.post({ duration, message, type: "surface-news", uid: record.uid });
    },
    start: () => {
      arrangeListener.current = () => {
        arrangedAt = tick();
        sharePlaces();
      };
      releaseListener.current = ({ sharedAt, uid }) => {
        if (sharedAt === null || !uid) return;
        const at = tick();
        markClosed(uid, at);
        tabs.post({ at, type: "surface-closed", uid });
      };
      unlisten = tabs.listen(receive);
    },
    stop: () => {
      arrangeListener.current = null;
      releaseListener.current = null;
      unlisten?.();
      unlisten = null;
    },
    writeState: (record: SurfaceRecord, key: string, value: unknown) => {
      const at = Object.hasOwn(record.state, key) ? tick() : 0;
      record.stamps = { ...record.stamps, [key]: at };
      if (record.uid && record.sharedAt !== null && isStorable(value))
        tabs.post({ at, key, type: "surface-state", uid: record.uid, value });
    },
  };
}

function getKeyedUid({ entry }: SurfaceRecord): string | null {
  const { id = null, key = null, shared = false } = entry.resident ?? {};
  return id && key && shared ? `${id}:${key}` : null;
}

function mergeStored(known: StoredSurface, incoming: StoredSurface): void {
  for (const [key, value] of Object.entries(incoming.state)) {
    const at = incoming.stamps[key] ?? 0;
    if (at <= (known.stamps[key] ?? 0) && Object.hasOwn(known.state, key))
      continue;
    known.stamps = { ...known.stamps, [key]: at };
    known.state = { ...known.state, [key]: value };
  }
  known.sharedAt = Math.max(known.sharedAt ?? 0, incoming.sharedAt ?? 0);
}
