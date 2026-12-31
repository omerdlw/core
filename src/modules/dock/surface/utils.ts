import { isValidElement } from "react";

import { isPlainObject } from "@/foundation/utils";

import type {
  DockActions,
  DockComponentProps,
  NormalizedSurfaceExtension,
  SurfaceDescriptor,
  SurfaceExtension,
  SurfaceResult,
} from "../types";
import { isValidComponentType } from "../utils";

export interface SurfaceSource {
  isSurfaceFactory: true;
  open: (
    openSurface: DockActions["openSurface"],
    props?: DockComponentProps,
    overrides?: Partial<SurfaceDescriptor>,
  ) => Promise<SurfaceResult | undefined> | undefined;
}

export function isSurfaceDescriptor(
  value: unknown,
): value is SurfaceDescriptor {
  return (
    value != null &&
    typeof value === "object" &&
    !Array.isArray(value) &&
    !isValidElement(value)
  );
}

export function isSurfaceSource(value: unknown): value is SurfaceSource {
  const source = value as Partial<SurfaceSource> | null | undefined;
  return Boolean(source?.isSurfaceFactory && typeof source.open === "function");
}

let generatedExtensionId = 0;

function normalizeExtensionAlign(align: unknown): "left" | "right" | "center" {
  if (align === "right" || align === "end") return "right";
  if (align === "center") return "center";
  return "left";
}

function normalizeExtensionContent(content: unknown) {
  const isRenderable =
    isValidElement(content) ||
    (typeof content === "string" && content !== "") ||
    typeof content === "number";
  return isRenderable ? (content as SurfaceExtension["content"]) : null;
}

function nextExtensionId() {
  return `ext-${++generatedExtensionId}`;
}

export function normalizeSurfaceExtension(
  input: unknown,
): NormalizedSurfaceExtension | null {
  if (!input) return null;
  if (isValidElement(input)) {
    return {
      align: "left" as const,
      className: "",
      component: null,
      content: input,
      id: nextExtensionId(),
      order: 0,
      props: {},
      unstyled: false,
    };
  }
  if (typeof input !== "object") return null;
  const extension = input as SurfaceExtension;

  const component = isValidComponentType(extension.component)
    ? extension.component
    : null;
  const content = normalizeExtensionContent(extension.content);

  if (!component && content == null) return null;

  return {
    align: normalizeExtensionAlign(extension.align),
    className:
      typeof extension.className === "string" ? extension.className : "",
    component,
    content,
    id: String(extension.id || extension.key || nextExtensionId()),
    order: Number.isFinite(Number(extension.order))
      ? Number(extension.order)
      : 0,
    props: isPlainObject(extension.props) ? extension.props : {},
    unstyled: Boolean(extension.unstyled),
  };
}
