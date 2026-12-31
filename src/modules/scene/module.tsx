import { defineModule } from "@/core/kernel";

export const sceneModule = defineModule({
  id: "scene",
  uses: ["navigation"],
});

declare module "@omerdlw/core/kernel" {
  interface CoreModules {
    scene: typeof sceneModule;
  }
}
