"use client";

import {
  type Dispatch,
  useCallback,
  useEffect,
  useLayoutEffect,
  useMemo,
  useReducer,
  useRef,
  useState,
} from "react";

import { isPlainObject, report } from "@/foundation/utils";

import {
  DOCK_OPERATION_EVENTS,
  DOCK_OPERATION_MAX_ENTRIES,
  DOCK_OPERATION_STATUS,
} from "../constants";
import { createDockOperationHud, hasOperationHud } from "../hud/model";
import type { DockTabs } from "../tabs";
import type {
  DockOperation,
  DockOperationAction,
  DockOperationActions,
  DockOperationInput,
  DockOperationJob,
  DockOperationLabels,
  DockOperationState,
} from "../types";

const STATUSES: readonly string[] = Object.values(DOCK_OPERATION_STATUS);
const DEFAULT_OPERATION_LABEL = "Working";
const DEFAULT_OPERATION_LABELS: DockOperationLabels = Object.freeze({
  cancel: "Cancel",
  dismiss: "Dismiss",
  done: "Done",
  failed: "Something went wrong",
  retry: "Retry",
});
const REPORT_LABEL = "Dock operation";

const getSharedId = (tab: string, id: string) => `${tab}/${id}`;

const getOwnOperationId = ({ id, tab }: DockOperation): string =>
  tab ? id.slice(tab.length + 1) : id;

function describeOperation(operation: DockOperation) {
  const { icon, id, label, labels, priority, progress, startedAt, status } =
    operation;
  return {
    canRetry: operation.onRetry !== null,
    cancellable: operation.cancellable,
    description: operation.description,
    icon: typeof icon === "string" ? icon : null,
    id,
    label,
    labels,
    priority,
    progress,
    startedAt,
    status,
  };
}

type SharedOperation = ReturnType<typeof describeOperation>;

const isSharedOperation = (value: unknown): value is SharedOperation =>
  isPlainObject(value) &&
  typeof value.id === "string" &&
  typeof value.label === "string" &&
  typeof value.startedAt === "number" &&
  isPlainObject(value.labels) &&
  STATUSES.includes(String(value.status));

function receiveOperation(
  tab: string,
  { canRetry, id, labels, ...operation }: SharedOperation,
): DockOperation {
  return {
    ...operation,
    hud: null,
    id: getSharedId(tab, id),
    labels: labels satisfies DockOperationLabels,
    metadata: {},
    onCancel: null,
    onRetry: canRetry ? () => null : null,
    shared: false,
    tab,
  };
}

function useSharedOperations(
  operations: readonly DockOperation[],
  dispatch: Dispatch<DockOperationAction>,
  actions: DockOperationActions,
  tabs: DockTabs,
): void {
  const own = useRef<SharedOperation[]>([]);
  const sent = useRef("[]");

  useEffect(
    () =>
      tabs.listen((message, from) => {
        const receive = (received: DockOperation[]) =>
          dispatch({
            operations: received,
            tab: from,
            type: DOCK_OPERATION_EVENTS.RECEIVE,
          });
        if (message.type === "bye") receive([]);
        if (message.type === "operations")
          receive(
            message.operations
              .filter(isSharedOperation)
              .map((operation) => receiveOperation(from, operation)),
          );
        if (message.type === "hello" && own.current.length > 0)
          postOperations(tabs, own.current);
        if (message.type === "operation-command" && message.tab === tabs.id)
          actions[message.command](message.id);
      }),
    [actions, dispatch, tabs],
  );

  useEffect(() => {
    own.current = operations
      .filter(({ hud, shared }) => hud == null && shared)
      .map(describeOperation);
    const next = JSON.stringify(own.current);
    if (next === sent.current) return;
    sent.current = next;
    postOperations(tabs, own.current);
  }, [operations, tabs]);
}

function postOperations(tabs: DockTabs, operations: SharedOperation[]): void {
  void tabs
    .keepAlive()
    .then(() => tabs.post({ operations, type: "operations" }));
}

export function createDockOperationState(): DockOperationState {
  return { entries: [] };
}

function normalizeOperationId(id: unknown): string {
  return typeof id === "string" || typeof id === "number" ? String(id) : "";
}

function trimmedTextOrNull(value: unknown): string | null {
  return typeof value === "string" && value.trim() ? value.trim() : null;
}

