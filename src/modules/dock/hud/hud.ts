"use client";

import {
  type Dispatch,
  type SetStateAction,
  useEffect,
  useLayoutEffect,
  useMemo,
  useRef,
  useState,
} from "react";

import { DEFAULT_HUD_ID, DOCK_HUD_PRIORITY } from "../constants";
import { useDockActions } from "../context";
import type {
  DefineHudOptions,
  DockComponentProps,
  DockHudDefinition,
  DockHudDescriptor,
  DockHudOverrides,
  DockHudTrigger,
  UseHudReturn,
} from "../types";
import { createHandlerBinder } from "../utils";
import {
  areHudDefinitionsEqual,
  areSelectionModeStatesEqual,
  bindHudHandlers,
  createHudDefinition,
  createSelectionModeState,
  type DockHudEntries,
  getActiveDockHud,
  keepHudEntries,
  removeHudEntries,
  upsertHudEntry,
} from "./model";

type HudOrigins = Map<string, string | null>;

export function useDockHud(descriptor: DockHudDescriptor) {
  const { setHud, clearHud } = useDockActions();
  return useDockHudLifecycle({ clearHud, descriptor, setHud });
}

type DescriptorFactory = (
  props?: DockComponentProps,
  overrides?: DockHudOverrides,
) => DockHudDescriptor;

function showHud(
  createDescriptor: DescriptorFactory,
  setHudFn: (descriptor: DockHudDescriptor) => void,
  props: DockComponentProps,
  overrides: DockHudOverrides,
) {
  const descriptor = createDescriptor(props, overrides);
  if (typeof setHudFn === "function") {
    setHudFn(descriptor);
  }
  return {
    dismiss: (clearHudFn: (id?: string) => void) => {
      if (typeof clearHudFn === "function") {
        clearHudFn(descriptor.id);
      }
    },
    id: descriptor.id,
    update: (nextProps: DockComponentProps = {}) => {
      if (typeof setHudFn === "function") {
        setHudFn(createDescriptor({ ...props, ...nextProps }, overrides));
      }
    },
  };
}

export function defineHud(
  definition: DefineHudOptions = {},
): DockHudDefinition {
  const {
    autoDismissMs = null,
    component = null,
    defaultProps = {},
    dismissOnEscape = true,
    dismissOnNavigate = true,
    id = DEFAULT_HUD_ID,
    priority = DOCK_HUD_PRIORITY.DEFAULT,
    ...extraConfig
  } = definition;

  const createDescriptor = (
    props: DockComponentProps = {},
    overrides: DockHudOverrides = {},
  ): DockHudDescriptor => {
    const mergedProps = { ...defaultProps, ...props };
    return {
      id: overrides.id ?? id,
      component,
      props: mergedProps,
      priority: overrides.priority ?? priority,
      autoDismissMs: overrides.autoDismissMs ?? autoDismissMs,
      dismissOnEscape: overrides.dismissOnEscape ?? dismissOnEscape,
      dismissOnNavigate: overrides.dismissOnNavigate ?? dismissOnNavigate,
      ...extraConfig,
      ...overrides,
    };
  };

  return Object.freeze({
    config: {
      autoDismissMs,
      component,
      defaultProps,
      dismissOnEscape,
      dismissOnNavigate,
      id,
      priority,
      ...extraConfig,
    },
    create: createDescriptor,
    hide: (clearHudFn: (id?: string) => void, targetId?: string) => {
      if (typeof clearHudFn === "function") {
        clearHudFn(targetId || id);
      }
    },
    id,
    show: (
      setHudFn: (descriptor: DockHudDescriptor) => void,
      props: DockComponentProps = {},
      overrides: DockHudOverrides = {},
    ) => showHud(createDescriptor, setHudFn, props, overrides),
    use: function useDefinedHud(
      props: DockComponentProps = {},
      overrides: DockHudOverrides = {},
    ) {
      const descriptor = createDescriptor(props, overrides);
      useDockHud(descriptor);
    },
    useTrigger: function useTriggerHud(this: DockHudDefinition) {
      return useHud(this) as DockHudTrigger;
    },
  });
}

