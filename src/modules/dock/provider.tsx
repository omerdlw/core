"use client";

import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useMemo,
  useState,
} from "react";

import { createStore } from "@/foundation/utils";
import { usePathname } from "@/react/router";

import { useDockCommandRegistry } from "./commands/registry";
import { useActionCommands } from "./commands/use-actions";
import { DockContext } from "./context";
import { createDockHold } from "./hold/controller";
import { useDockHudRegistry } from "./hud/hud";
import { useDockOperationState } from "./operations/operations";
import { useOperationSurfaces } from "./operations/use-surfaces";
import { SurfaceResidencyContext } from "./residents/hooks";
import { BreadcrumbProvider } from "./routing/breadcrumbs";
import { createDockGuardRegistry } from "./routing/guards";
import { useDockRouteBridge, useDockRouteReset } from "./routing/use-bridge";
import { useDockContinuity } from "./routing/use-continuity";
import { SurfaceExtensionsProvider } from "./surface/context";
import { useSurfaceStack } from "./surface/runtime/use-stack";
import { createDockTabs } from "./tabs";
import type {
  DockActions,
  DockContextValue,
  DockProviderProps,
  DockRoutePolicy,
  DockState,
} from "./types";
import { createDockScheduler } from "./utils";

export function DockProvider({
  breadcrumbConfig = null,
  children,
  mediaAction = null,
  notFoundAction = null,
  scheduler = null,
}: DockProviderProps) {
  const pathname = usePathname();
  const { navigate, routeState, viewBridge } = useDockRouteBridge();
  const [tabs] = useState(createDockTabs);
  const { actions: expansionActions, expanded } = useDockExpansion();
  const { setExpanded } = expansionActions;
  const { activeOperation, operationActions, operationHud, operationState } =
    useDockOperationState(tabs);
  const {
    actions: hudActions,
    clearTransientHud,
    hudEntries,
    registeredHud,
    selectionModeState,
  } = useDockHudRegistry(pathname);

  const [searchQuery, setSearchQuery] = useState("");
  const [compact, setCompact] = useState(false);
  const [dockHeight, setRawDockHeight] = useState(0);
  const [dockRestHeight, setRawRestHeight] = useState(0);
  const [
    {
      clearPreparedRouteReset,
      prepareRouteReset,
      setDockHeight,
      takeRouteResetPolicy,
    },
  ] = useState(() =>
    createDockLocalActions(setRawDockHeight, setRawRestHeight),
  );

  const [runtimeScheduler] = useState(() => scheduler || createDockScheduler());
  const [guards] = useState(createDockGuardRegistry);

  const { actions: commandActions, contextActions: registeredActions } =
    useDockCommandRegistry();
  const contextActions = useActionCommands(registeredActions);
  const dockContinuity = useDockContinuity();
  const continuity = dockContinuity.actions;

  const {
    actions: surfaceActions,
    residency,
    residentSurfaces,
    surfaceParts,
  } = useSurfaceStack({
    scheduler: runtimeScheduler,
    setExpanded,
    setSearchQuery,
    tabs,
  });

  useOperationSurfaces(
    operationState.entries,
    surfaceActions.openSurface,
    operationActions.clear,
  );

  useEffect(() => {
    tabs.start();
    return tabs.stop;
  }, [tabs]);

  const handleRouteChange = () => {
    const routePolicy = takeRouteResetPolicy();

    if (
      routePolicy?.dismissSurfaces !== false &&
      !surfaceActions.minimizeSurface({ restoreFocus: false })
    )
      surfaceActions.closeAllSurfaces({
        success: false,
        cancelled: true,
        reason: "dock",
      });
    if (routePolicy?.clearTransientState !== false) clearTransientHud();
  };

  useDockRouteReset(pathname, handleRouteChange);

  const activeHud = operationHud || registeredHud;

  const isHudActive = Boolean(activeHud?.isActive);
  const { entries: continuityEntries } = dockContinuity;
  const operations = operationState.entries;
  const { activeItem, locationKey, pathname: routePathname } = routeState;
  const {
    surfaceLifecycle,
    surfacePhase,
    surfaceState: rawSurfaceState,
  } = surfaceParts;

  const [store] = useState(() =>
    createStore<DockState>({
      ...rawSurfaceState,
      activeOperation,
      contextActions,
      hud: activeHud,
      hudEntries: Object.values(hudEntries),
      isHudActive,
      compact,
      dockContinuity: continuityEntries,
      operations,
      residentSurfaces,
      selectionMode: selectionModeState,
      searchQuery,
      dockHeight,
      dockRestHeight,
      expanded,
      activeItem,
      locationKey,
      pathname: routePathname,
      surfaceLifecycle,
      surfacePhase,
    }),
  );
  useLayoutEffect(() => {
    const next: DockState = {
      ...rawSurfaceState,
      activeOperation,
      contextActions,
      hud: activeHud,
      hudEntries: Object.values(hudEntries),
      isHudActive,
      compact,
      dockContinuity: continuityEntries,
      operations,
      residentSurfaces,
      selectionMode: selectionModeState,
      searchQuery,
      dockHeight,
      dockRestHeight,
      expanded,
      activeItem,
      locationKey,
      pathname: routePathname,
      surfaceLifecycle,
      surfacePhase,
    };
    store.publish((current) =>
      isSameDockState(current, next) ? current : next,
    );
  }, [
    activeHud,
    activeItem,
    activeOperation,
    contextActions,
    continuityEntries,
    dockHeight,
    dockRestHeight,
    expanded,
    hudEntries,
    isHudActive,
    compact,
    locationKey,
    operations,
    rawSurfaceState,
    residentSurfaces,
    routePathname,
    searchQuery,
    selectionModeState,
    store,
    surfaceLifecycle,
    surfacePhase,
  ]);

  const [hold] = useState(() =>
    createDockHold({
      isBlocked: () => {
        const { expanded: isExpanded, isSurfaceOpen } = store.getSnapshot();
        return isExpanded || isSurfaceOpen;
      },
    }),
  );
  useEffect(() => hold.dispose, [hold]);

  const actionsValue: DockActions = useMemo(
    () => ({
      ...commandActions,
      ...expansionActions,
      ...hudActions,
      ...surfaceActions,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- createDockGuardRegistry builds clear as a closure over its own state and never uses this
      clearDockGuards: guards.clear,
      clearPreparedRouteReset,
      continuity,
      navigate,
      operations: operationActions,
      prepareRouteReset,
      // eslint-disable-next-line @typescript-eslint/unbound-method -- createDockGuardRegistry builds register as a closure over its own state and never uses this
      registerGuard: guards.register,
      setDockHeight,
      setCompact,
      setSearchQuery,
    }),
    [
      clearPreparedRouteReset,
      commandActions,
      continuity,
      expansionActions,
      guards,
      hudActions,
      navigate,
      operationActions,
      prepareRouteReset,
      setDockHeight,
      surfaceActions,
    ],
  );

  const dockContextValue = useMemo<DockContextValue>(
    () => ({
      actions: actionsValue,
      runtimeActions: { mediaAction, notFoundAction },
      runtimeScheduler,
      hold,
      store,
      guards,
      view: viewBridge,
    }),
    [
      actionsValue,
      guards,
      hold,
      mediaAction,
      notFoundAction,
      runtimeScheduler,
      store,
      viewBridge,
    ],
  );

  return (
    <DockContext value={dockContextValue}>
      <SurfaceResidencyContext value={residency}>
        <SurfaceExtensionsProvider>
          <BreadcrumbProvider config={breadcrumbConfig}>
            {children}
          </BreadcrumbProvider>
        </SurfaceExtensionsProvider>
      </SurfaceResidencyContext>
    </DockContext>
  );
}

