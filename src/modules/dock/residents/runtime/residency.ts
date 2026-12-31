import type { ReactNode } from "react";

import { createStore, type ExternalStore } from "@/foundation/utils";

import { DOCK_RESIDENT_ANNOUNCE_MS } from "../../constants";
import type { SurfaceRuntimeContext } from "../../surface/runtime/choreography";
import type { SurfaceDiscard } from "../../surface/runtime/records";
import type { DockTabs } from "../../tabs";
import type { SurfaceId, SurfaceResult } from "../../types";
import { createSurfaceMemory } from "./memory";
import type { SurfaceResidents } from "./placement";
import { createSurfaceSharing } from "./sharing";

export interface SurfaceAnnouncement {
  content: ReactNode;
  id: number;
  message: string;
}

export interface SurfaceAnnounceOptions {
  content?: ReactNode;
  duration?: number;
  onEnd?: () => void;
}

type SurfaceAnnouncements = ReadonlyMap<SurfaceId, SurfaceAnnouncement>;

export interface SurfaceResidency {
  announce: (
    surfaceId: SurfaceId,
    message: string,
    options?: SurfaceAnnounceOptions,
  ) => boolean;
  announcements: ExternalStore<SurfaceAnnouncements>;
  canDiscard: (surfaceId: SurfaceId) => boolean;
  markReady: (surfaceId: SurfaceId) => void;
  readState: (surfaceId: SurfaceId, key: string) => { value: unknown } | null;
  setDiscard: (surfaceId: SurfaceId, discard: SurfaceDiscard) => void;
  setPlacesAbove: (above: number) => void;
  setStays: (surfaceId: SurfaceId, stays: boolean) => void;
  subscribeState: (
    surfaceId: SurfaceId,
    key: string,
    listener: (value: unknown) => void,
  ) => () => void;
  writeState: (surfaceId: SurfaceId, key: string, value: unknown) => void;
}

export function createSurfaceResidency(
  ctx: SurfaceRuntimeContext,
  {
    adoptSurface,
    closeSurface,
    placeSurfaces,
    setPlacesAbove,
    tabs,
  }: Pick<
    SurfaceResidents,
    "adoptSurface" | "placeSurfaces" | "setPlacesAbove"
  > & {
    closeSurface: (result: SurfaceResult, surfaceId: SurfaceId) => void;
    tabs: DockTabs;
  },
) {
  const announcements = createSurfaceAnnouncements(ctx);
  const memory = createSurfaceMemory(ctx, { adoptSurface });
  const stateListeners = new Set<
    (surfaceId: SurfaceId, key: string, value: unknown) => void
  >();
  const sharing = createSurfaceSharing(ctx, {
    announce: (surfaceId, { duration, message }) => {
      if (document.hidden) return;
      const current = announcements.store.getSnapshot().get(surfaceId);
      if (current?.message !== message)
        announcements.announce(surfaceId, message, { duration });
    },
    closeSurface,
    memory,
    onState: (surfaceId, key, value) => {
      for (const listener of [...stateListeners])
        listener(surfaceId, key, value);
      memory.schedule();
    },
    placeSurfaces,
    tabs,
  });
  const { records } = ctx.refs;

  const residency: SurfaceResidency = {
    announce: (surfaceId, message, options) => {
      if (!announcements.announce(surfaceId, message, options)) return false;
      sharing.sharedNews(surfaceId, message, options?.duration);
      return true;
    },
    announcements: announcements.store,
    canDiscard: (surfaceId) => Boolean(records.get(surfaceId)?.discard),
    markReady: (surfaceId) => {
      const record = records.get(surfaceId);
      if (!record || record.isReady) return;
      record.isReady = true;
      memory.schedule();
    },
    readState: (surfaceId, key) => {
      const state = records.get(surfaceId)?.state;
      return state && Object.hasOwn(state, key) ? { value: state[key] } : null;
    },
    setDiscard: (surfaceId, discard) => {
      const record = records.get(surfaceId);
      if (record) record.discard = discard;
    },
    setPlacesAbove,
    setStays: (surfaceId, stays) => {
      const record = records.get(surfaceId);
      if (!record || record.stays === stays) return;
      record.stays = stays;
      memory.schedule();
    },
    subscribeState: (surfaceId, key, listener) => {
      const listen = (id: SurfaceId, changed: string, value: unknown) => {
        if (id === surfaceId && changed === key) listener(value);
      };
      stateListeners.add(listen);
      return () => {
        stateListeners.delete(listen);
      };
    },
    writeState: (surfaceId, key, value) => {
      const record = records.get(surfaceId);
      if (!record) return;
      if (
        Object.hasOwn(record.state, key) &&
        Object.is(record.state[key], value)
      )
        return;
      sharing.writeState(record, key, value);
      record.state = { ...record.state, [key]: value };
      memory.schedule();
    },
  };

  return {
    residency,
    start: () => {
      memory.start();
      sharing.start();
    },
    stop: () => {
      sharing.stop();
      memory.stop();
      announcements.clear();
    },
    sync: () => {
      announcements.prune();
      sharing.share();
      memory.schedule();
    },
  };
}

function createSurfaceAnnouncements({ refs }: SurfaceRuntimeContext) {
  const store = createStore<SurfaceAnnouncements>(new Map());
  const cancels = new Map<SurfaceId, () => void>();
  let lastId = 0;

  const isPutAway = (surfaceId: SurfaceId) =>
    refs.residentsRef.current.some(({ id }) => id === surfaceId);

  const clear = (surfaceId: SurfaceId) => {
    cancels.get(surfaceId)?.();
    cancels.delete(surfaceId);
    store.publish((current) => {
      if (!current.has(surfaceId)) return current;
      const next = new Map(current);
      next.delete(surfaceId);
      return next;
    });
  };

  const scheduleClear = (
    surfaceId: SurfaceId,
    duration: number,
    onEnd?: () => void,
  ) => {
    const resume = () => {
      if (!document.hidden) scheduleClear(surfaceId, duration, onEnd);
    };
    const cancelResume = () =>
      document.removeEventListener("visibilitychange", resume);
    cancels.get(surfaceId)?.();
    const timer = setTimeout(() => {
      if (!document.hidden) {
        onEnd?.();
        clear(surfaceId);
        return;
      }
      document.addEventListener("visibilitychange", resume);
    }, duration);
    cancels.set(surfaceId, () => {
      clearTimeout(timer);
      cancelResume();
    });
  };

  return {
    announce: (
      surfaceId: SurfaceId,
      message: string,
      {
        content = message,
        duration = DOCK_RESIDENT_ANNOUNCE_MS,
        onEnd,
      }: SurfaceAnnounceOptions = {},
    ): boolean => {
      if (!message || !isPutAway(surfaceId)) return false;
      lastId += 1;
      const id = lastId;
      store.publish((current) =>
        new Map(current).set(surfaceId, { content, id, message }),
      );
      scheduleClear(surfaceId, duration, onEnd);
      return true;
    },
    clear: () => [...store.getSnapshot().keys()].forEach(clear),
    prune: () =>
      [...store.getSnapshot().keys()]
        .filter((surfaceId) => !isPutAway(surfaceId))
        .forEach(clear),
    store,
  };
}
