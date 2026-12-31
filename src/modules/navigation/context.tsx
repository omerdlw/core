"use client";

import { type ReactNode, useEffect, useLayoutEffect, useState } from "react";

import { getOrCreateGlobalContext } from "@/core/kernel";
import type {
  NavigationActions,
  NavigationResult,
  NavigationRouter,
  NavigationRuntime,
  NavigationState,
} from "@/core/navigator";
import { createNavigator } from "@/core/navigator";
import { getNavigationSettings } from "@/core/navigator";
import { createNavigationState } from "@/core/navigator";
import { readWindowLocation } from "@/core/navigator";
import { createStore } from "@/foundation/utils";
import { usePathname, useRouter } from "@/react/router";

import { watchHistory, watchIntent } from "./listeners";

export const NavigationContext =
  getOrCreateGlobalContext<NavigationRuntime | null>("NavigationContext", null);

const noop = () => {};
const NOT_HANDLED: NavigationResult = Object.freeze({ ok: false, trip: null });

export const INERT_NAVIGATION_ACTIONS: NavigationActions = Object.freeze({
  arrival: () => null,
  arrive: noop,
  cancel: () => false,
  depart: () => null,
  hold: () => noop,
  holdsHistory: () => false,
  navigate: () => Promise.resolve(NOT_HANDLED),
  onIntent: () => noop,
  prefetch: () => false,
  provide: () => noop,
  setRouter: noop,
});

export const NOOP_NAVIGATION_STORE = createStore<NavigationState>(
  createNavigationState(),
);

interface NavigationProviderProps {
  children?: ReactNode;
}

export function NavigationProvider({ children }: NavigationProviderProps) {
  const router: NavigationRouter = useRouter();
  const pathname = usePathname();
  const [{ navigator, runtime }] = useState(() => {
    const created = createNavigator({ router });
    const value: NavigationRuntime = {
      actions: created,
      store: created.store,
    };
    return { navigator: created, runtime: value };
  });

  useLayoutEffect(() => {
    navigator.setRouter(router);
  }, [navigator, router]);

  useEffect(() => {
    navigator.arrive(readWindowLocation() ?? pathname);
  }, [navigator, pathname]);

  useEffect(() => watchHistory(navigator), [navigator]);
  useEffect(() => watchIntent(navigator, getNavigationSettings), [navigator]);
  useEffect(() => () => navigator.dispose(), [navigator]);

  return <NavigationContext value={runtime}>{children}</NavigationContext>;
}
