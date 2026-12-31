export { DockCardBanner } from "./card/banner";
export { DockCardHeader, DockDescription, DockTitle } from "./card/header";
export { DockIcon } from "./card/icon";
export {
  DockProgress,
  type DockProgressProps,
  type DockProgressStatus,
} from "./card/progress";
export { defineDockAction, useDockContextActions } from "./commands/registry";
export {
  DOCK_EVENTS,
  DOCK_HUD_PRIORITY,
  DOCK_HUD_RENDER_MODE,
  DOCK_HUD_VARIANT,
  dockTheme,
} from "./constants";
export {
  useDockActions,
  useDockHeight,
  useDockSelector,
  useDockState,
  useOptionalDockActions,
  useOptionalDockState,
} from "./context";
export { Dock } from "./dock";
export { useDockHold, useDockHoldable, useDockHoldActions } from "./hold/hooks";
export {
  useDockBanner,
  useDockConfig,
  useDockDimensions,
  useDockRegistration,
} from "./hooks";
export { defineHud, useDockHud, useHud } from "./hud/hud";
export { dockModule } from "./module";
export { useDockMotion } from "./motion";
export { DockProvider } from "./provider";
export {
  useIsSurfaceResident,
  useSurfaceAnnounce,
  useSurfaceResident,
  useSurfaceState,
} from "./residents/hooks";
export type { SurfaceAnnounceOptions } from "./residents/runtime/residency";
export { defineBreadcrumb } from "./routing/breadcrumbs";
export { createDockGuardRegistry, useDockGuard } from "./routing/guards";
export { ErrorActions, GuardActions } from "./status/actions";
export { createErrorStatus, createGuardStatus } from "./status/model";
export {
  useSurfaceAction,
  useSurfaceDimensions,
  useSurfaceHeader,
  useSurfaceId,
} from "./surface/context";
export {
  createInlineSurfaceEntry,
  createSurfaceEntryDefinition,
  defineSurface,
  useSurface,
} from "./surface/definition";
export {
  DockSurfaceAction,
  DockSurfaceExtension,
} from "./surface/extensions/extensions";
export { DockSurfaceHeaderButton } from "./surface/header-button";
export {
  lazySurface,
  type LazySurface,
  preloadOnIntent,
  useSurfacePreload,
} from "./surface/lazy";
export { isValidBannerUrl, useDockActionClass, useDockTheme } from "./theme";
export type * from "./types";
export { useDock } from "./use-dock";
