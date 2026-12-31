"use client";

export {
  ComponentError,
  ErrorBoundaryCore,
  GlobalError,
  ModuleError,
} from "./boundary";
export {
  DEFAULT_DEDUPE_WINDOW,
  ERROR_LISTENER_CONFIG,
  ERROR_MESSAGES,
  errorTheme,
  type ErrorThemeSlot,
  MAX_CONTEXT,
  MAX_FINGERPRINTS,
} from "./constants";
export { GlobalErrorListener } from "./listener";
export {
  createConsoleHandler,
  createSentryHandler,
  getErrorReporter,
} from "./reporter";
export type * from "./types";
export {
  createErrorContext,
  createReport,
  fingerprint,
  getBrowserEnvironment,
  getErrorMessage,
  getRuntimePath,
  getUserAgent,
  normalizeDedupeWindow,
  normalizeSampleRate,
  shouldIgnoreError,
} from "./utils";
