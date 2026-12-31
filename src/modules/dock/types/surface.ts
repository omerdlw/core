import type { ReactElement, ReactNode, Ref } from "react";

import type {
  DockComponent,
  DockComponentProps,
  DockSlotContent,
} from "./dock";
import type { DockIconSource } from "./media";

export type SurfaceResult = unknown;

export interface SurfaceHeaderConfig {
  description?: string;
  icon?: DockIconSource;
  title?: string;
}

export type SurfaceId = number;

export type SurfaceExtensionAlign = "left" | "center" | "right";

export interface SurfaceExtension {
  align?: SurfaceExtensionAlign | "start" | "end";
  className?: string;
  component?: DockComponent | null;
  content?: ReactNode;
  id?: string;
  key?: string;
  order?: number;
  props?: DockComponentProps;
  unstyled?: boolean;
}

export type SurfaceExtensionInput = SurfaceExtension | ReactElement;

export interface NormalizedSurfaceExtension {
  align: SurfaceExtensionAlign;
  className: string;
  component: DockComponent | null;
  content: ReactNode;
  id: string;
  order: number;
  props: DockComponentProps;
  unstyled: boolean;
}

export type SurfacePayloadKey =
  | "action"
  | "closeLabel"
  | "component"
  | "content"
  | "description"
  | "headerAction"
  | "icon"
  | "onClose"
  | "props"
  | "showAction"
  | "title"
  | "trailing";

export type SurfacePayload = Pick<
  NormalizedSurfaceDefinition,
  SurfacePayloadKey
>;

export interface SurfaceStackEntry extends Omit<
  NormalizedSurfaceDefinition,
  SurfacePayloadKey
> {
  id: SurfaceId;
  payloadId: string;
}

export type ResolvedSurfaceEntry = Partial<SurfacePayload> &
  SurfaceStackEntry & {
    residentLeaving?: boolean;
    residentPlace?: number | null;
  };

export type RenderableSurfaceEntry = Partial<NormalizedSurfaceDefinition> & {
  id?: SurfaceId | null;
  payloadId?: string;
};

export interface SurfaceState {
  activeSurfaceEntry: ResolvedSurfaceEntry | null;
  activeSurfaceId: SurfaceId | null;
  isSurfaceOpen: boolean;
  surfacePhase: string;
  surfaceStack: ResolvedSurfaceEntry[];
}

export interface SurfaceTransitionState {
  closingSurfaceIds: readonly SurfaceId[];
  phase: string;
  surfaceIds: readonly SurfaceId[];
  surfaceLifecycle: string;
}

export interface SurfaceTransitionEvent {
  skipActionDismiss?: boolean;
  surfaceId?: SurfaceId | null;
  type: string;
  value?: unknown;
}

export interface SurfaceTransitionEffect {
  delayMs?: number;
  event?: SurfaceTransitionEvent;
  label?: string;
  surfaceId?: SurfaceId;
  surfaceIds?: readonly SurfaceId[];
  type: string;
}

export interface SurfaceTransitionResult {
  effects: readonly SurfaceTransitionEffect[];
  state: SurfaceTransitionState;
}

export interface SurfaceLifecycleState {
  surfaceIds: SurfaceId[];
  surfaceLifecycle: string;
}

export interface DockItemSurfaceFields {
  allowSwipeDismiss?: boolean;
  autoFocus?: boolean;
  backLabel?: string | null;
  canGoBack?: boolean;
  closeAllSurfaces?: (() => void) | null;
  closeLabel?: string | null;
  closeSurface?: ((result?: SurfaceResult) => void) | null;
  coveredSurfaces?: DockItemSurfaceFields[];
  dismissible?: boolean;
  extensions?: NormalizedSurfaceExtension[];
  isSurface?: boolean;
  minimizeSurface?: (() => void) | null;
  onBack?: (() => void) | null;
  onClose?: ((result?: SurfaceResult) => void) | null;
  restingAction?: DockSlotContent | null;
  restingWidth?: number | string | null;
  surface?: SurfaceInput | null;
  surfaceBackLabel?: string | null;
  surfaceCloseLabel?: string | null;
  surfaceComponent?: DockComponent | null;
  surfaceContent?: ReactNode;
  surfaceDescription?: string | null;
  surfaceDescriptionMaxLines?: number;
  surfaceExtensions?: NormalizedSurfaceExtension[];
  surfaceHeaderAction?: DockSlotContent;
  surfaceIcon?: DockIconSource;
  surfaceId?: SurfaceId | null;
  surfacePhase?: string;
  surfaceProps?: DockComponentProps;
  surfaceStackEntries?: DockItemSurfaceFields[];
  surfaceTitle?: string | null;
  surfaceTrailing?: DockSlotContent;
  width?: number | string | null;
}

