import { DEFAULT_SURFACE_DESCRIPTION_MAX_LINES } from "../constants";
import type {
  DockComponentProps,
  SurfaceBuilderDefinition,
  SurfaceDescriptor,
  UseSurfaceInput,
} from "../types";

export function resolveBuilderSettings(definition: SurfaceBuilderDefinition) {
  const {
    action = null,
    allowSwipeDismiss = true,
    autoFocus = true,
    badge = null,
    closeLabel = null,
    component = null,
    loader,
    defaultProps = {},
    description = null,
    descriptionMaxLines = DEFAULT_SURFACE_DESCRIPTION_MAX_LINES,
    dismissible = true,
    extensions = [],
    headerAction = null,
    icon = null,
    id = null,
    onClose = null,
    resident = null,
    showAction = null,
    syncWithUrl = false,
    title = null,
    trailing = null,
    urlKey = null,
    width = null,
    ...extraConfig
  } = definition;

  return {
    action,
    allowSwipeDismiss,
    autoFocus,
    badge,
    closeLabel,
    component,
    defaultProps,
    description,
    descriptionMaxLines,
    dismissible,
    extensions,
    extraConfig,
    headerAction,
    icon,
    id,
    loader,
    onClose,
    resident,
    showAction,
    syncWithUrl,
    title,
    trailing,
    urlKey,
    width,
  };
}

type BuilderSettings = ReturnType<typeof resolveBuilderSettings>;

export function buildBuilderDescriptor(
  settings: BuilderSettings,
  resolvedComponent: SurfaceDescriptor["component"],
  props: DockComponentProps,
  overrides: Partial<SurfaceDescriptor>,
): SurfaceDescriptor {
  const { defaultProps, description, icon, id, loader, title } = settings;
  const mergedProps = { ...defaultProps, ...props };

  return {
    id: overrides.id ?? id,
    component: overrides.component ?? resolvedComponent,
    loader: overrides.loader ?? loader,
    props: mergedProps,
    title: resolveFromProps(title, mergedProps),
    description: resolveFromProps(description, mergedProps),
    icon: resolveFromProps(icon, mergedProps),
    action: settings.action,
    allowSwipeDismiss: settings.allowSwipeDismiss,
    autoFocus: settings.autoFocus,
    badge: settings.badge,
    closeLabel: settings.closeLabel,
    descriptionMaxLines: settings.descriptionMaxLines,
    dismissible: settings.dismissible,
    extensions: settings.extensions,
    headerAction: settings.headerAction,
    onClose: settings.onClose,
    resident: resolveFromProps(settings.resident, mergedProps),
    showAction: settings.showAction,
    syncWithUrl: settings.syncWithUrl,
    trailing: settings.trailing,
    urlKey: settings.urlKey,
    width: settings.width,
    ...settings.extraConfig,
    ...overrides,
  };
}

export function isSurfaceFrom(
  { component, source }: Pick<SurfaceDescriptor, "component" | "source">,
  surfaceDefinition: UseSurfaceInput,
): boolean {
  const isFunction = typeof surfaceDefinition === "function";
  if (source && isFunction && surfaceDefinition.isSurfaceFactory)
    return source === surfaceDefinition;
  const target =
    surfaceDefinition.component ?? (isFunction ? surfaceDefinition : null);
  return target !== null && component === target;
}

export function createSurfaceOpenEntry(
  surfaceDefinition: UseSurfaceInput,
  props: DockComponentProps | undefined,
  overrides: Partial<SurfaceDescriptor> | undefined,
): SurfaceDescriptor {
  if (typeof surfaceDefinition === "function")
    return (
      surfaceDefinition as (
        props?: DockComponentProps,
        overrides?: Partial<SurfaceDescriptor>,
      ) => SurfaceDescriptor
    )(props, overrides);
  return {
    ...surfaceDefinition,
    props: { ...(surfaceDefinition.props || {}), ...props },
    ...overrides,
  };
}

export function resolveFromProps<T>(
  value: T | ((props: DockComponentProps) => T),
  props: DockComponentProps,
): T {
  return typeof value === "function"
    ? (value as (props: DockComponentProps) => T)(props)
    : value;
}