function normalizeOperationMetadata(
  metadata: unknown,
): Record<string, unknown> {
  return metadata && typeof metadata === "object" && !Array.isArray(metadata)
    ? { ...metadata }
    : {};
}

function normalizeOperationProgress(progress: unknown): number | null {
  const numericProgress = Number(progress);
  return Number.isFinite(numericProgress)
    ? Math.min(1, Math.max(0, numericProgress))
    : null;
}

export function createDockOperation({
  cancellable = true,
  description = null,
  hud = null,
  id,
  icon = null,
  label = DEFAULT_OPERATION_LABEL,
  labels = null,
  metadata = null,
  onCancel = null,
  onRetry = null,
  priority = 0,
  progress = null,
  shared = true,
  startedAt = Date.now(),
}: DockOperationInput = {}): DockOperation | null {
  const normalizedId = normalizeOperationId(id);
  if (!normalizedId) return null;

  const numericPriority = Number(priority);

  return {
    cancellable: Boolean(cancellable),
    description: trimmedTextOrNull(description),
    hud,
    id: normalizedId,
    icon: icon ?? null,
    label: trimmedTextOrNull(label) ?? DEFAULT_OPERATION_LABEL,
    labels: { ...DEFAULT_OPERATION_LABELS, ...labels },
    metadata: normalizeOperationMetadata(metadata),
    priority: Number.isFinite(numericPriority) ? numericPriority : 0,
    progress: normalizeOperationProgress(progress),
    startedAt: Number.isFinite(Number(startedAt))
      ? Number(startedAt)
      : Date.now(),
    shared: Boolean(shared),
    status: DOCK_OPERATION_STATUS.PENDING,
    tab: null,
    onCancel: typeof onCancel === "function" ? onCancel : null,
    onRetry: typeof onRetry === "function" ? onRetry : null,
  };
}

function settleDockOperation(
  operation: DockOperation,
  status: string,
  action: DockOperationAction,
): DockOperation {
  return {
    ...operation,
    endedAt: action.endedAt ?? Date.now(),
    result: action.result ?? null,
    status,
  };
}

function clearDockOperations(
  currentState: DockOperationState,
  id: DockOperationAction["id"],
): DockOperationState {
  if (id == null) {
    return currentState.entries.length
      ? createDockOperationState()
      : currentState;
  }

  const entries = currentState.entries.filter(
    (entry) => entry.id !== String(id),
  );
  return entries.length === currentState.entries.length
    ? currentState
    : { entries };
}

function startDockOperation(
  currentState: DockOperationState,
  action: DockOperationAction,
): DockOperationState {
  const operation = action.operation;
  if (!operation?.id) return currentState;

  const maxEntries = Math.max(
    1,
    Number(action.maxEntries) || DOCK_OPERATION_MAX_ENTRIES,
  );
  const filteredEntries = currentState.entries.filter(
    (entry) => entry.id !== operation.id,
  );

  filteredEntries.push(operation);
  if (filteredEntries.length > maxEntries) {
    filteredEntries.splice(0, filteredEntries.length - maxEntries);
  }

  return { entries: filteredEntries };
}

function updateDockOperation(
  currentState: DockOperationState,
  operation: DockOperation,
  action: DockOperationAction,
): DockOperationState {
  if (operation.status !== DOCK_OPERATION_STATUS.PENDING) return currentState;

  const updatedOperation = createDockOperation({
    ...operation,
    ...action.patch,
  });
  if (!updatedOperation) return currentState;

  return {
    entries: currentState.entries.map((entry) =>
      entry.id === operation.id
        ? { ...updatedOperation, startedAt: operation.startedAt }
        : entry,
    ),
  };
}

function retryDockOperation(operation: DockOperation): DockOperation {
  return {
    ...operation,
    endedAt: undefined,
    progress: operation.progress === null ? null : 0,
    result: null,
    status: DOCK_OPERATION_STATUS.PENDING,
  };
}

function resolveSettledStatus(actionType: string | undefined): string | null {
  if (actionType === DOCK_OPERATION_EVENTS.COMPLETE) {
    return DOCK_OPERATION_STATUS.COMPLETED;
  }
  if (actionType === DOCK_OPERATION_EVENTS.CANCEL) {
    return DOCK_OPERATION_STATUS.CANCELLED;
  }
  if (actionType === DOCK_OPERATION_EVENTS.FAIL) {
    return DOCK_OPERATION_STATUS.FAILED;
  }
  return null;
}

