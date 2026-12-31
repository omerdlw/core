import { isValidElement, lazy, type ReactNode } from "react";

import { isPlainObject } from "@/foundation/utils";

import {
  DEFAULT_SURFACE_DESCRIPTION_MAX_LINES,
  DOCK_SURFACE_RENDER_MODE,
} from "../constants";
import type {
  DockComponentProps,
  NormalizedSurfaceDefinition,
  NormalizedSurfaceExtension,
  NormalizedSurfaceResident,
  OpenSurfaceOptions,
  SurfaceDescriptor,
} from "../types";
import {
  isValidComponentType,
  resolveComponentType,
  resolveRenderableContent,
} from "../utils";
import { isSurfaceDescriptor, normalizeSurfaceExtension } from "./utils";

const isNormalizedExtension = (
  extension: NormalizedSurfaceExtension | null,
): extension is NormalizedSurfaceExtension => extension !== null;

export function normalizeExtensions(
  raw: SurfaceDescriptor["extensions"],
): NormalizedSurfaceExtension[] {
  if (!raw) return [];
  return (Array.isArray(raw) ? raw : [raw])
    .map(normalizeSurfaceExtension)
    .filter(isNormalizedExtension);
}

function resolveDescriptor(input: unknown): SurfaceDescriptor | null {
  const isRenderableDescriptor =
    isSurfaceDescriptor(input) &&
    (isValidComponentType(input.component) ||
      typeof input.loader === "function" ||
      "content" in input ||
      "node" in input ||
      "element" in input);
  return isRenderableDescriptor ? input : null;
}

function resolveSurfaceComponent(
  input: unknown,
  descriptor: SurfaceDescriptor | null,
) {
  const rawComponent = resolveComponentType(
    descriptor?.component,
    descriptor ? null : input,
  );
  if (rawComponent != null) return rawComponent;
  if (typeof descriptor?.loader === "function") return lazy(descriptor.loader);
  return null;
}

function resolveSurfaceContent(
  input: unknown,
  descriptor: SurfaceDescriptor | null,
  component: unknown,
  allowPrimitiveContent: boolean,
) {
  const explicitContent = resolveRenderableContent(
    descriptor?.content,
    descriptor?.node,
    descriptor?.element,
  );
  const fallbackContent =
    !descriptor &&
    !component &&
    (isValidElement(input) || (allowPrimitiveContent && input != null))
      ? (input as ReactNode)
      : null;
  return explicitContent ?? fallbackContent;
}

function isMinimized(
  descriptor: SurfaceDescriptor | null,
  config: OpenSurfaceOptions,
): boolean {
  return Boolean(descriptor?.minimized ?? config?.minimized);
}

function resolveSurfaceResident(
  descriptor: SurfaceDescriptor | null,
  config: OpenSurfaceOptions,
): NormalizedSurfaceResident | null {
  const resident = descriptor?.resident ?? config?.resident;
  if (!resident && !isMinimized(descriptor, config)) return null;
  const options = typeof resident === "object" ? (resident ?? {}) : {};
  return {
    id: descriptor?.id ?? config?.id ?? null,
    key: options.key ?? null,
    label: options.label ?? null,
    shared: options.shared ?? true,
    undoLabel: options.undoLabel ?? null,
  };
}

function resolveSurfaceProps(
  descriptor: SurfaceDescriptor | null,
  config: OpenSurfaceOptions,
  directComponentInput: boolean,
): DockComponentProps {
  if (isPlainObject(descriptor?.props)) return descriptor.props;
  if (directComponentInput) return config;
  return {};
}

function resolveSurfaceHeader(
  descriptor: SurfaceDescriptor | null,
  config: OpenSurfaceOptions,
) {
  return {
    icon:
      descriptor?.icon ??
      descriptor?.header?.icon ??
      config?.icon ??
      config?.header?.icon ??
      null,
    title:
      descriptor?.title ??
      descriptor?.header?.title ??
      config?.title ??
      config?.header?.title ??
      null,
    description:
      descriptor?.description ??
      descriptor?.header?.description ??
      config?.description ??
      config?.header?.description ??
      null,
  };
}

function resolveSurfaceOptions(
  descriptor: SurfaceDescriptor | null,
  config: OpenSurfaceOptions,
  defaultShowAction: boolean | null,
) {
  return {
    action: descriptor?.action ?? config?.action ?? null,
    showAction:
      descriptor?.showAction ?? config?.showAction ?? defaultShowAction,
    dismissible: descriptor?.dismissible ?? config?.dismissible ?? true,
    onClose: descriptor?.onClose ?? config?.onClose ?? null,
    descriptionMaxLines:
      descriptor?.descriptionMaxLines ??
      config?.descriptionMaxLines ??
      DEFAULT_SURFACE_DESCRIPTION_MAX_LINES,
    trailing: descriptor?.trailing ?? config?.trailing ?? null,
    headerAction: descriptor?.headerAction ?? config?.headerAction ?? null,
    closeLabel: descriptor?.closeLabel ?? config?.closeLabel ?? null,
    width: descriptor?.width ?? config?.width ?? null,
    allowSwipeDismiss:
      descriptor?.allowSwipeDismiss ?? config?.allowSwipeDismiss ?? true,
    autoFocus: descriptor?.autoFocus ?? config?.autoFocus ?? true,
    skipActionDismiss:
      descriptor?.skipActionDismiss ?? config?.skipActionDismiss ?? true,
    syncWithUrl: descriptor?.syncWithUrl ?? config?.syncWithUrl ?? false,
    urlKey: descriptor?.urlKey ?? config?.urlKey ?? null,
    badge: descriptor?.badge ?? config?.badge ?? null,
    source: descriptor?.source ?? null,
    minimized: isMinimized(descriptor, config),
    resident: resolveSurfaceResident(descriptor, config),
    ...resolveSurfaceHeader(descriptor, config),
  };
}

export function normalizeSurfaceDefinition(
  input: unknown,
  config: OpenSurfaceOptions = {},
  {
    allowPrimitiveContent = false,
    defaultShowAction = false,
  }: {
    allowPrimitiveContent?: boolean;
    defaultShowAction?: boolean | null;
  } = {},
): NormalizedSurfaceDefinition | null {
  const descriptor = resolveDescriptor(input);
  const component = resolveSurfaceComponent(input, descriptor);
  const content = resolveSurfaceContent(
    input,
    descriptor,
    component,
    allowPrimitiveContent,
  );

  if (!component && content == null) return null;

  const directComponentInput = !descriptor && isValidComponentType(input);
  const extensions = normalizeExtensions(
    descriptor?.extensions ?? config?.extensions,
  );

  return {
    renderMode: component
      ? DOCK_SURFACE_RENDER_MODE.COMPONENT
      : DOCK_SURFACE_RENDER_MODE.NODE,
    component,
    content: component ? null : (content ?? (input as ReactNode)),
    props: component
      ? resolveSurfaceProps(descriptor, config, directComponentInput)
      : {},
    ...resolveSurfaceOptions(descriptor, config, defaultShowAction),
    extensions,
  };
}
