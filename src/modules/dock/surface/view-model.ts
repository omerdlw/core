import {
  DEFAULT_SURFACE_DESCRIPTION_MAX_LINES,
  DOCK_SURFACE_PHASE,
} from "../constants";
import type {
  DockItem,
  RenderableSurfaceEntry,
  SurfaceDescriptor,
  SurfaceResult,
  SurfaceViewModelOptions,
} from "../types";

function resolveSurfaceAction(
  item: Pick<DockItem, "action"> | null,
  surfaceEntry: Pick<SurfaceDescriptor, "action" | "showAction"> | null,
) {
  if (surfaceEntry?.action != null) return surfaceEntry.action;
  if (surfaceEntry?.showAction === true) return item?.action ?? null;
  if (surfaceEntry?.showAction === false) return null;
  return item?.action ?? null;
}

function createSurfaceHandlers(
  surfaceEntry: RenderableSurfaceEntry,
  surfaceId: RenderableSurfaceEntry["id"] | null,
  canGoBack: boolean,
  {
    closeSurface,
    closeAllSurfaces,
    goBackSurface,
    minimizeSurface,
  }: SurfaceViewModelOptions,
  isResident: boolean,
) {
  return {
    closeAllSurfaces:
      typeof closeAllSurfaces === "function" ? closeAllSurfaces : null,
    closeSurface:
      typeof closeSurface === "function"
        ? (res: SurfaceResult = null) => closeSurface(res, surfaceId)
        : (res: SurfaceResult = null) => surfaceEntry?.onClose?.(res),
    minimizeSurface:
      isResident && typeof minimizeSurface === "function"
        ? () => {
            if (!minimizeSurface()) closeAllSurfaces?.();
          }
        : null,
    onBack: canGoBack
      ? () => {
          if (typeof goBackSurface === "function") goBackSurface();
          else if (typeof closeSurface === "function")
            closeSurface(null, surfaceId);
        }
      : null,
  };
}

function createSurfacePresentation(
  entry: RenderableSurfaceEntry | null,
  stack: (RenderableSurfaceEntry | null)[],
  options: SurfaceViewModelOptions,
) {
  const { surfacePhase = DOCK_SURFACE_PHASE.OPEN } = options;
  const surfaceEntry = entry;
  const surfaceComponent = surfaceEntry?.component ?? null;
  const surfaceContent = surfaceEntry?.content ?? null;
  if (!surfaceEntry || (!surfaceComponent && !surfaceContent)) return null;

  const surfaceId = surfaceEntry.id ?? null;
  const canGoBack = stack.length > 1;

  return {
    allowSwipeDismiss: surfaceEntry.allowSwipeDismiss !== false,
    autoFocus: surfaceEntry.autoFocus !== false,
    badge: surfaceEntry.badge ?? null,
    canGoBack,
    ...createSurfaceHandlers(
      surfaceEntry,
      surfaceId,
      canGoBack,
      options,
      Boolean((stack[0] ?? entry)?.resident),
    ),
    dismissible: surfaceEntry.dismissible !== false,
    surfaceCloseLabel: surfaceEntry.closeLabel ?? null,
    surfaceComponent,
    surfaceContent,
    surfaceDescription: surfaceEntry.description ?? null,
    surfaceDescriptionMaxLines:
      surfaceEntry.descriptionMaxLines ?? DEFAULT_SURFACE_DESCRIPTION_MAX_LINES,
    surfaceHeaderAction: surfaceEntry.headerAction ?? null,
    surfaceIcon: surfaceEntry.icon ?? null,
    surfaceId,
    surfaceProps: surfaceEntry.props || {},
    surfacePhase,
    surfaceTitle: surfaceEntry.title ?? null,
    surfaceTrailing: surfaceEntry.trailing ?? null,
    surfaceExtensions: surfaceEntry.extensions || [],
    extensions: surfaceEntry.extensions || [],
    width: surfaceEntry.width ?? null,
  };
}

export function createResidentPresentations(
  residents: readonly RenderableSurfaceEntry[],
  options: SurfaceViewModelOptions,
) {
  return residents
    .map((entry) => createSurfacePresentation(entry, [entry], options))
    .filter((entry) => entry !== null);
}

function resolveSurfaceViewModel(
  rawSurfaceEntry: RenderableSurfaceEntry | null,
  options: SurfaceViewModelOptions = {},
) {
  const { surfaceStack = [], surfacePhase = DOCK_SURFACE_PHASE.OPEN } = options;

  const stackEntries = surfaceStack.length ? surfaceStack : [rawSurfaceEntry];
  const surfaceStackEntries = stackEntries
    .map((entry, idx) =>
      createSurfacePresentation(entry, stackEntries.slice(0, idx + 1), options),
    )
    .filter((entry) => entry !== null);
  const activeSurface =
    surfaceStackEntries[surfaceStackEntries.length - 1] || null;

  if (!activeSurface) return null;

  return Object.freeze({
    activeSurface,
    rawEntry: rawSurfaceEntry,
    surfacePhase,
    surfaceStackEntries,
  });
}

export function applySurfaceToDockItem(
  item: DockItem | null,
  rawSurfaceEntry: RenderableSurfaceEntry | null,
  options: SurfaceViewModelOptions = {},
): DockItem | null {
  if (!item) return item;
  const viewModel = resolveSurfaceViewModel(rawSurfaceEntry, options);
  if (!viewModel) return item;

  const { activeSurface, rawEntry, surfacePhase, surfaceStackEntries } =
    viewModel;

  return Object.freeze({
    ...item,
    isSurface: true,
    isOverlay: true,
    ...activeSurface,
    restingAction: item.action ?? null,
    restingWidth: item.width ?? null,
    surfacePhase,
    actions: null,
    action: resolveSurfaceAction(item, rawEntry),
    surfaceStackEntries,
    surfaceExtensions:
      activeSurface.surfaceExtensions || activeSurface.extensions || [],
    extensions: activeSurface.extensions || [],
  });
}