export interface DockSurfaceActions {
  closeAllSurfaces: (result?: SurfaceResult) => void;
  closeSurface: (result?: SurfaceResult, surfaceId?: SurfaceId | null) => void;
  discardSurface: (surfaceId: SurfaceId) => boolean;
  goBackSurface: () => void;
  keepSurface: (surfaceId: SurfaceId) => boolean;
  minimizeSurface: (options?: { restoreFocus?: boolean }) => boolean;
  moveSurface: (
    surfaceId: SurfaceId,
    side: DockResidentSide,
    index?: number,
  ) => boolean;
  openSurface: (
    definition: SurfaceInput,
    config?: OpenSurfaceOptions,
  ) => Promise<SurfaceResult>;
  restoreSurface: (surfaceId: SurfaceId) => boolean;
}

export type DockSurfaceSlot =
  | Record<string, unknown>
  | DockComponent
  | ((props: Record<string, unknown>) => unknown);

export interface SurfaceViewModelOptions extends Partial<
  Pick<
    DockSurfaceActions,
    "closeAllSurfaces" | "closeSurface" | "goBackSurface" | "minimizeSurface"
  >
> {
  surfaceStack?: ResolvedSurfaceEntry[];
  surfacePhase?: string;
}

export interface DockSurfaceShellProps {
  ref?: Ref<HTMLElement>;
  title?: string;
  onClose?: (() => void) | null;
  allowSwipeDismiss?: boolean;
  autoFocus?: boolean;
  className?: string;
  contentClassName?: string;
  children?: ReactNode;
  isActive?: boolean;
  surfaceId?: SurfaceId | null;
  surfaceWidth?: number | string | null;
}

export interface SurfaceUrlState {
  previousValue: string | null;
  value: string;
}

export interface DockSurfaceHistoryState {
  value: string;
}

export interface SurfaceDescriptor {
  action?: DockSlotContent;
  allowSwipeDismiss?: boolean;
  autoFocus?: boolean;
  badge?: ReactNode;
  closeLabel?: string | null;
  component?: DockComponent | null;
  loader?: () => Promise<{ default: DockComponent }>;
  content?: ReactNode;
  minimized?: boolean;
  description?: string | null;
  descriptionMaxLines?: number;
  dismissible?: boolean;
  element?: ReactNode;
  extensions?: SurfaceExtensionInput | SurfaceExtensionInput[];
  header?: SurfaceHeaderConfig;
  headerAction?: DockSlotContent;
  icon?: DockIconSource;
  id?: string | null;
  node?: ReactNode;
  onClose?: ((result?: SurfaceResult) => void) | null;
  props?: DockComponentProps;
  resident?: boolean | SurfaceResidentOptions | null;
  showAction?: boolean | null;
  skipActionDismiss?: boolean;
  source?: unknown;
  syncWithUrl?: boolean | string;
  title?: string | null;
  trailing?: DockSlotContent;
  urlKey?: string | null;
  width?: number | string | null;
}

export type SurfaceEntry = SurfaceDescriptor;

export type SurfaceEntryFactory = ((
  config?: DockComponentProps,
) => SurfaceDescriptor | null) & {
  id?: string | null;
  isSurfaceFactory?: boolean;
};

export type SurfaceInput =
  SurfaceDescriptor | SurfaceEntryFactory | DockComponent | ReactNode;

export type OpenSurfaceOptions = Partial<SurfaceDescriptor>;

