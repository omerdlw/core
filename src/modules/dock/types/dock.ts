import type { ComponentType, ReactNode, SyntheticEvent } from "react";

import type { RegistryMetadata } from "@/core/kernel";
import type { createScheduler, ExternalStore } from "@/foundation/utils";

import type { DockHoldController } from "../hold/controller";
import type { DockHudDescriptor } from "./hud";
import type {
  DockBannerSource,
  DockIconOverlayConfig,
  DockIconSource,
} from "./media";
import type {
  BreadcrumbConfig,
  BreadcrumbOverride,
  DockContinuityEntry,
  DockGuardConfirmation,
  DockGuardRegistry,
  DockItemRouteFields,
  DockPageGuard,
  DockRouteActions,
  DockRouteSnapshot,
} from "./routing";
import type {
  DockItemSurfaceFields,
  DockSurfaceActions,
  DockSurfaceSlot,
  ResolvedSurfaceEntry,
} from "./surface";
import type { DockStatusTheme, DockVisualStyleInput } from "./theme";

// eslint-disable-next-line @typescript-eslint/no-explicit-any -- dock components accept arbitrary component props
export type DockComponent = ComponentType<any>;

export type DockComponentProps = Record<string, unknown>;

export type DockEventHandler = {
  bivarianceHack(event?: SyntheticEvent): void;
}["bivarianceHack"];

export type DockSlotContent = ReactNode | DockComponent;

export interface DockState {
  activeItem: DockItem | null;
  activeOperation: DockOperation | null;
  activeSurfaceEntry: ResolvedSurfaceEntry | null;
  activeSurfaceId: number | null;
  contextActions: DockActionDescriptor[];
  dockContinuity: DockContinuityEntry[];
  dockHeight: number;
  dockRestHeight: number;
  expanded: boolean;
  hud: DockHudDescriptor | null;
  compact: boolean;
  hudEntries: DockHudDescriptor[];
  isHudActive: boolean;
  isSurfaceOpen: boolean;
  locationKey: string;
  operations: DockOperation[];
  pathname: string;
  residentSurfaces: ResolvedSurfaceEntry[];
  searchQuery: string;
  selectionMode: DockHudDescriptor | null;
  surfaceLifecycle: string;
  surfacePhase: string;
  surfaceStack: ResolvedSurfaceEntry[];
}

export interface DockInternalActions {
  setIsHovered: (hovered: boolean) => void;
  cancelActiveTransaction: (reason?: string) => void;
  cancelDock: (reason?: string) => void;
  clearBreadcrumbOverride: (path: string) => void;
  completeDock: (path: string) => void;
  openGuardConfirmation: (config: DockGuardConfirmation) => void;
  registerBreadcrumbOverride: (
    path: string,
    config: BreadcrumbOverride,
  ) => void;
}

export interface DockUiActions {
  clearHud: (id?: string) => void;
  operations: DockOperationActions;
  registerContextAction: (action: Partial<DockActionDescriptor>) => void;
  setContextActions: (actions: DockActionDescriptor[]) => void;
  setExpanded: (expanded: boolean) => void;
  setCompact: (compact: boolean) => void;
  setHud: (descriptor: DockHudDescriptor) => void;
  setDockHeight: (height: number, isAtRest?: boolean) => void;
  setSearchQuery: (query: string) => void;
  unregisterContextAction: (key: string) => void;
}

export interface DockActions
  extends DockRouteActions, DockSurfaceActions, DockUiActions {}

export interface DockDimensions {
  baseHeight: number;
  cardWidth: number;
  hudHeight: number;
  dockHeight: number;
  stackWidth: number;
}

export interface DockProviderProps {
  breadcrumbConfig?: BreadcrumbConfig | null;
  children?: ReactNode;
  mediaAction?: ComponentType | null;
  notFoundAction?: ComponentType | null;
  scheduler?: DockScheduler | null;
}

export interface DockContextValue {
  actions: DockActions;
  runtimeActions: {
    mediaAction: ComponentType | null;
    notFoundAction: ComponentType | null;
  };
  runtimeScheduler: DockScheduler;
  hold: DockHoldController;
  store: ExternalStore<DockState>;
  view: DockViewBridge;
  guards: DockGuardRegistry;
}

