"use client";

import { useEffect, useLayoutEffect, useState } from "react";

import { report } from "@/foundation/utils";

import { DOCK_SURFACE_PHASE } from "../../constants";
import { useDockSurfaceTimings } from "../../motion";
import type { SurfaceResidents } from "../../residents/runtime/placement";
import { createSurfaceResidents } from "../../residents/runtime/placement";
import { createSurfaceResidency } from "../../residents/runtime/residency";
import { focusDockElement, shouldRestoreDockFocus } from "../../stack/focus";
import type { DockTabs } from "../../tabs";
import type {
  DockScheduler,
  OpenSurfaceOptions,
  ResolvedSurfaceEntry,
  SurfaceEntryFactory,
  SurfaceId,
  SurfaceInput,
  SurfaceLifecycleState,
  SurfaceResult,
  SurfaceStackEntry,
  SurfaceUrlState,
} from "../../types";
import { createDockScheduler, isValidComponentType } from "../../utils";
import {
  createSurfaceEntryDefinition,
  createSurfaceError,
} from "../definition";
import type { SurfaceChoreography } from "./choreography";
import {
  createSurfaceChoreography,
  type SurfaceRuntimeContext,
  type SurfaceRuntimeLive,
} from "./choreography";
import {
  createSurfaceLifecycleState,
  createSurfaceMaps,
  type createSurfaceState,
  findSurfaceEntry,
  initialSurfaceState,
  registerSurface,
  releaseSurfaceResources,
} from "./records";
import { SURFACE_TRANSITION_EVENTS } from "./transition";
import {
  getSurfaceUrlValue,
  IS_BROWSER,
  isSurfaceUrlOutOfSync,
  syncSurfaceUrl,
} from "./url";

const INVALID_SURFACE_CODE = "DOCK_SURFACE_INVALID_COMPONENT";
const INVALID_SURFACE_MESSAGE = "Dock surface input is invalid";
const INVALID_SURFACE_REPORT_LABEL = "Dock surface input";
const EMPTY_RESIDENTS: ResolvedSurfaceEntry[] = [];
const RESTORE_FOCUS_LABEL = "surface:restore-focus";

function createSurfaceOpen(
  ctx: SurfaceRuntimeContext,
  {
    finishSurfaceTransition,
    reuseResident,
    runSurfaceChoreography,
    startResident,
  }: Pick<
    SurfaceChoreography,
    "finishSurfaceTransition" | "runSurfaceChoreography"
  > &
    Pick<SurfaceResidents, "reuseResident" | "startResident">,
) {
  const { refs } = ctx;
  const { stackRef } = refs;

  return (
    input: SurfaceInput,
    config: OpenSurfaceOptions = {},
  ): Promise<SurfaceResult> => {
    const { effectiveConfig, effectiveInput } = resolveSurfaceOpenInput(
      input,
      config,
    );
    const definition = createSurfaceEntryDefinition(
      effectiveInput,
      effectiveConfig,
    );
    if (!definition) {
      const error = createSurfaceError(
        INVALID_SURFACE_CODE,
        INVALID_SURFACE_MESSAGE,
      );
      report(INVALID_SURFACE_REPORT_LABEL, error);
      return Promise.resolve({ success: false, error });
    }

    const reused = reuseResident(definition.resident?.key, {
      restore: !definition.minimized,
    });
    if (reused) return reused;

    const { promise, record, surfaceEntry } = registerSurface(refs, definition);
    if (definition.minimized) {
      startResident(surfaceEntry);
      return promise;
    }
    const surfaceId = surfaceEntry.id;
    if (IS_BROWSER && document.activeElement)
      record.focusOrigin = document.activeElement as HTMLElement;

    ctx.live.setExpanded(false);
    ctx.live.setSearchQuery("");

    const executeSurfaceOpen = () => {
      finishSurfaceTransition();
      const previousSurfaceIds = stackRef.current.map((entry) => entry.id);
      const urlState: SurfaceUrlState = {
        value: getSurfaceUrlValue(surfaceEntry),
        previousValue: null,
      };
      record.urlState = urlState;
      syncSurfaceUrl(surfaceEntry, true, urlState);

      stackRef.current = [...stackRef.current, surfaceEntry];
      runSurfaceChoreography(
        {
          skipActionDismiss: surfaceEntry.skipActionDismiss,
          surfaceId,
          type: SURFACE_TRANSITION_EVENTS.OPEN,
        },
        { initialSurfaceIds: previousSurfaceIds },
      );
    };

    executeSurfaceOpen();
    return promise;
  };
}

