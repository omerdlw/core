import type { ComponentType } from "react";

import {
  DOCK_ATTENTION_KIND,
  DOCK_ATTENTION_PRIORITY,
  DOCK_ATTENTION_PRIORITY_OFFSET_MAX,
  DOCK_HUD_PRIORITY,
  DOCK_OPERATION_STATUS,
  GUARD_STATUS_TYPE,
} from "../constants";
import { hasOperationHud } from "../hud/model";
import { applyStatusOverlay } from "../status/model";
import { applySurfaceToDockItem } from "../surface/view-model";
import type {
  DockAttention,
  DockHudDescriptor,
  DockItem,
  DockOperation,
  DockScene,
  DockStatusDescriptor,
  SurfaceState,
  SurfaceViewModelOptions,
} from "../types";

function applyOpenSurface(
  item: DockItem,
  { activeSurfaceEntry, surfacePhase, surfaceStack }: SurfaceState,
  surfaceActions: SurfaceViewModelOptions,
): DockItem | null {
  return applySurfaceToDockItem(item, activeSurfaceEntry, {
    ...surfaceActions,
    surfacePhase,
    surfaceStack,
  });
}

function coverSurfaces(
  item: DockItem | null,
  surfaceItem: DockItem | null,
): DockItem | null {
  const coveredSurfaces = surfaceItem?.surfaceStackEntries;
  return item && coveredSurfaces ? { ...item, coveredSurfaces } : item;
}

export interface DockHoldCard {
  icon: string | null;
  isCarrying: boolean;
  text: string;
  title: string;
}

export function applyAttentionToItem(
  baseActiveItem: DockItem,
  attention: DockAttention,
  surfaceState: SurfaceState,
  statusState: DockStatusDescriptor | null,
  surfaceActions: SurfaceViewModelOptions,
): DockItem | null | undefined {
  switch (attention?.kind) {
    case DOCK_ATTENTION_KIND.SURFACE:
      return applyOpenSurface(baseActiveItem, surfaceState, surfaceActions);
    case DOCK_ATTENTION_KIND.HOLD: {
      const { icon, text, title } = attention.source as DockHoldCard;
      return {
        ...baseActiveItem,
        badge: null,
        description: text,
        icon: icon ?? baseActiveItem.icon,
        iconOverlay: null,
        isHold: true,
        isTransient: true,
        title,
      };
    }
    case DOCK_ATTENTION_KIND.STATUS:
      return statusState
        ? coverSurfaces(
            applyStatusOverlay(baseActiveItem, statusState),
            applyOpenSurface(baseActiveItem, surfaceState, surfaceActions),
          )
        : undefined;
    case DOCK_ATTENTION_KIND.HUD:
    case DOCK_ATTENTION_KIND.OPERATION:
      return baseActiveItem;
    default:
      return undefined;
  }
}

export interface ResolveActiveItemOptions {
  rawItems: DockItem[];
  dockItems: DockItem[];
  pathname: string;
  isNotFoundPage: boolean;
  surfaceState: SurfaceState;
  statusState: DockStatusDescriptor | null;
  hasMedia: boolean;
  toggleMedia: () => void;
  mediaAction: ComponentType | null;
  actionStackClass: string;
  surfaceActions: SurfaceViewModelOptions;
  attention: DockAttention;
  baseActiveItem?: DockItem | null;
}

function createAttentionCandidate(
  kind: string,
  source: unknown,
  priority: number,
): DockAttention {
  return { kind, priority, source };
}

function createOffsetAttentionCandidate(
  kind: string,
  source: { priority?: unknown },
  basePriority: number,
): DockAttention {
  return createAttentionCandidate(
    kind,
    source,
    basePriority + normalizeAttentionPriority(source.priority),
  );
}

function normalizeAttentionPriority(value: unknown): number {
  const priority = Number(value);
  if (!Number.isFinite(priority)) return DOCK_HUD_PRIORITY.DEFAULT;
  return Math.min(DOCK_ATTENTION_PRIORITY_OFFSET_MAX, Math.max(0, priority));
}

