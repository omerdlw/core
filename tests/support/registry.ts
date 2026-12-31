import {
  createModuleRegistryDefinitions,
  createRegistryOperations,
  createRegistryStore as createStoreWith,
} from "../../src/core/kernel/index.ts";
import { controlsModule } from "../../src/modules/controls/module.tsx";
import { dockModule } from "../../src/modules/dock/module.tsx";
import { mediaModule } from "../../src/modules/media/module.tsx";

/** Stands for any module whose registry holds components by name. */
const modalModule = {
  id: "modal",
  page: {
    select: (config: any) => config.modal ?? null,
    entries: (slice: object) =>
      Object.entries(slice).map(([key, value]) => ({ key, value })),
  },
  registry: {
    cleanupDelayMs: 600,
    keyPolicy: "named",
    lifecycle: "immediate",
    valueKind: "component",
  },
};

/** Stands for any module that keeps one page-wide value. */
const backgroundModule = {
  id: "background",
  page: {
    select: (config: any) => config.background ?? null,
    entries: (slice: object) => [{ key: "page-background", value: slice }],
  },
  registry: {
    cleanupDelayMs: 600,
    keyPolicy: "singleton",
    lifecycle: "immediate",
    singletonKey: "page-background",
  },
};

/** Stands for any module keyed by route, with reserved keys of its own. */
const routeMenuModule = {
  id: "contextMenu",
  page: {
    select: (config: any) => config.contextMenu ?? null,
    entries: (slice: object, { pathname }: { pathname?: string }) => [
      { key: pathname || "current-page", value: slice },
    ],
  },
  registry: {
    cleanupDelayMs: 600,
    keyPolicy: "route",
    lifecycle: "immediate",
    reservedKeys: ["current-page", "*"],
  },
};

export const builtInModules = Object.freeze([
  backgroundModule,
  routeMenuModule,
  controlsModule,
  dockModule,
  mediaModule,
  modalModule,
]);

export const registryDefinitions = createModuleRegistryDefinitions(
  builtInModules as any,
);

export const registryOperations = createRegistryOperations(registryDefinitions);

export function createRegistryStore(initialEntries: any[] = []) {
  return createStoreWith(initialEntries, registryDefinitions);
}