function createExpansionActions(
  setExpandedState: Dispatch<SetStateAction<boolean>>,
) {
  return {
    collapse: () => setExpandedState(false),
    expand: () => setExpandedState(true),
    setExpanded: (nextValue: boolean | ((prev: boolean) => boolean)) =>
      setExpandedState((prev) =>
        Boolean(typeof nextValue === "function" ? nextValue(prev) : nextValue),
      ),
    toggle: () => setExpandedState((prev) => !prev),
  };
}

function useDockExpansion() {
  const [expanded, setExpandedState] = useState(false);
  const [actions] = useState(() => createExpansionActions(setExpandedState));

  return { actions, expanded };
}

function normalizeDockHeight(nextHeight: number): number {
  return Number.isFinite(Number(nextHeight))
    ? Math.max(0, Number(nextHeight))
    : 0;
}

function createDockLocalActions(
  setRawDockHeight: Dispatch<SetStateAction<number>>,
  setRawRestHeight: Dispatch<SetStateAction<number>>,
) {
  let dockHeight = 0;
  let pendingRouteResetPolicy: DockRoutePolicy | null = null;

  return {
    clearPreparedRouteReset: () => {
      pendingRouteResetPolicy = null;
    },
    prepareRouteReset: (routePolicy: DockRoutePolicy | null) => {
      pendingRouteResetPolicy = routePolicy || null;
    },
    setDockHeight: (nextHeight: number, isAtRest = true) => {
      const height = normalizeDockHeight(nextHeight);
      setRawRestHeight((current) =>
        isAtRest || current === 0 ? height : current,
      );
      if (dockHeight === height) return;
      dockHeight = height;
      setRawDockHeight(height);
    },
    takeRouteResetPolicy: () => {
      const routePolicy = pendingRouteResetPolicy;
      pendingRouteResetPolicy = null;
      return routePolicy;
    },
  };
}

function isSameDockState(current: DockState, next: DockState): boolean {
  return (Object.keys(next) as (keyof DockState)[]).every((key) => {
    const a = current[key];
    const b = next[key];
    if (Object.is(a, b)) return true;
    return (
      Array.isArray(a) &&
      Array.isArray(b) &&
      a.length === b.length &&
      a.every((item, index) => Object.is(item, b[index]))
    );
  });
}
