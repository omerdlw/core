"use client";

import { defineModule } from "@/core/kernel";

import { ActionContext, ActionProvider } from "./context";
import { useActionShortcuts } from "./shortcuts";

export function ActionOverlay() {
  useActionShortcuts();
  return null;
}

export const actionModule = defineModule({
  id: "action",
  context: ActionContext,
  Provider: ActionProvider,
  Overlay: ActionOverlay,
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    action: typeof actionModule;
  }
}