export interface DockViewBridge {
  publishRoute: (snapshot: DockRouteSnapshot) => void;
  setNavigator: (navigate: DockActions["navigate"] | null) => void;
}

export type DockPageCardFields = Omit<DockItemPresentationFields, "actions"> &
  Pick<
    DockItemRouteFields,
    | "dockPolicy"
    | "keepWhenDescendant"
    | "name"
    | "path"
    | "prefetchDisabled"
    | "stackOrder"
    | "targetPath"
  > &
  Pick<DockItemRuntimeFields, "isLoading" | "isOverlay" | "isTransient"> &
  Pick<DockItemSurfaceFields, "dismissible">;

export interface DockPageConfig extends DockPageCardFields {
  actions?: Partial<DockActionDescriptor>[];
  breadcrumbs?: unknown[];
  guard?: DockPageGuard;
  registry?: RegistryMetadata;
  surfaces?: Record<string, DockSurfaceSlot>;
}

export type DockPageApi = DockActions & {
  set: (dock: DockPageConfig) => void;
  surface: (
    surface: DockSurfaceSlot | string,
    props?: Record<string, unknown>,
  ) => unknown;
};

export interface ContainerHeightOptions {
  cardContentHeight?: number | string | null;
  fitContent?: boolean;
  isHud?: boolean;
  padding?: number | null;
}

export interface UseDockHeightControllerOptions {
  contentKey?: unknown;
  fitContent?: boolean;
  isHud?: boolean;
  padding?: number | null;
  heightVar?: string | false;
  setDockHeight: (height: number, isAtRest?: boolean) => void;
  surfacePhase?: string;
}

export type DockScheduler = ReturnType<typeof createScheduler>;

export type DockScheduledTaskId = ReturnType<DockScheduler["schedule"]>;

export interface DockBadgeState {
  color?: string;
  value?: string | number | null;
  visible: boolean;
}

export interface DockItemPresentationFields {
  action?: DockSlotContent;
  actions?: DockSlotContent;
  badge?: ReactNode;
  banner?: DockBannerSource;
  bannerOpacity?: number | null;
  bannerPosition?: string | null;
  bannerRepeat?: string | null;
  bannerSize?: string | null;
  bannerUrl?: string | null;
  className?: string;
  component?: DockComponent | null;
  content?: ReactNode;
  description?: string | null;
  headerAction?: DockSlotContent;
  icon?: DockIconSource;
  iconOverlay?: DockIconOverlayConfig | null;
  props?: DockComponentProps;
  style?: DockVisualStyleInput | null;
  title?: string | null;
  width?: number | string | null;
}

export interface DockItemRuntimeFields {
  disabled?: boolean;
  isAnchoredToBottom?: boolean;
  isDataSource?: boolean;
  isExpanded?: boolean;
  isHold?: boolean;
  isHud?: boolean;
  isInactive?: boolean;
  isLoading?: boolean;
  isMasked?: boolean;
  isNotFound?: boolean;
  isOverlay?: boolean;
  isRoutePending?: boolean;
  isSelected?: boolean;
  isTransient?: boolean;
  isStatus?: boolean;
  mediaAction?: boolean;
}

export interface DockItem
  extends
    DockItemRouteFields,
    DockItemPresentationFields,
    DockItemSurfaceFields,
    DockItemRuntimeFields {}

export interface DockScene {
  companion: "breadcrumbs" | null;
  expanded: boolean;
  isCompanionVisible: boolean;
  topKind: "surface" | "status-overlay" | "status" | "hud" | "route";
}

export interface DockAttention {
  kind: string;
  priority: number;
  source?: unknown;
}

export interface DockActionDescriptor {
  badge?: string | number | null;
  className?: string | null;
  disabled?: boolean;
  icon?: DockIconSource;
  key?: string;
  label?: string | null;
  onClick?: DockEventHandler | null;
  order?: number;
  tone?: string | null;
  tooltip?: string | null;
  visible?: boolean;
}

export type DockActionOverrides =
  Partial<DockActionDescriptor> | DockEventHandler;

export interface DockActionDefinition {
  bind: (overrides?: DockActionOverrides) => DockActionDescriptor;
  config: DockActionDescriptor;
  create: (overrides?: DockActionOverrides) => DockActionDescriptor;
  id: string;
  key: string;
  use: (overrides?: DockActionOverrides) => void;
}