export function resolveDockAttention({
  hold = null,
  hud = null,
  operation = null,
  status = null,
  surface = null,
}: {
  hold?: DockHoldCard | null;
  hud?: DockHudDescriptor | null;
  operation?: DockOperation | null;
  status?: DockStatusDescriptor | null;
  surface?: SurfaceState | null;
} = {}): DockAttention {
  const candidates: (DockAttention | null)[] = [
    surface?.isSurfaceOpen
      ? createAttentionCandidate(
          DOCK_ATTENTION_KIND.SURFACE,
          surface,
          DOCK_ATTENTION_PRIORITY.SURFACE,
        )
      : null,
    hold
      ? createAttentionCandidate(
          DOCK_ATTENTION_KIND.HOLD,
          hold,
          hold.isCarrying
            ? DOCK_ATTENTION_PRIORITY.HOLD
            : DOCK_ATTENTION_PRIORITY.HOLD_NOTICE,
        )
      : null,
    status?.type === GUARD_STATUS_TYPE
      ? createAttentionCandidate(
          DOCK_ATTENTION_KIND.STATUS,
          status,
          DOCK_ATTENTION_PRIORITY.GUARD,
        )
      : null,
    status?.isOverlay
      ? createOffsetAttentionCandidate(
          DOCK_ATTENTION_KIND.STATUS,
          status,
          DOCK_ATTENTION_PRIORITY.STATUS_OVERLAY,
        )
      : null,
    operation?.status === DOCK_OPERATION_STATUS.PENDING &&
    hasOperationHud(operation)
      ? createOffsetAttentionCandidate(
          DOCK_ATTENTION_KIND.OPERATION,
          operation,
          DOCK_ATTENTION_PRIORITY.OPERATION,
        )
      : null,
    hud?.isActive
      ? createOffsetAttentionCandidate(
          DOCK_ATTENTION_KIND.HUD,
          hud,
          DOCK_ATTENTION_PRIORITY.HUD,
        )
      : null,
    status
      ? createOffsetAttentionCandidate(
          DOCK_ATTENTION_KIND.STATUS,
          status,
          DOCK_ATTENTION_PRIORITY.STATUS,
        )
      : null,
    createAttentionCandidate(
      DOCK_ATTENTION_KIND.ROUTE,
      null,
      DOCK_ATTENTION_PRIORITY.ROUTE,
    ),
  ];

  const validCandidates = candidates.filter(
    (c): c is DockAttention => c !== null,
  );

  return validCandidates.reduce((active, candidate) =>
    candidate.priority > active.priority ? candidate : active,
  );
}

function resolveSceneTopKind({
  isHudActive,
  isOverlayActive,
  isStatusActive,
  isSurfaceActive,
}: {
  isHudActive: boolean;
  isOverlayActive: boolean;
  isStatusActive: boolean;
  isSurfaceActive: boolean;
}): DockScene["topKind"] {
  if (isSurfaceActive) return "surface";
  if (isOverlayActive && isStatusActive) return "status-overlay";
  if (isStatusActive) return "status";
  if (isHudActive) return "hud";
  return "route";
}

function resolveSceneCompanion({
  expanded,
  hasBreadcrumbs,
  isOverlayActive,
}: {
  expanded: boolean;
  hasBreadcrumbs: boolean;
  isOverlayActive: boolean;
}): DockScene["companion"] {
  if (expanded && !isOverlayActive && hasBreadcrumbs) return "breadcrumbs";
  return null;
}

export function resolveDockScene({
  expanded = false,
  hasBreadcrumbs = false,
  isHudActive = false,
  isOverlayActive = false,
  isStatusActive = false,
  isSurfaceActive = false,
}: {
  expanded?: boolean;
  hasBreadcrumbs?: boolean;
  isHudActive?: boolean;
  isOverlayActive?: boolean;
  isStatusActive?: boolean;
  isSurfaceActive?: boolean;
} = {}): DockScene {
  const topKind = resolveSceneTopKind({
    isHudActive,
    isOverlayActive,
    isStatusActive,
    isSurfaceActive,
  });
  const companion = resolveSceneCompanion({
    expanded,
    hasBreadcrumbs,
    isOverlayActive,
  });

  return {
    companion,
    expanded,
    isCompanionVisible: companion !== null,
    topKind,
  };
}
