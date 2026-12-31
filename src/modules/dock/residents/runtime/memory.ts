import { report } from "@/foundation/utils";

import { createSurfaceEntryDefinition } from "../../surface/definition";
import {
  getSurfaceRestorer,
  subscribeSurfaceRestorers,
} from "../../surface/restorers";
import type { SurfaceRuntimeContext } from "../../surface/runtime/choreography";
import type { SurfaceId } from "../../types";
import type { SurfaceResidents } from "./placement";
import {
  isStorable,
  readStoredSurfaces,
  type StoredSurface,
  writeStoredSurfaces,
} from "./storage";

const SAVE_DELAY_MS = 200;
const REPORT_LABEL = "Dock resident surface";

export function createSurfaceMemory(
  { refs }: SurfaceRuntimeContext,
  { adoptSurface }: Pick<SurfaceResidents, "adoptSurface">,
) {
  const { payloads, records, residentsRef, stackRef } = refs;
  const reported = new Set<string>();
  let generation = 0;
  let isRunning = false;
  let loading: StoredSurface[] = [];
  let timer: ReturnType<typeof setTimeout> | null = null;
  let unsubscribe: (() => void) | null = null;
  let waiting: StoredSurface[] = [];

  const warnOnce = (id: string, reason: string) => {
    if (reported.has(id + reason)) return;
    reported.add(id + reason);
    report(REPORT_LABEL, new Error(`"${id}": ${reason}`), "warn");
  };

  const store = (surfaceId: SurfaceId, isOpen: boolean): StoredSurface[] => {
    const record = records.get(surfaceId);
    const id = record?.entry.resident?.id;
    if (!record || !id) return [];
    const props = payloads.get(record.entry.payloadId)?.props ?? {};
    if (!isStorable(props)) {
      warnOnce(id, "props are not plain data, so a reload drops it");
      return [];
    }
    const state = Object.entries(record.state).filter(([key, value]) => {
      if (isStorable(value)) return true;
      warnOnce(id, `state "${key}" is not plain data, so a reload drops it`);
      return false;
    });
    return [
      {
        id,
        isOpen,
        place: record.place,
        props,
        sharedAt: record.sharedAt,
        stamps: record.stamps,
        state: Object.fromEntries(state),
        stays: record.stays,
        tries: record.isReady ? 0 : record.tries + 1,
        uid: record.uid,
      },
    ];
  };

  const list = (): StoredSurface[] => {
    const root = stackRef.current[0];
    return [
      ...waiting,
      ...loading,
      ...residentsRef.current.flatMap(({ id }) => store(id, false)),
      ...(root ? store(root.id, true) : []),
    ];
  };

  const save = () => {
    if (timer !== null) clearTimeout(timer);
    timer = null;
    if (isRunning) writeStoredSurfaces(list());
  };

  const schedule = () => {
    if (isRunning) timer ??= setTimeout(save, SAVE_DELAY_MS);
  };

  const saveWhenHidden = () => {
    if (document.hidden) save();
  };

  const restore = async () => {
    const known = waiting.filter(({ id }) => getSurfaceRestorer(id));
    if (known.length === 0) return;
    const current = generation;
    waiting = waiting.filter((entry) => !known.includes(entry));
    loading = [...loading, ...known];
    const inputs = await Promise.all(known.map(describeStoredSurface));
    if (generation !== current) return;
    const loaded = known
      .map((stored, index) => ({ input: inputs[index], stored }))
      .filter(({ stored }) => loading.includes(stored));
    loading = loading.filter((entry) => !known.includes(entry));
    const found = loaded.map(({ input, stored }) => ({
      definition: createSurfaceEntryDefinition(input),
      stored,
    }));
    waiting = [
      ...waiting,
      ...loaded
        .filter(({ input }) => input === null)
        .map(({ stored }) => stored),
    ];
    for (const { definition, stored } of [
      ...found.filter(({ stored: { isOpen } }) => !isOpen),
      ...found.filter(({ stored: { isOpen } }) => isOpen),
    ])
      if (definition?.resident) adoptSurface(definition, stored);
    save();
  };

  return {
    drop: (uid: string) => {
      waiting = waiting.filter((entry) => entry.uid !== uid);
      loading = loading.filter((entry) => entry.uid !== uid);
      schedule();
    },
    find: (uid: string): StoredSurface | null =>
      [...waiting, ...loading].find((entry) => entry.uid === uid) ?? null,
    list,
    offer: (stored: StoredSurface) => {
      waiting = [...waiting, stored];
      schedule();
      void restore();
    },
    schedule,
    start: () => {
      isRunning = true;
      waiting = readStoredSurfaces();
      unsubscribe = subscribeSurfaceRestorers(() => void restore());
      window.addEventListener("pagehide", save);
      document.addEventListener("visibilitychange", saveWhenHidden);
      void restore();
    },
    store,
    stop: () => {
      save();
      isRunning = false;
      generation += 1;
      loading = [];
      waiting = [];
      unsubscribe?.();
      unsubscribe = null;
      window.removeEventListener("pagehide", save);
      document.removeEventListener("visibilitychange", saveWhenHidden);
    },
  };
}

export type SurfaceMemory = ReturnType<typeof createSurfaceMemory>;

async function describeStoredSurface({
  id,
  props,
}: StoredSurface): Promise<unknown> {
  let input: unknown = null;
  try {
    await getSurfaceRestorer(id)!((surface) => {
      input = surface;
      return Promise.resolve(null);
    }, props);
  } catch (error) {
    report(REPORT_LABEL, error, "warn");
  }
  return input;
}
