import type { DockActions, DockComponentProps, SurfaceResult } from "../types";

export type SurfaceRestorer = (
  openSurface: DockActions["openSurface"],
  props: DockComponentProps,
) => Promise<SurfaceResult | undefined> | undefined;

const restorers = new Map<string, SurfaceRestorer>();
const listeners = new Set<() => void>();

export function registerSurfaceRestorer(
  id: string,
  restorer: SurfaceRestorer,
): void {
  const isNew = !restorers.has(id);
  restorers.set(id, restorer);
  if (isNew) for (const listener of [...listeners]) listener();
}

export function getSurfaceRestorer(id: string): SurfaceRestorer | null {
  return restorers.get(id) ?? null;
}

export function subscribeSurfaceRestorers(listener: () => void): () => void {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}
