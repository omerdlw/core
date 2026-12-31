"use client";

import { lazy, useMemo } from "react";

import { useDockActions, useDockSelector } from "../context";
import type {
  BoundSurfaceFactory,
  DockComponentProps,
  GeneralSurfaceHandle,
  NormalizedSurfaceDefinition,
  OpenSurfaceOptions,
  SurfaceBuilderDefinition,
  SurfaceBuilderFactory,
  SurfaceDescriptor,
  SurfaceHandle,
  SurfaceInput,
  SurfaceOpenFn,
  SurfaceResult,
  UseSurfaceInput,
} from "../types";
import {
  buildBuilderDescriptor,
  createSurfaceOpenEntry,
  isSurfaceFrom,
  resolveBuilderSettings,
} from "./builder";
import { normalizeSurfaceDefinition } from "./normalize";
import { registerSurfaceRestorer } from "./restorers";
import { EMPTY_SURFACE_STACK } from "./runtime/records";

export function createSurfaceEntryDefinition(
  input: SurfaceInput | unknown,
  config: OpenSurfaceOptions = {},
): NormalizedSurfaceDefinition | null {
  return normalizeSurfaceDefinition(input, config);
}

export function createSurfaceBuilder(
  definition: SurfaceBuilderDefinition = {},
): SurfaceBuilderFactory {
  const settings = resolveBuilderSettings(definition);
  const { component, id, loader } = settings;

  const resolvedComponent =
    component ?? (typeof loader === "function" ? lazy(loader) : null);

  const createEntry = function surfaceEntryFactory(
    props: DockComponentProps = {},
    overrides: Partial<SurfaceDescriptor> = {},
  ): SurfaceDescriptor {
    return {
      ...buildBuilderDescriptor(settings, resolvedComponent, props, overrides),
      source: surfaceEntryFactory,
    };
  };

  const surfaceEntryFactory: SurfaceBuilderFactory = Object.assign(
    createEntry,
    {
      component: resolvedComponent,
      id,
      isSurfaceFactory: true as const,
      open: (
        openSurfaceFn: (entry: SurfaceDescriptor) => Promise<SurfaceResult>,
        props: DockComponentProps = {},
        overrides: Partial<SurfaceDescriptor> = {},
      ) => {
        if (typeof openSurfaceFn === "function") {
          return openSurfaceFn(createEntry(props, overrides));
        }
      },
    },
  );

  return surfaceEntryFactory;
}

export function createInlineSurfaceEntry(
  surface: SurfaceInput | unknown,
): NormalizedSurfaceDefinition | null {
  return normalizeSurfaceDefinition(
    surface,
    {},
    { allowPrimitiveContent: true, defaultShowAction: null },
  );
}

export function useSurface(
  surfaceDefinition?: UseSurfaceInput | null,
): SurfaceHandle | GeneralSurfaceHandle {
  const { closeAllSurfaces, closeSurface, openSurface } = useDockActions();
  const rawSurfaceStack: GeneralSurfaceHandle["surfaceStack"] = useDockSelector(
    (s) => s.surfaceStack,
  );
  const surfaceStack = rawSurfaceStack || EMPTY_SURFACE_STACK;

  const specificSurface = useMemo((): SurfaceHandle | null => {
    if (!surfaceDefinition) return null;

    const matchingEntry =
      surfaceStack.find((entry) => isSurfaceFrom(entry, surfaceDefinition)) ??
      null;
    const isThisSurfaceOpen = Boolean(matchingEntry);

    const open: SurfaceOpenFn = (props, overrides) => {
      return openSurface(
        createSurfaceOpenEntry(surfaceDefinition, props, overrides),
      );
    };

    const close = (res?: SurfaceResult) =>
      closeSurface(res, matchingEntry?.id ?? null);
    const result = [
      open,
      {
        close,
        closeAll: closeAllSurfaces,
        isOpen: isThisSurfaceOpen,
        surfaceStack,
      },
    ] as SurfaceHandle;
    result.open = open;
    result.close = close;
    result.closeAll = closeAllSurfaces;
    result.isOpen = isThisSurfaceOpen;
    result.surfaceStack = surfaceStack;
    return result;
  }, [
    closeAllSurfaces,
    closeSurface,
    openSurface,
    surfaceDefinition,
    surfaceStack,
  ]);

  const generalSurface = useMemo(
    (): GeneralSurfaceHandle => ({
      closeAllSurfaces,
      closeSurface,
      openSurface,
      surfaceStack,
    }),
    [closeAllSurfaces, closeSurface, openSurface, surfaceStack],
  );

  return surfaceDefinition ? specificSurface! : generalSurface;
}

export function defineSurface<P extends object = DockComponentProps>(
  definition: SurfaceBuilderDefinition<P> = {},
): BoundSurfaceFactory<P> {
  const config = definition as SurfaceBuilderDefinition;
  const factory = createSurfaceBuilder(config) as BoundSurfaceFactory;
  factory.config = config;
  factory.use = function useDefinedSurface() {
    return useSurface(factory) as SurfaceHandle;
  };
  if (factory.id && definition.resident) {
    registerSurfaceRestorer(factory.id, (openSurface, props) =>
      factory.open(openSurface, props),
    );
  }
  return factory as unknown as BoundSurfaceFactory<P>;
}

export function createSurfaceError(
  code: string,
  message: string,
): Error & { code: string } {
  const error = new Error(message) as Error & { code: string };
  error.code = code;
  return error;
}
