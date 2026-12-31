import { isNotFoundItem } from "../items/build";
import { getItemKey } from "../items/pipeline";
import type {
  DockHudDescriptor,
  DockItem,
  DockItemSurfaceFields,
} from "../types";

export const DOCK_SCENE_KIND = Object.freeze({
  COMPACT: "compact",
  HUD: "hud",
  LOADING: "loading",
  ROUTE: "route",
  STATUS: "status",
  SURFACE: "surface",
} as const);

export type DockSceneKind =
  (typeof DOCK_SCENE_KIND)[keyof typeof DOCK_SCENE_KIND];

export interface DockSceneLayer {
  key: string;
  kind: DockSceneKind;
  isActive: boolean;
  isResident?: boolean;
  surface: DockItemSurfaceFields | null;
}

export interface DockSceneBackCard {
  key: string;
  item: DockItem;
  position: number;
}

export interface DockScene {
  layers: DockSceneLayer[];
  activeKey: string;
  activeKind: DockSceneKind;
  surfaceDepth: number;
  surfaceHud: DockHudDescriptor | null;
  isInteractive: boolean;
  backCards: DockSceneBackCard[];
  fitsContent: boolean;
}

export interface DockSceneInput {
  activeItem: DockItem | null | undefined;
  dockItems: readonly DockItem[];
  expanded: boolean;
  hud: DockHudDescriptor | null | undefined;
  isCompact: boolean;
  isHudActive: boolean;
  residents?: readonly DockItemSurfaceFields[];
  stackDepth?: number;
}

const FALLBACK = "active";

function surfaceKey(surface: { surfaceId?: string | number | null }): string {
  return `surface:${String(surface.surfaceId ?? FALLBACK)}`;
}

function singleLayer(key: string, kind: DockSceneKind): DockSceneLayer[] {
  return [{ isActive: true, key, kind, surface: null }];
}

function surfaceLayers(item: DockItem): DockSceneLayer[] {
  const entries = item.surfaceStackEntries?.length
    ? item.surfaceStackEntries
    : [item];
  return entries.map((surface) => ({
    isActive: surface.surfaceId === item.surfaceId,
    key: surfaceKey(surface),
    kind: DOCK_SCENE_KIND.SURFACE,
    surface,
  }));
}

function coveredLayers({ coveredSurfaces = [] }: DockItem): DockSceneLayer[] {
  return coveredSurfaces.map((surface) => ({
    isActive: false,
    key: surfaceKey(surface),
    kind: DOCK_SCENE_KIND.SURFACE,
    surface,
  }));
}

function residentLayers(
  residents: readonly DockItemSurfaceFields[] = [],
): DockSceneLayer[] {
  return residents.map((surface) => ({
    isActive: false,
    isResident: true,
    key: surfaceKey(surface),
    kind: DOCK_SCENE_KIND.SURFACE,
    surface,
  }));
}

function statusKey(item: DockItem): string {
  return `status:${item.type ?? ""}:${item.title ?? item.name ?? FALLBACK}`;
}

function routeKey(item: DockItem | null | undefined): string {
  return `route:${item?.path || item?.name || FALLBACK}`;
}

function resolveLayers({
  activeItem,
  hud,
  isCompact,
  isHudActive,
}: DockSceneInput): DockSceneLayer[] {
  if (isCompact)
    return singleLayer(
      `compact:${activeItem?.path || FALLBACK}`,
      DOCK_SCENE_KIND.COMPACT,
    );
  if (activeItem?.isSurface) return surfaceLayers(activeItem);
  if (isHudActive)
    return singleLayer(`hud:${hud?.id || FALLBACK}`, DOCK_SCENE_KIND.HUD);
  if (activeItem && (activeItem.isStatus || isNotFoundItem(activeItem)))
    return [
      ...coveredLayers(activeItem),
      ...singleLayer(statusKey(activeItem), DOCK_SCENE_KIND.STATUS),
    ];
  if (activeItem?.isLoading)
    return singleLayer("loading", DOCK_SCENE_KIND.LOADING);
  return singleLayer(routeKey(activeItem), DOCK_SCENE_KIND.ROUTE);
}

function resolveBackCards(
  input: DockSceneInput,
  kind: DockSceneKind,
): DockSceneBackCard[] {
  // A surface keeps the stack closed behind it, whatever the dock was before.
  const expanded = input.expanded && kind !== DOCK_SCENE_KIND.SURFACE;
  if (!expanded && kind === DOCK_SCENE_KIND.COMPACT) return [];
  const end = expanded ? input.dockItems.length : (input.stackDepth ?? 1);
  return input.dockItems.slice(1, end).map((item, index) => ({
    item,
    key: getItemKey(item, index + 1),
    position: index + 1,
  }));
}

export function deriveDockScene(input: DockSceneInput): DockScene {
  const layers = resolveLayers(input);
  const active = layers.find((layer) => layer.isActive) ?? layers.at(-1)!;
  const isSurface = active.kind === DOCK_SCENE_KIND.SURFACE;
  return {
    activeKey: active.key,
    activeKind: active.kind,
    backCards: resolveBackCards(input, active.kind),
    fitsContent: isSurface || active.kind === DOCK_SCENE_KIND.COMPACT,
    isInteractive:
      active.kind !== DOCK_SCENE_KIND.STATUS && !input.activeItem?.isOverlay,
    layers: [...layers, ...residentLayers(input.residents)],
    surfaceDepth: isSurface || layers.length > 1 ? layers.length : 0,
    surfaceHud: isSurface && input.hud?.isActive ? input.hud : null,
  };
}

export function getSceneDirection(
  previous: Pick<DockScene, "surfaceDepth"> | null,
  next: Pick<DockScene, "surfaceDepth">,
): number {
  if (!previous) return 0;
  if (next.surfaceDepth > previous.surfaceDepth) return 1;
  if (next.surfaceDepth < previous.surfaceDepth) return -1;
  return 0;
}
