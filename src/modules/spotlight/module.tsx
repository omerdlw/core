"use client";

import { defineModule } from "@/core/kernel";

import { SpotlightContext, SpotlightProvider } from "./context";

export const spotlightModule = defineModule({
  id: "spotlight",
  context: SpotlightContext,
  Provider: SpotlightProvider,
  uses: ["action", "dock"],
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    spotlight: typeof spotlightModule;
  }
}