export interface NormalizedSurfaceDefinition {
  action: DockSlotContent | null;
  allowSwipeDismiss: boolean;
  autoFocus: boolean;
  badge: ReactNode;
  closeLabel: string | null;
  component: DockComponent | null;
  content: ReactNode;
  description: string | null;
  descriptionMaxLines: number;
  dismissible: boolean;
  extensions: NormalizedSurfaceExtension[];
  headerAction: DockSlotContent | null;
  icon: DockIconSource;
  onClose: ((result?: SurfaceResult) => void) | null;
  props: DockComponentProps;
  renderMode: string;
  minimized: boolean;
  resident: NormalizedSurfaceResident | null;
  showAction: boolean | null;
  skipActionDismiss: boolean;
  source: unknown;
  syncWithUrl: boolean | string;
  title: string | null;
  trailing: DockSlotContent | null;
  urlKey: string | null;
  width: number | string | null;
}

type PropsResolver<P, T> = T | ((props: P) => T);

export interface SurfaceBuilderDefinition<
  P extends object = DockComponentProps,
> extends Omit<
  SurfaceDescriptor,
  "description" | "icon" | "props" | "resident" | "title"
> {
  defaultProps?: Partial<P>;
  description?: PropsResolver<P, string | null>;
  icon?: PropsResolver<P, DockIconSource>;
  resident?: PropsResolver<P, boolean | SurfaceResidentOptions | null>;
  title?: PropsResolver<P, string | null>;
  loader?: () => Promise<{ default: DockComponent }>;
}

export interface SurfaceBuilderFactory {
  (
    props?: DockComponentProps,
    overrides?: Partial<SurfaceDescriptor>,
  ): SurfaceDescriptor;
  component: DockComponent | null;
  id: string | null;
  isSurfaceFactory: true;
  open: (
    openSurfaceFn: (entry: SurfaceDescriptor) => Promise<SurfaceResult>,
    props?: DockComponentProps,
    overrides?: Partial<SurfaceDescriptor>,
  ) => Promise<SurfaceResult> | undefined;
}

type SurfaceArguments<P extends object> =
  Record<never, never> extends P
    ? [props?: P, overrides?: Partial<SurfaceDescriptor>]
    : [props: P, overrides?: Partial<SurfaceDescriptor>];

export interface BoundSurfaceFactory<P extends object = DockComponentProps> {
  (...args: SurfaceArguments<P>): SurfaceDescriptor;
  component: DockComponent | null;
  config: SurfaceBuilderDefinition<P>;
  id: string | null;
  isSurfaceFactory: true;
  open(
    openSurface: (entry: SurfaceDescriptor) => Promise<SurfaceResult>,
    ...args: SurfaceArguments<P>
  ): Promise<SurfaceResult>;
  use: () => SurfaceHandle;
}

export type SurfaceFactoryLike = ((...args: never[]) => SurfaceDescriptor) & {
  component?: DockComponent | null;
  id?: string | null;
  isSurfaceFactory?: boolean;
};

export type UseSurfaceInput = SurfaceFactoryLike | SurfaceDescriptor;

export type SurfaceOpenFn = (
  props?: DockComponentProps,
  overrides?: Partial<SurfaceDescriptor>,
) => Promise<SurfaceResult>;

export interface SurfaceHandleControls {
  close: (result?: SurfaceResult) => void;
  closeAll: (result?: SurfaceResult) => void;
  isOpen: boolean;
  surfaceStack: ResolvedSurfaceEntry[];
}

export type SurfaceHandle = [SurfaceOpenFn, SurfaceHandleControls] &
  SurfaceHandleControls & { open: SurfaceOpenFn };

export interface GeneralSurfaceHandle {
  closeAllSurfaces: DockSurfaceActions["closeAllSurfaces"];
  closeSurface: DockSurfaceActions["closeSurface"];
  openSurface: DockSurfaceActions["openSurface"];
  surfaceStack: ResolvedSurfaceEntry[];
}

export interface SurfaceResidentOptions {
  key?: string | null;
  label?: string | null;
  shared?: boolean;
  undoLabel?: string | null;
}

export interface NormalizedSurfaceResident {
  id: string | null;
  key: string | null;
  label: string | null;
  shared: boolean;
  undoLabel: string | null;
}

export type DockResidentSide = "left" | "right" | "top";
