"use client";

import { use, useEffect, useLayoutEffect, useRef } from "react";

import { useStore } from "@/react/hooks";

import { DEFAULT_SURFACES, INERT_ACTION_ACTIONS } from "./constants";
import { ActionContext, NOOP_ACTION_STORE } from "./context";
import { onSurface, signatureOf, toEntry } from "./state";
import type {
  Action,
  ActionActions,
  ActionConfig,
  ActionEntry,
  ActionRuntime,
  ActionSurface,
} from "./types";

const INERT_RUNTIME: ActionRuntime = Object.freeze({
  actions: INERT_ACTION_ACTIONS,
  store: NOOP_ACTION_STORE,
});

export function defineAction(config: ActionConfig): Action {
  const action: Action = Object.freeze({
    ...config,
    in: Object.freeze([...(config.in ?? DEFAULT_SURFACES)]),
    with: (overrides: Partial<ActionConfig>) =>
      defineAction({ ...config, ...overrides }),
  });
  return action;
}

type ActionInput = ActionConfig | null | undefined | false;

function sameEntries(
  left: readonly ActionEntry[],
  right: readonly ActionEntry[],
): boolean {
  return (
    left.length === right.length &&
    left.every((entry, index) => entry === right[index])
  );
}

function present(inputs: readonly ActionInput[]): ActionConfig[] {
  return inputs.filter((input): input is ActionConfig => Boolean(input));
}

export function useActionRuntime(): ActionRuntime {
  return use(ActionContext) ?? INERT_RUNTIME;
}

export function useActionActions(): ActionActions {
  return useActionRuntime().actions;
}

export function useActions(inputs: readonly ActionInput[]): void {
  const { actions } = useActionRuntime();
  const configs = present(inputs);
  const latest = useRef(configs);
  const signature = configs.map(signatureOf).join("\n");

  useLayoutEffect(() => {
    latest.current = configs;
  });

  useEffect(() => {
    const entries = latest.current.map((config) =>
      toEntry(
        () => latest.current.find((item) => item.id === config.id) ?? config,
      ),
    );
    return actions.register(entries);
  }, [actions, signature]);
}

export function useAction(input: ActionInput): void {
  useActions([input]);
}

export function useActionEntries(
  surface?: ActionSurface,
): readonly ActionEntry[] {
  const { store } = useActionRuntime();
  return useStore(
    store,
    (state) => (surface ? onSurface(state.entries, surface) : state.entries),
    sameEntries,
  );
}

export function useRunAction(): ActionActions["run"] {
  return useActionRuntime().actions.run;
}
