"use client";

import { useEffect } from "react";

let open = 0;

export function isOverlayOpen(): boolean {
  return open > 0;
}

export function useOverlay(active: boolean): void {
  useEffect(() => {
    if (!active) return;
    open += 1;
    return () => {
      setTimeout(() => {
        open -= 1;
      }, 0);
    };
  }, [active]);
}