function receiveDockOperations(
  currentState: DockOperationState,
  { operations = [], tab }: DockOperationAction,
): DockOperationState {
  const known = new Set(
    currentState.entries
      .filter((entry) => entry.tab === tab)
      .map(({ id }) => id),
  );
  const received = operations.filter(
    ({ id, status }) =>
      known.has(id) ||
      status === DOCK_OPERATION_STATUS.PENDING ||
      status === DOCK_OPERATION_STATUS.FAILED,
  );
  if (known.size + received.length === 0) return currentState;
  return {
    entries: [
      ...currentState.entries.filter((entry) => entry.tab !== tab),
      ...received,
    ],
  };
}

export function dockOperationReducer(
  state: DockOperationState | null | undefined,
  action: DockOperationAction,
): DockOperationState {
  const currentState = state || createDockOperationState();

  if (action?.type === DOCK_OPERATION_EVENTS.CLEAR) {
    return clearDockOperations(currentState, action.id);
  }

  if (action?.type === DOCK_OPERATION_EVENTS.START) {
    return startDockOperation(currentState, action);
  }

  if (action?.type === DOCK_OPERATION_EVENTS.RECEIVE) {
    return receiveDockOperations(currentState, action);
  }

  const id = action?.id == null ? "" : String(action.id);
  const operation = currentState.entries.find((entry) => entry.id === id);
  if (!operation) return currentState;

  if (action.type === DOCK_OPERATION_EVENTS.UPDATE) {
    return updateDockOperation(currentState, operation, action);
  }

  if (action.type === DOCK_OPERATION_EVENTS.RETRY) {
    if (operation.status !== DOCK_OPERATION_STATUS.FAILED) return currentState;
    return {
      entries: currentState.entries.map((entry) =>
        entry.id === id ? retryDockOperation(entry) : entry,
      ),
    };
  }

  const status = resolveSettledStatus(action.type);

  if (!status || operation.status !== DOCK_OPERATION_STATUS.PENDING)
    return currentState;

  return {
    entries: currentState.entries.map((entry) =>
      entry.id === id ? settleDockOperation(entry, status, action) : entry,
    ),
  };
}

export function resolveActiveDockOperation(
  state: DockOperationState | null | undefined,
): DockOperation | null {
  let active: DockOperation | null = null;
  for (const entry of state?.entries || []) {
    if (entry.status !== DOCK_OPERATION_STATUS.PENDING) continue;

    if (
      !active ||
      entry.priority > active.priority ||
      (entry.priority === active.priority && entry.startedAt < active.startedAt)
    ) {
      active = entry;
    }
  }
  return active;
}

export const resolveHudOperation = (
  operations: readonly DockOperation[],
): DockOperation | null =>
  resolveActiveDockOperation({ entries: operations.filter(hasOperationHud) });

async function runDockOperation<T>(
  actions: Omit<DockOperationActions, "run">,
  input: DockOperationInput,
  job: (context: DockOperationJob) => Promise<T> | T,
): Promise<T | null> {
  let controller = new AbortController();
  const attempt = async (id: string): Promise<T | null> => {
    controller = new AbortController();
    const { signal } = controller;
    try {
      const value = await job({
        id,
        signal,
        update: (patch) => !signal.aborted && actions.update(id, patch),
      });
      if (signal.aborted) return null;
      actions.complete(id, value);
      return value;
    } catch (error) {
      if (signal.aborted) return null;
      report(REPORT_LABEL, error, "warn");
      actions.fail(id, error);
      return null;
    }
  };
  const operation = actions.start({
    ...input,
    onCancel: (reason) => {
      controller.abort(reason);
      return input.onCancel?.(reason);
    },
    onRetry: () => attempt(operation!.id),
  });
  return operation ? attempt(operation.id) : null;
}

function createCell<T>(initial: T) {
  let value = initial;
  return {
    get: () => value,
    set: (next: T) => {
      value = next;
    },
  };
}

