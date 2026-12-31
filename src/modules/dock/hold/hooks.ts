"use client";

import { use, useEffect, useLayoutEffect, useMemo, useState } from "react";

import { shallowEqual } from "@/foundation/utils";
import { useRequiredContext, useStore } from "@/react/hooks";

import { DockContext } from "../context";
import type { DockHoldCard } from "../items/attention";
import type {
  DockHold,
  DockHoldable,
  DockHoldOptions,
  DockHoldThing,
} from "../types";
import { createDockHold, type DockHoldController } from "./controller";
import { bindHoldable } from "./gesture";
import { type DockHoldState, getHoldText } from "./state";

export function useDockHoldController(): DockHoldController {
  return useRequiredContext(DockContext, "useDockHold", "DockProvider").hold;
}

export function useDockHoldActions(options: DockHoldOptions): void {
  const hold = useDockHoldController();
  useLayoutEffect(() => hold.configure(options), [hold, options]);
  useEffect(() => () => hold.configure(null), [hold]);
}

export function useDockHold(): DockHold {
  const { hold, release, store } = useDockHoldController();
  const things = useStore(store, (state) => state.things);
  return useMemo(() => ({ hold, release, things }), [hold, release, things]);
}

const IDLE_HOLD = createDockHold({ isBlocked: () => true });

function selectCard(state: DockHoldState): DockHoldCard | null {
  const thing = state.carry?.thing ?? state.notice?.thing;
  const text = getHoldText(state);
  return thing && text !== null
    ? {
        icon: thing.picture ?? thing.icon ?? null,
        isCarrying: state.carry !== null,
        text,
        title: thing.title,
      }
    : null;
}

export function useDockHoldCard(): DockHoldCard | null {
  const hold = use(DockContext)?.hold ?? IDLE_HOLD;
  return useStore(hold.store, selectCard, shallowEqual);
}

export function useIsDockHoldCarrying(): boolean {
  const { store } = useDockHoldController();
  return useStore(
    store,
    ({ carry, pending }) => carry !== null || pending.length > 0,
  );
}

function createHoldable(hold: DockHoldController | null) {
  let element: HTMLElement | null = null;
  let handle: HTMLElement | null = null;
  let thing: DockHoldThing | null = null;
  let hasHandle = false;
  let unbind: (() => void) | null = null;

  const bind = () => {
    unbind?.();
    unbind = null;
    if (!hold || !element || !thing || (hasHandle && !handle)) return;
    unbind = bindHoldable(hold, element, handle, () => thing);
  };

  return {
    handleRef: (next: HTMLElement | null) => {
      hasHandle = true;
      handle = next;
      bind();
    },
    ref: (next: HTMLElement | null) => {
      element = next;
      bind();
    },
    setThing: (next: DockHoldThing | null) => {
      const isBound = thing !== null;
      thing = next;
      if (isBound !== (next !== null)) bind();
    },
  };
}

export function useDockHoldable(thing: DockHoldThing | null): DockHoldable {
  const hold = use(DockContext)?.hold ?? null;
  const [holdable] = useState(() => createHoldable(hold));
  useLayoutEffect(() => holdable.setThing(thing), [holdable, thing]);
  return holdable;
}
