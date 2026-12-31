"use client";

export {
  CONTROL_SIDE_NAMES,
  CONTROLS_DOCK_ELEMENT_ID,
  CONTROLS_DOCK_GAP,
  CONTROLS_EDGE_INSET,
  controlsTheme,
} from "./constants";
export {
  hasContent,
  isControlSide,
  normalizePageControls,
  resolveControlsPairs,
  resolveSlot,
  validateControlEntry,
} from "./entries";
export {
  defineControls,
  useControls,
  useControlsLayout,
  useControlsRegistration,
} from "./hooks";
export {
  areLayoutsEqual,
  getControlsLayout,
  getDockElement,
  getDockStackElement,
  measureLayout,
} from "./layout";
export { controlsModule } from "./module";
export { Controls, ControlsSide } from "./overlay";
export type * from "./types";
