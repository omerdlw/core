"use client";

export { getOrCreateGlobalContext } from "@/react/context";
export { REGISTRY_SOURCES } from "./constants";
export { Compose, type ProviderEntry } from "./host/compose";
export { useModuleRegistration, useUserConfig } from "./host/hooks";
export { createModuleRegistryDefinitions, sortModules } from "./host/installed";
export {
  defineModule,
  definePeer,
  ModuleBoundary,
  ModuleHost,
  useIsModuleInstalled,
  useModule,
  useModuleState,
} from "./host/module";
export { PageControllerProvider, usePage, usePageController } from "./page";
export { applyRegistryConfig } from "./registry/apply";
export { createRegistryApplyContext } from "./registry/hooks";
export { createRegistryOperations } from "./registry/operations";
export {
  RegistryProvider,
  useRegistryEntries,
  useRegistryValue,
} from "./registry/provider";
export { createRegistryStore } from "./registry/store";
export * from "./types/registry";
export { hasOwnProperty } from "./utils";