function resolveSurfaceOpenInput(
  input: SurfaceInput,
  config: OpenSurfaceOptions,
): { effectiveConfig: OpenSurfaceOptions; effectiveInput: unknown } {
  const isFactory =
    typeof input === "function" &&
    ((input as SurfaceEntryFactory).isSurfaceFactory ||
      !isValidComponentType(input));
  if (!isFactory) return { effectiveConfig: config, effectiveInput: input };

  return {
    effectiveConfig: {},
    effectiveInput: (input as SurfaceEntryFactory)(config),
  };
}

type SurfaceState = ReturnType<typeof createSurfaceState>;

function createSurfaceStackRuntime({
  live,
  scheduler,
  setResidentSurfaces,
  setSurfaceLifecycleState,
  setSurfacePhase,
  setSurfaceState,
  tabs,
}: {
  live: SurfaceRuntimeLive;
  scheduler: DockScheduler;
  setResidentSurfaces: (entries: ResolvedSurfaceEntry[]) => void;
  setSurfaceLifecycleState: SurfaceRuntimeContext["setSurfaceLifecycleState"];
  setSurfacePhase: SurfaceRuntimeContext["setSurfacePhase"];
  setSurfaceState: SurfaceRuntimeContext["setSurfaceState"];
  tabs: DockTabs;
}) {
  const ctx: SurfaceRuntimeContext = {
    focusRestoreFrame: { current: null },
    live: { ...live },
    refs: { ...createSurfaceMaps(), stackRef: { current: [] } },
    scheduler,
    setSurfaceLifecycleState,
    setSurfacePhase,
    setSurfaceState,
    surfacePhase: { current: DOCK_SURFACE_PHASE.IDLE },
  };
  const { refs } = ctx;

  const restoreFocus = createSurfaceFocusRestore(ctx);
  const finalizeSurfaceClose = createSurfaceRelease(ctx, restoreFocus);
  const {
    clearChoreographyTimers,
    finishSurfaceTransition,
    runSurfaceChoreography,
    syncSurfaceStack,
  } = createSurfaceChoreography(ctx, finalizeSurfaceClose);
  const closeSurface = (
    result: SurfaceResult = null,
    targetSurfaceId: SurfaceId | null = null,
  ) => {
    if (residents.releaseResident(targetSurfaceId, result)) return;
    finishSurfaceTransition();
    const currentStack = refs.stackRef.current;
    const activeSurfaceId = currentStack[currentStack.length - 1]?.id || null;
    const surfaceId = targetSurfaceId || activeSurfaceId;
    if (!surfaceId) return;
    if (!findSurfaceEntry(currentStack, surfaceId)) return;
    runSurfaceChoreography(
      { surfaceId, type: SURFACE_TRANSITION_EVENTS.CLOSE },
      { result },
    );
  };

  const goBackSurface = () => {
    const currentStack = refs.stackRef.current;
    const activeEntry = currentStack[currentStack.length - 1];
    if (!activeEntry) return;
    if (currentStack.length > 1) closeSurface(null, activeEntry.id);
  };

  const closeAllSurfaces = (result: SurfaceResult = null) => {
    finishSurfaceTransition();
    if (refs.stackRef.current.length === 0) return;

    runSurfaceChoreography(
      { type: SURFACE_TRANSITION_EVENTS.CLOSE_ALL },
      { result },
    );
  };

  const residents = createSurfaceResidents(ctx, {
    closeAllSurfaces,
    finishSurfaceTransition,
    restoreFocus: (origin) => restoreFocus(origin, null),
    setResidentSurfaces,
    syncSurfaceStack,
  });

  const { residency, start, stop, sync } = createSurfaceResidency(ctx, {
    adoptSurface: residents.adoptSurface,
    closeSurface,
    placeSurfaces: residents.placeSurfaces,
    setPlacesAbove: residents.setPlacesAbove,
    tabs,
  });

  const openSurface = createSurfaceOpen(ctx, {
    finishSurfaceTransition,
    reuseResident: residents.reuseResident,
    runSurfaceChoreography,
    startResident: residents.startResident,
  });

  const dispose = () => {
    stop();
    residents.dispose();
    clearChoreographyTimers();
    if (ctx.focusRestoreFrame.current !== null) {
      scheduler.cancel(ctx.focusRestoreFrame.current);
      ctx.focusRestoreFrame.current = null;
    }

    const result = { cancelled: true, reason: "unmount", success: false };
    [...refs.stackRef.current, ...refs.residentsRef.current].forEach(({ id }) =>
      releaseSurfaceResources({ refs, result, surfaceId: id }),
    );

    refs.stackRef.current = [];
    refs.residentsRef.current = [];
    refs.payloads.clear();
    refs.records.clear();
  };

  const handlePopState = () => {
    const activeEntry = refs.stackRef.current[refs.stackRef.current.length - 1];
    if (!activeEntry?.syncWithUrl && !activeEntry?.urlKey) return;
    if (!isSurfaceUrlOutOfSync(activeEntry)) return;
    closeAllSurfaces({
      success: false,
      cancelled: true,
      reason: "browser-back",
    });
  };

  return {
    actions: {
      closeAllSurfaces,
      closeSurface,
      discardSurface: residents.discardSurface,
      goBackSurface,
      keepSurface: residents.keepSurface,
      minimizeSurface: residents.minimizeSurface,
      moveSurface: residents.moveSurface,
      openSurface,
      restoreSurface: residents.restoreSurface,
    },
    dispose,
    handlePopState,
    residency,
    setLive: (next: SurfaceRuntimeLive) => {
      ctx.live = next;
    },
    start,
    sync: () => {
      residents.refresh();
      sync();
    },
  };
}

