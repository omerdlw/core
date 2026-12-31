"use client";

import {
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useMemo,
  useRef,
} from "react";

import { renderIconNode } from "../card/icon";
import { DockProgress, type DockProgressStatus } from "../card/progress";
import { DOCK_OPERATION_STATUS } from "../constants";
import { useDockActions, useDockSelector } from "../context";
import { useSurfaceAnnounce, useSurfaceResident } from "../residents/hooks";
import { ActionButton } from "../status/actions";
import { createSurfaceBuilder } from "../surface/definition";
import { useDockTheme } from "../theme";
import type { DockActions, DockComponent, DockOperation } from "../types";

const ICON_SIZE = 18;
const START_NEWS_MS = 2600;
const DONE_NEWS_MS = 3200;
const DONE_VIEW_MS = 1400;

const RING_STATUS: Record<string, DockProgressStatus> = {
  [DOCK_OPERATION_STATUS.COMPLETED]: "done",
  [DOCK_OPERATION_STATUS.FAILED]: "failed",
};

function getOperationText(operation: DockOperation): string {
  if (operation.status === DOCK_OPERATION_STATUS.COMPLETED)
    return operation.labels.done;
  if (operation.status === DOCK_OPERATION_STATUS.FAILED)
    return operation.labels.failed;
  return operation.description ?? operation.label;
}

function useOperation(operationId: string): DockOperation | null {
  return useDockSelector(
    (state) => state.operations.find(({ id }) => id === operationId) ?? null,
  );
}

function OperationRing({ operationId }: { operationId: string }) {
  const operation = useOperation(operationId);
  if (!operation) return null;
  return (
    <DockProgress
      label={operation.label}
      status={RING_STATUS[operation.status] ?? "pending"}
      value={operation.progress}
    >
      {renderIconNode(operation.icon, ICON_SIZE)}
    </DockProgress>
  );
}

function OperationNews({
  message,
  operationId,
}: {
  message: string;
  operationId: string;
}) {
  const theme = useDockTheme();
  return (
    <span className={theme.slots.operationNews}>
      <OperationRing operationId={operationId} />
      <span className={theme.slots.operationText}>{message}</span>
    </span>
  );
}

function OperationSurface({
  close,
  operationId,
}: {
  close: () => void;
  operationId: string;
}) {
  const operation = useOperation(operationId);
  const { operations } = useDockActions();
  const announce = useSurfaceAnnounce();
  const theme = useDockTheme();
  const status = operation?.status ?? DOCK_OPERATION_STATUS.CANCELLED;
  const isPending = status === DOCK_OPERATION_STATUS.PENDING;
  const isFailed = status === DOCK_OPERATION_STATUS.FAILED;

  useSurfaceResident(
    useMemo(() => <OperationRing operationId={operationId} />, [operationId]),
    {
      discard: isPending
        ? operation?.cancellable
          ? () => operations.cancel(operationId)
          : false
        : () => close(),
      when: isPending || isFailed,
    },
  );

  const tell = useEffectEvent((): (() => void) | undefined => {
    const isOldNews =
      operation?.tab != null &&
      status === DOCK_OPERATION_STATUS.COMPLETED &&
      document.hidden;
    if (!operation || isOldNews || status === DOCK_OPERATION_STATUS.CANCELLED) {
      close();
      return;
    }
    const message = isPending ? operation.label : getOperationText(operation);
    const content = (
      <OperationNews message={message} operationId={operationId} />
    );
    if (isPending || isFailed) {
      announce(message, {
        content,
        ...(isPending ? { duration: START_NEWS_MS } : {}),
      });
      return;
    }
    const isTold = announce(message, {
      content,
      duration: DONE_NEWS_MS,
      onEnd: () => close(),
    });
    if (isTold) return;
    const timer = setTimeout(() => close(), DONE_VIEW_MS);
    return () => clearTimeout(timer);
  });
  useEffect(() => tell(), [status]);

  if (!operation) return null;
  const { labels, onRetry, progress } = operation;
  return (
    <div className={theme.slots.actionStack}>
      <div className={theme.slots.operation}>
        <OperationRing operationId={operationId} />
        <span className={theme.slots.operationText}>
          {getOperationText(operation)}
        </span>
        {isPending && progress !== null ? (
          <span className={theme.slots.operationValue}>
            {Math.round(progress * 100)}%
          </span>
        ) : null}
      </div>
      {isPending && operation.cancellable ? (
        <div className={theme.slots.actionRow}>
          <ActionButton onPress={() => operations.cancel(operation.id)}>
            {labels.cancel}
          </ActionButton>
        </div>
      ) : null}
      {isFailed ? (
        <div className={theme.slots.actionRow}>
          <ActionButton onPress={() => operations.clear(operation.id)}>
            {labels.dismiss}
          </ActionButton>
          {onRetry ? (
            <ActionButton onPress={() => operations.retry(operation.id)}>
              {labels.retry}
            </ActionButton>
          ) : null}
        </div>
      ) : null}
    </div>
  );
}

const operationSurface = createSurfaceBuilder({
  component: OperationSurface as DockComponent,
  resident: ({ label, operationId }) => ({
    key: `dock-operation:${String(operationId)}`,
    label: String(label),
  }),
  title: ({ label }) => String(label),
});

const runKey = ({ id, startedAt }: DockOperation) => `${id}:${startedAt}`;

const livesOnTheEdge = ({ hud, status }: DockOperation) =>
  hud == null && status === DOCK_OPERATION_STATUS.PENDING;

export function useOperationSurfaces(
  operations: readonly DockOperation[],
  openSurface: DockActions["openSurface"],
  clear: (id: string) => void,
): void {
  const latest = useRef(operations);
  const shown = useRef(new Set<string>());
  const seen = useRef(new Set<string>());
  const isMounted = useRef(false);
  useLayoutEffect(() => {
    latest.current = operations;
  });

  useEffect(() => {
    isMounted.current = true;
    return () => {
      isMounted.current = false;
    };
  }, []);

  useEffect(() => {
    const ids = shown.current;
    const show = ({ icon, id, label }: DockOperation) => {
      ids.add(id);
      void openSurface(
        operationSurface({ label, operationId: id }, { icon, minimized: true }),
      ).then(() => {
        ids.delete(id);
        if (!isMounted.current) return;
        const operation = latest.current.find((entry) => entry.id === id);
        if (!operation) return;
        if (livesOnTheEdge(operation)) show(operation);
        if (operation.status === DOCK_OPERATION_STATUS.FAILED) clear(id);
      });
    };
    const failedUnseen = (operation: DockOperation) =>
      operation.hud == null &&
      operation.status === DOCK_OPERATION_STATUS.FAILED &&
      !seen.current.has(runKey(operation));
    for (const operation of operations)
      if (
        !ids.has(operation.id) &&
        (livesOnTheEdge(operation) || failedUnseen(operation))
      )
        show(operation);
    seen.current = new Set(operations.map(runKey));
  }, [clear, openSurface, operations]);
}
