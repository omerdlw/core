import { ambientModule } from "./ambient/module";
import { controlsModule } from "./controls/module";
import { dockModule } from "./dock/module";
import { mediaModule } from "./media/module";
import { navigationModule } from "./navigation/module";

export const defaultModules = Object.freeze([
  ambientModule,
  navigationModule,
  dockModule,
  controlsModule,
  mediaModule,
] as const);
