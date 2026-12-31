"use client";

import {
  type Dispatch,
  type ReactNode,
  type SetStateAction,
  use,
  useCallback,
  useEffect,
  useLayoutEffect,
  useState,
} from "react";

import { getOrCreateGlobalContext } from "@/core/kernel";

import { useDockSelector } from "../context";
import { SurfaceExtensionsContext, useSurfaceId } from "../surface/context";
import type { SurfaceDiscard } from "../surface/runtime/records";
import type { SurfaceId } from "../types";
import type {
  SurfaceAnnounceOptions,
  SurfaceResidency,
} from "./runtime/residency";

export const SurfaceResidencyContext =
  getOrCreateGlobalContext<SurfaceResidency | null>(
    "SurfaceResidencyContext",
    null,
  );

function useResidency() {
  const residency = use(SurfaceResidencyContext);
  const surfaceId = useSurfaceId() as SurfaceId;
  return { residency, surfaceId };
}

export function useSurfaceResident(
  content: ReactNode,
  {
    discard = true,
    when = true,
  }: { discard?: SurfaceDiscard; when?: boolean } = {},
) {
  const store = use(SurfaceExtensionsContext)?.residents ?? null;
  const { residency, surfaceId } = useResidency();
  useEffect(() => {
    store?.setAction(surfaceId, content);
  }, [store, surfaceId, content]);
  useEffect(() => () => store?.removeAction(surfaceId), [store, surfaceId]);
  useLayoutEffect(() => {
    residency?.setStays(surfaceId, when);
  }, [residency, surfaceId, when]);
  useLayoutEffect(() => {
    residency?.setDiscard(surfaceId, discard);
  }, [discard, residency, surfaceId]);
}

export function useIsSurfaceResident(): boolean {
  const surfaceId = useSurfaceId();
  return useDockSelector((state) =>
    state.residentSurfaces.some(({ id }) => id === surfaceId),
  );
}

export function useSurfaceAnnounce() {
  const { residency, surfaceId } = useResidency();
  return useCallback(
    (message: string, options?: SurfaceAnnounceOptions): boolean =>
      residency?.announce(surfaceId, message, options) ?? false,
    [residency, surfaceId],
  );
}

export function useSurfaceState<T>(
  key: string,
  initial: T | (() => T),
): [T, Dispatch<SetStateAction<T>>] {
  const { residency, surfaceId } = useResidency();
  const [value, setValue] = useState<T>(() => {
    const kept = residency?.readState(surfaceId, key);
    if (kept) return kept.value as T;
    return typeof initial === "function" ? (initial as () => T)() : initial;
  });
  useLayoutEffect(() => {
    residency?.writeState(surfaceId, key, value);
  }, [key, residency, surfaceId, value]);
  useLayoutEffect(
    () =>
      residency?.subscribeState(surfaceId, key, (next) =>
        setValue(() => next as T),
      ),
    [key, residency, surfaceId],
  );
  return [value, setValue];
}

export function SurfaceReady() {
  const { residency, surfaceId } = useResidency();
  useEffect(() => {
    residency?.markReady(surfaceId);
  }, [residency, surfaceId]);
  return null;
}
