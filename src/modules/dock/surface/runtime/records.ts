import { report } from "@/foundation/utils";

import { DOCK_LIFECYCLE, DOCK_SURFACE_PHASE } from "../../constants";
import type {
  GeneralSurfaceHandle,
  NormalizedSurfaceDefinition,
  ResolvedSurfaceEntry,
  SurfaceId,
  SurfaceLifecycleState,
  SurfacePayload,
  SurfaceResult,
  SurfaceStackEntry,
  SurfaceState,
  SurfaceUrlState,
} from "../../types";
import { syncSurfaceUrl } from "./url";

export type SurfaceDiscard = boolean | (() => void);

export interface SurfaceRecord {
  entry: SurfaceStackEntry;
  focusOrigin: HTMLElement | null;
  isReady: boolean;
  discard: SurfaceDiscard;
  onClose: SurfacePayload["onClose"] | null;
  place: number | null;
  promise: Promise<SurfaceResult> | null;
  resolve: ((result: SurfaceResult) => void) | null;
  sharedAt: number | null;
  stamps: Record<string, number>;
  state: Record<string, unknown>;
  stays: boolean;
  tries: number;
  uid: string | null;
  urlState: SurfaceUrlState | null;
}

export interface SurfaceRuntimeRefs {
  arrangeListener: { current: (() => void) | null };
  lastSurfaceId: { current: SurfaceId };
  payloads: Map<string, SurfacePayload>;
  records: Map<SurfaceId, SurfaceRecord>;
  releaseListener: { current: ((record: SurfaceRecord) => void) | null };
  residentsRef: { current: SurfaceStackEntry[] };
  stackRef: { current: SurfaceStackEntry[] };
}

export const EMPTY_SURFACE_STACK: GeneralSurfaceHandle["surfaceStack"] = [];

export function createSurfaceMaps(): Omit<SurfaceRuntimeRefs, "stackRef"> {
  return {
    arrangeListener: { current: null },
    lastSurfaceId: { current: 0 },
    payloads: new Map(),
    records: new Map(),
    releaseListener: { current: null },
    residentsRef: { current: [] },
  };
}

export function createSurfaceRecord(entry: SurfaceStackEntry): SurfaceRecord {
  return {
    discard: true,
    entry,
    focusOrigin: null,
    isReady: false,
    onClose: null,
    place: null,
    promise: null,
    resolve: null,
    sharedAt: null,
    stamps: {},
    state: {},
    stays: true,
    tries: 0,
    uid: null,
    urlState: null,
  };
}

export function releaseSurfaceResources({
  refs,
  result,
  surfaceId,
}: {
  refs: SurfaceRuntimeRefs;
  result: SurfaceResult;
  surfaceId: SurfaceId;
}): { focusOrigin: HTMLElement | null } {
  const record = refs.records.get(surfaceId);
  if (!record) return { focusOrigin: null };

  syncSurfaceUrl(record.entry, false, record.urlState);
  refs.payloads.delete(record.entry.payloadId);
  refs.records.delete(surfaceId);
  refs.releaseListener.current?.(record);

  if (typeof record.onClose === "function") {
    try {
      record.onClose(result);
    } catch (error) {
      report("Dock surface onClose", error);
    }
  }
  if (typeof record.resolve === "function") record.resolve(result);

  return { focusOrigin: record.focusOrigin };
}

export type SurfacePayloadMap = Map<string, SurfacePayload>;

export function resolveSurfaceEntry(
  entry: SurfaceStackEntry,
  payloadMap: SurfacePayloadMap | null,
): ResolvedSurfaceEntry;

export function resolveSurfaceEntry(
  entry: SurfaceStackEntry | null | undefined,
  payloadMap: SurfacePayloadMap | null,
): ResolvedSurfaceEntry | null;

export function resolveSurfaceEntry(
  entry: SurfaceStackEntry | null | undefined,
  payloadMap: SurfacePayloadMap | null,
): ResolvedSurfaceEntry | null {
  if (!entry) return null;
  return { ...(payloadMap?.get(entry.payloadId) || {}), ...entry };
}

export function createSurfaceState(
  surfaceStack: SurfaceStackEntry[] = [],
  payloadMap: SurfacePayloadMap | null = null,
  surfacePhase: string = DOCK_SURFACE_PHASE.IDLE,
): SurfaceState {
  const resolvedSurfaceStack = surfaceStack
    .map((entry) => resolveSurfaceEntry(entry, payloadMap))
    .filter((entry): entry is ResolvedSurfaceEntry => entry !== null);
  const activeSurface = resolvedSurfaceStack[resolvedSurfaceStack.length - 1];
  return {
    activeSurfaceId: activeSurface?.id || null,
    isSurfaceOpen: resolvedSurfaceStack.length > 0,
    activeSurfaceEntry: activeSurface || null,
    surfaceStack: resolvedSurfaceStack,
    surfacePhase,
  };
}

export function findSurfaceEntry(
  surfaceStack: SurfaceStackEntry[],
  surfaceId: SurfaceId,
): SurfaceStackEntry | null {
  return surfaceStack.find((entry) => entry.id === surfaceId) || null;
}

export function createSurfaceRuntimeEntry(
  surfaceId: SurfaceId,
  definition: NormalizedSurfaceDefinition,
): { payload: SurfacePayload; surfaceEntry: SurfaceStackEntry } {
  const {
    onClose,
    component,
    content,
    props,
    action,
    showAction,
    trailing,
    headerAction,
    title,
    description,
    icon,
    closeLabel,
    ...surfaceMetadata
  } = definition;
  const payloadId = `surface-payload-${surfaceId}`;
  return {
    payload: {
      component,
      content,
      props,
      action,
      showAction,
      trailing,
      headerAction,
      title,
      description,
      icon,
      closeLabel,
      onClose,
    },
    surfaceEntry: {
      id: surfaceId,
      payloadId,
      ...surfaceMetadata,
    },
  };
}

export function registerSurface(
  refs: SurfaceRuntimeRefs,
  definition: NormalizedSurfaceDefinition,
): {
  promise: Promise<SurfaceResult>;
  record: SurfaceRecord;
  surfaceEntry: SurfaceStackEntry;
} {
  refs.lastSurfaceId.current += 1;
  const surfaceId = refs.lastSurfaceId.current;
  const { payload, surfaceEntry } = createSurfaceRuntimeEntry(
    surfaceId,
    definition,
  );
  refs.payloads.set(surfaceEntry.payloadId, payload);
  const record = createSurfaceRecord(surfaceEntry);
  refs.records.set(surfaceId, record);
  const promise = new Promise<SurfaceResult>((resolve) => {
    record.resolve = resolve;
  });
  record.onClose = payload.onClose || null;
  record.promise = promise;
  return { promise, record, surfaceEntry };
}

export const initialSurfaceState = createSurfaceState(
  [],
  null,
  DOCK_SURFACE_PHASE.IDLE,
);

export function createSurfaceLifecycleState(): SurfaceLifecycleState {
  return {
    surfaceIds: [],
    surfaceLifecycle: DOCK_LIFECYCLE.IDLE,
  };
}
