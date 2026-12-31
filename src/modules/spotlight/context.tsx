"use client";

import { type ReactNode, useState } from "react";

import { getOrCreateGlobalContext } from "@/core/kernel";

import { createSpotlight, type SpotlightController } from "./controller";

export const SpotlightContext =
  getOrCreateGlobalContext<SpotlightController | null>(
    "SpotlightContext",
    null,
  );

export function SpotlightProvider({ children }: { children?: ReactNode }) {
  const [controller] = useState(createSpotlight);
  return <SpotlightContext value={controller}>{children}</SpotlightContext>;
}