export function useSurfaceStack({
  scheduler = null,
  setExpanded,
  setSearchQuery,
  tabs,
}: {
  scheduler?: DockScheduler | null;
  setExpanded: (expanded: boolean) => void;
  setSearchQuery: (query: string) => void;
  tabs: DockTabs;
}) {
  const timings = useDockSurfaceTimings();
  const [surfaceState, setSurfaceState] =
    useState<SurfaceState>(initialSurfaceState);
  const [residentSurfaces, setResidentSurfaces] =
    useState<ResolvedSurfaceEntry[]>(EMPTY_RESIDENTS);
  const [surfaceLifecycleState, setSurfaceLifecycleState] =
    useState<SurfaceLifecycleState>(createSurfaceLifecycleState);
  const [surfacePhase, setSurfacePhase] = useState<string>(
    DOCK_SURFACE_PHASE.IDLE,
  );

  const [
    { actions, dispose, handlePopState, residency, setLive, start, sync },
  ] = useState(() =>
    createSurfaceStackRuntime({
      live: { setExpanded, setSearchQuery, timings },
      scheduler: scheduler || createDockScheduler(),
      setResidentSurfaces,
      setSurfaceLifecycleState,
      setSurfacePhase,
      setSurfaceState,
      tabs,
    }),
  );

  useLayoutEffect(() => {
    setLive({ setExpanded, setSearchQuery, timings });
  }, [setExpanded, setLive, setSearchQuery, timings]);

  useEffect(() => {
    if (!IS_BROWSER) return;
    window.addEventListener("popstate", handlePopState);
    return () => window.removeEventListener("popstate", handlePopState);
  }, [handlePopState]);

  useEffect(() => {
    start();
    return dispose;
  }, [dispose, start]);

  useEffect(sync, [residentSurfaces, surfaceState, sync]);

  const { surfaceLifecycle } = surfaceLifecycleState;

  return {
    actions,
    residency,
    residentSurfaces,
    surfaceParts: { surfaceLifecycle, surfacePhase, surfaceState },
    surfaceState: { ...surfaceState, surfacePhase, surfaceLifecycle },
  };
}

function createSurfaceFocusRestore(ctx: SurfaceRuntimeContext) {
  const { focusRestoreFrame, refs, scheduler } = ctx;

  return (
    focusOrigin: HTMLElement | null,
    result: SurfaceResult,
    nextStack: SurfaceStackEntry[] = [],
  ) => {
    if (!focusOrigin || nextStack.length > 0 || !shouldRestoreDockFocus(result))
      return;

    if (focusRestoreFrame.current !== null)
      scheduler.cancel(focusRestoreFrame.current);
    focusRestoreFrame.current = scheduler.scheduleFrame(
      () => {
        focusRestoreFrame.current = null;
        if (refs.stackRef.current.length > 0) return;
        focusDockElement(focusOrigin);
      },
      { label: RESTORE_FOCUS_LABEL },
    );
  };
}

function createSurfaceRelease(
  ctx: SurfaceRuntimeContext,
  restoreFocus: ReturnType<typeof createSurfaceFocusRestore>,
) {
  const { refs } = ctx;

  return (
    surfaceId: SurfaceId,
    result: SurfaceResult,
    nextStack: SurfaceStackEntry[] = [],
  ) => {
    const { focusOrigin } = releaseSurfaceResources({
      refs,
      result,
      surfaceId,
    });
    restoreFocus(focusOrigin, result, nextStack);
  };
}