export function useHud(hudDefinition: DockHudDefinition | null = null) {
  const { clearHud, setHud } = useDockActions();

  return useMemo((): UseHudReturn => {
    if (!hudDefinition) {
      return { clearHud, setHud };
    }

    const show = (
      props: DockComponentProps = {},
      overrides: DockHudOverrides = {},
    ) => {
      if (typeof hudDefinition.show === "function") {
        return hudDefinition.show(setHud, props, overrides);
      }
      return null;
    };

    const hide = (targetId?: string) => {
      if (typeof hudDefinition.hide === "function") {
        hudDefinition.hide(clearHud, targetId);
      } else {
        clearHud(targetId || hudDefinition.id);
      }
    };

    return {
      clear: clearHud,
      hide,
      show,
    };
  }, [clearHud, hudDefinition, setHud]);
}

function useDockHudLifecycle({
  clearHud,
  descriptor,
  setHud,
}: {
  clearHud: (id?: string) => void;
  descriptor: unknown;
  setHud: (descriptor: DockHudDescriptor) => void;
}) {
  const activeRef = useRef<string | null>(null);
  const previousRef = useRef<DockHudDescriptor | null>(null);
  const [bind] = useState(createHandlerBinder);

  useEffect(() => {
    const next = createHudDefinition(descriptor);
    if (!next?.isActive) {
      if (activeRef.current) clearHud(activeRef.current);
      activeRef.current = null;
      previousRef.current = null;
      return;
    }
    const definition = bindHudHandlers(next, bind);
    if (areHudDefinitionsEqual(previousRef.current, definition)) return;
    activeRef.current = definition.id;
    previousRef.current = definition;
    setHud(definition);
  }, [bind, clearHud, descriptor, setHud]);

  useEffect(
    () => () => {
      if (activeRef.current) clearHud(activeRef.current);
    },
    [clearHud],
  );
}

function createHudActions(
  setHudEntries: Dispatch<SetStateAction<DockHudEntries>>,
  setSelectionModeState: Dispatch<SetStateAction<DockHudDescriptor | null>>,
) {
  const origins: HudOrigins = new Map();
  let route: string | null = null;

  return {
    actions: {
      clearHud: (targetId?: string) => {
        setHudEntries((prev) => removeHudEntries(prev, targetId));
      },
      clearSelectionMode: () => setSelectionModeState(null),
      setHud: (descriptor: DockHudDescriptor) => {
        const definition = createHudDefinition(descriptor);
        if (!definition) return;
        origins.set(definition.id, route);
        setHudEntries((prev) => upsertHudEntry(prev, definition));
      },
      setSelectionMode: (
        config: Parameters<typeof createSelectionModeState>[0],
      ) => {
        setSelectionModeState((curr) => {
          const nextSelection = createSelectionModeState(config);
          return areSelectionModeStatesEqual(curr, nextSelection)
            ? curr
            : nextSelection;
        });
      },
    },
    clearTransientHud: () => {
      const current = route;
      const stays = ({ dismissOnNavigate, id }: DockHudDescriptor) =>
        dismissOnNavigate === false || origins.get(id) === current;
      setSelectionModeState((selection) =>
        selection?.dismissOnNavigate === false ? selection : null,
      );
      setHudEntries((entries) => keepHudEntries(entries, stays));
    },
    setRoute: (next: string | null) => {
      route = next;
    },
  };
}

export function useDockHudRegistry(pathname: string | null) {
  const [selectionModeState, setSelectionModeState] =
    useState<DockHudDescriptor | null>(null);
  const [hudEntries, setHudEntries] = useState<DockHudEntries>({});
  const [{ actions, clearTransientHud, setRoute }] = useState(() =>
    createHudActions(setHudEntries, setSelectionModeState),
  );
  useLayoutEffect(() => {
    setRoute(pathname);
  }, [pathname, setRoute]);

  const registeredHud = getActiveDockHud(hudEntries, selectionModeState);

  return {
    actions,
    clearTransientHud,
    hudEntries,
    registeredHud,
    selectionModeState,
  };
}
