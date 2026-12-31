"use client";

import { defineModule } from "@/core/kernel";
import type { NavigationTrip } from "@/core/navigator";

import { NavigationContext, NavigationProvider } from "./context";

export const navigationModule = defineModule({
  id: "navigation",
  context: NavigationContext,
  Provider: NavigationProvider,
});

interface NavigationEventPayload {
  from: string;
  source: string;
  timestamp: number;
  to: string;
  trip: NavigationTrip;
  type: string;
  [key: string]: unknown;
}

declare module "@omerdlw/core/events" {
  interface FrameworkEventMap {
    NAVIGATION_START: NavigationEventPayload;
    NAVIGATION_COMMIT: NavigationEventPayload;
    NAVIGATION_END: NavigationEventPayload;
  }
}

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    navigation: typeof navigationModule;
  }
}