export function useDockOperationState(tabs: DockTabs) {
  const [operationState, dispatchOperation] = useReducer(
    dockOperationReducer,
    undefined,
    createDockOperationState,
  );
  const operationIdRef = useRef(0);
  const [committed] = useState(() => createCell(operationState));
  useLayoutEffect(() => {
    committed.set(operationState);
  }, [committed, operationState]);

  const start = useCallback((input: DockOperationInput = {}) => {
    const operation = createDockOperation({
      ...input,
      id: input.id ?? `dock-operation-${++operationIdRef.current}`,
    });
    if (!operation) return null;
    dispatchOperation({
      maxEntries: DOCK_OPERATION_MAX_ENTRIES,
      operation,
      type: DOCK_OPERATION_EVENTS.START,
    });
    return operation;
  }, []);

  const update = useCallback(
    (id: string | number, patch: Partial<DockOperationInput> = {}) => {
      if (id == null) return false;
      dispatchOperation({ id, patch, type: DOCK_OPERATION_EVENTS.UPDATE });
      return true;
    },
    [],
  );

  const complete = useCallback(
    (id: string | number, result: unknown = null) => {
      if (id == null) return false;
      dispatchOperation({ id, result, type: DOCK_OPERATION_EVENTS.COMPLETE });
      return true;
    },
    [],
  );

  const fail = useCallback((id: string | number, error: unknown = null) => {
    if (id == null) return false;
    dispatchOperation({ id, result: error, type: DOCK_OPERATION_EVENTS.FAIL });
    return true;
  }, []);

  const askOwner = useCallback(
    (id: string | number | null, command: "cancel" | "clear" | "retry") => {
      const operation = committed
        .get()
        .entries.find((entry) => entry.id === String(id));
      if (!operation?.tab) return false;
      tabs.post({
        command,
        id: getOwnOperationId(operation),
        tab: operation.tab,
        type: "operation-command",
      });
      return true;
    },
    [committed, tabs],
  );

  const retry = useCallback(
    (id: string | number) => {
      if (askOwner(id, "retry")) return true;
      const operation = committed
        .get()
        .entries.find(
          (entry) =>
            entry.id === String(id) &&
            entry.status === DOCK_OPERATION_STATUS.FAILED,
        );
      if (!operation?.onRetry) return false;
      dispatchOperation({ id, type: DOCK_OPERATION_EVENTS.RETRY });
      Promise.resolve(operation.onRetry()).catch((error) =>
        report(REPORT_LABEL, error),
      );
      return true;
    },
    [askOwner, committed],
  );

  const cancel = useCallback(
    (id: string | number, result: unknown = null) => {
      if (id == null) return false;
      const operation = committed
        .get()
        .entries.find(
          (entry) =>
            entry.id === String(id) &&
            entry.status === DOCK_OPERATION_STATUS.PENDING,
        );
      if (!operation) return false;
      if (askOwner(id, "cancel")) return true;
      if (typeof operation.onCancel === "function") {
        Promise.resolve(operation.onCancel(result)).catch((error) =>
          report("Dock operation cancellation", error),
        );
      }
      dispatchOperation({ id, result, type: DOCK_OPERATION_EVENTS.CANCEL });
      return true;
    },
    [askOwner, committed],
  );

  const clear = useCallback(
    (id: string | number | null = null) => {
      if (askOwner(id, "clear")) return;
      dispatchOperation({ id, type: DOCK_OPERATION_EVENTS.CLEAR });
    },
    [askOwner],
  );

  const operationActions = useMemo((): DockOperationActions => {
    const actions = { cancel, clear, complete, fail, retry, start, update };
    return {
      ...actions,
      run: (input, job) => runDockOperation(actions, input, job),
    };
  }, [cancel, clear, complete, fail, retry, start, update]);

  useSharedOperations(
    operationState.entries,
    dispatchOperation,
    operationActions,
    tabs,
  );

  const activeOperation = useMemo(
    () => resolveActiveDockOperation(operationState),
    [operationState],
  );
  const pendingCount = useMemo(
    () =>
      operationState.entries.filter(
        (o) => o.status === DOCK_OPERATION_STATUS.PENDING,
      ).length,
    [operationState.entries],
  );
  const operationHud = useMemo(
    () =>
      createDockOperationHud(resolveHudOperation(operationState.entries), {
        onCancel: cancel,
        pendingCount,
      }),
    [cancel, operationState.entries, pendingCount],
  );

  return { activeOperation, operationActions, operationHud, operationState };
}