export interface DefineDockActionOptions {
  badge?: string | number | null;
  className?: string | null;
  disabled?: boolean;
  icon?: DockIconSource;
  key?: string;
  onClick?: DockEventHandler | null;
  order?: number;
  tone?: string | null;
  tooltip?: string | null;
  visible?: boolean;
  [key: string]: unknown;
}

export type DockOperationHud = DockHudDescriptor | DockComponent | ReactNode;

export interface DockOperationLabels {
  cancel: string;
  dismiss: string;
  done: string;
  failed: string;
  retry: string;
}

export interface DockOperationJob {
  id: string;
  signal: AbortSignal;
  update: (patch: Partial<DockOperationInput>) => boolean;
}

export interface DockOperationInput {
  cancellable?: boolean;
  description?: string | null;
  hud?: DockOperationHud;
  icon?: DockIconSource;
  id?: string | number;
  label?: string;
  labels?: Partial<DockOperationLabels> | null;
  metadata?: Record<string, unknown> | null;
  onCancel?: ((result?: unknown) => unknown) | null;
  onRetry?: (() => unknown) | null;
  priority?: number;
  progress?: number | null;
  shared?: boolean;
  startedAt?: number;
}

export interface DockOperation {
  cancellable: boolean;
  description: string | null;
  endedAt?: number;
  hud: DockOperationHud;
  icon: DockIconSource;
  id: string;
  label: string;
  labels: DockOperationLabels;
  metadata: Record<string, unknown>;
  onCancel: ((result?: unknown) => unknown) | null;
  onRetry: (() => unknown) | null;
  priority: number;
  progress: number | null;
  result?: unknown;
  shared: boolean;
  startedAt: number;
  status: string;
  tab: string | null;
}

export interface DockOperationState {
  entries: DockOperation[];
}

export interface DockOperationAction {
  endedAt?: number;
  id?: string | number | null;
  maxEntries?: number;
  operation?: DockOperation | null;
  operations?: DockOperation[];
  patch?: Partial<DockOperationInput>;
  result?: unknown;
  tab?: string;
  type: string;
}

export interface DockOperationActions {
  cancel: (id: string | number, result?: unknown) => boolean;
  clear: (id?: string | number | null) => void;
  complete: (id: string | number, result?: unknown) => boolean;
  fail: (id: string | number, error?: unknown) => boolean;
  retry: (id: string | number) => boolean;
  run: <T>(
    input: DockOperationInput,
    job: (context: DockOperationJob) => Promise<T> | T,
  ) => Promise<T | null>;
  start: (input?: DockOperationInput) => DockOperation | null;
  update: (id: string | number, patch?: Partial<DockOperationInput>) => boolean;
}

export interface DockStatusDescriptor {
  action?: DockSlotContent;
  actions?: DockSlotContent;
  description: string;
  flow?: string | null;
  hideScroll?: boolean;
  icon?: DockIconSource;
  isOverlay: boolean;
  path?: string;
  priority?: number | null;
  style?: DockStatusTheme;
  title: string;
  type: string;
}

export interface LastKnownAccount {
  avatarUrl?: string | null;
  displayName?: string | null;
  email?: string | null;
  id?: string | null;
  username?: string | null;
}

export interface ScheduleStatusClearOptions {
  clearWhen?: string[];
  duration?: number;
}

export interface QueuedApiError {
  message?: string;
  retry?: () => void;
  status?: number;
}

export interface PersistedOverlayStatus {
  description?: string;
  expiresAt?: number;
  flow?: string | null;
  icon?: string | null;
  priority?: number | null;
  title?: string;
  type?: string;
}

export interface ErrorActionsProps {
  className?: string;
  onRefresh?: () => void;
  onRetry?: () => void;
  refreshLabel?: string;
  refreshText?: string;
  retryLabel?: string;
  retryText?: string;
}

export interface GuardActionsProps {
  cancelLabel?: string;
  cancelText?: string;
  className?: string;
  confirmLabel?: string;
  confirmText?: string;
  onCancel?: () => void;
  onConfirm?: () => void;
}

export type StatusState = DockStatusDescriptor | null;
