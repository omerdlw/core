"use client";

import {
  type ComponentType,
  type RefObject,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
} from "react";

import { usePathname } from "@/react/router";

import { STATUS_CLEAR_DURATION } from "../constants";
import type {
  QueuedApiError,
  ScheduleStatusClearOptions,
  StatusState,
} from "../types";
import {
  subscribeToApiErrorStatusEvents,
  subscribeToApplicationErrorStatusEvents,
  subscribeToConnectionStatusEvents,
  subscribeToGenericStatusEvents,
  subscribeToGuardStatusEvents,
  subscribeToNotFoundStatusEvents,
} from "./events";
import type { StatusSetter, StatusUpdate, TimerRef } from "./model";
import {
  clearPersistedOverlayStatus,
  createConnectionStatus,
  isEquivalentOverlayStatus,
  isErrorStatus,
  isPersistableOverlayStatus,
  resolveStatusPriority,
  restorePersistedOverlayStatus,
} from "./model";

const ACCOUNT_DELETE_STATUS_TYPE = "ACCOUNT_DELETE";
const OFFLINE_WINDOW_EVENT = "offline";
const OFFLINE_STATUS_TYPE = "OFFLINE";
const ONLINE_STATUS_TYPE = "ONLINE";

function resolveUpdatedStatus(
  currentStatus: StatusState,
  nextStatusOrFn: StatusUpdate,
): StatusState {
  const nextStatus =
    typeof nextStatusOrFn === "function"
      ? nextStatusOrFn(currentStatus)
      : nextStatusOrFn;
  if (!nextStatus) return null;
  if (isEquivalentOverlayStatus(currentStatus, nextStatus))
    return currentStatus;
  if (!currentStatus) return nextStatus;
  return resolveStatusPriority(nextStatus) >=
    resolveStatusPriority(currentStatus)
    ? nextStatus
    : currentStatus;
}

function resolveExpiredStatus(
  currentStatus: StatusState,
  clearTypes: string[],
): StatusState {
  if (!currentStatus) return currentStatus;
  if (clearTypes.length === 0 || clearTypes.includes(currentStatus.type))
    return null;
  return currentStatus;
}

function isClearedByRouteChange(currentStatus: StatusState): boolean {
  return Boolean(
    currentStatus &&
    isErrorStatus(currentStatus.type) &&
    currentStatus.type !== ACCOUNT_DELETE_STATUS_TYPE,
  );
}

function usePersistedOverlayStatusRestoration({
  scheduleStatusClear,
  setStatus,
  skipPersistedStatusCleanupRef,
}: {
  scheduleStatusClear: (options?: ScheduleStatusClearOptions) => void;
  setStatus: StatusSetter;
  skipPersistedStatusCleanupRef: RefObject<boolean>;
}) {
  useEffect(() => {
    const persistedStatus = restorePersistedOverlayStatus();
    if (!persistedStatus) return;
    skipPersistedStatusCleanupRef.current = true;
    const isShown = setStatus(
      (currentStatus) => currentStatus || persistedStatus.status,
    );
    if (isShown !== persistedStatus.status) return;
    scheduleStatusClear({
      duration: persistedStatus.remainingMs,
      clearWhen: [persistedStatus.status.type],
    });
  }, [scheduleStatusClear, setStatus, skipPersistedStatusCleanupRef]);
}

function usePersistedOverlayStatusCleanup({
  skipPersistedStatusCleanupRef,
  status,
}: {
  skipPersistedStatusCleanupRef: RefObject<boolean>;
  status: StatusState;
}) {
  useEffect(() => {
    if (skipPersistedStatusCleanupRef.current) {
      skipPersistedStatusCleanupRef.current = false;
      return;
    }
    if (!isPersistableOverlayStatus(status)) clearPersistedOverlayStatus();
  }, [status, skipPersistedStatusCleanupRef]);
}

function useRouteErrorStatusCleanup({
  dispatchOfflineEvent,
  pathname,
  previousPathRef,
  setStatus,
}: {
  dispatchOfflineEvent: () => void;
  pathname: string | null;
  previousPathRef: RefObject<string | null>;
  setStatus: StatusSetter;
}) {
  useLayoutEffect(() => {
    if (previousPathRef.current === pathname) return;
    previousPathRef.current = pathname;

    setStatus((currentStatus) => {
      if (isClearedByRouteChange(currentStatus)) {
        if (typeof navigator !== "undefined" && !navigator.onLine)
          dispatchOfflineEvent();
        return null;
      }
      return currentStatus;
    });
  }, [pathname, dispatchOfflineEvent, setStatus, previousPathRef]);
}

function useDockStatusTimerCleanup(clearAllTimers: () => void) {
  useEffect(() => () => clearAllTimers(), [clearAllTimers]);
}

function createStatusController(publish: (status: StatusState) => void) {
  let current: StatusState = null;
  const setStatus: StatusSetter = (update) => {
    const next = typeof update === "function" ? update(current) : update;
    if (next !== current) {
      if (!next || next.type !== current?.type) clearTimer(statusClearTimerRef);
      current = next;
      publish(next);
    }
    return current;
  };

  const apiErrorQueueRef: { current: QueuedApiError[] } = { current: [] };
  const batchTimerRef: TimerRef = { current: null };
  const statusClearTimerRef: TimerRef = { current: null };
  const onlineResetTimerRef: TimerRef = { current: null };
  const offlineDispatchTimerRef: TimerRef = { current: null };

  const clearTimer = (timerRef: TimerRef) => {
    if (timerRef.current) {
      clearTimeout(timerRef.current);
      timerRef.current = null;
    }
  };

  const clearTransientTimers = () => {
    clearTimer(batchTimerRef);
    clearTimer(onlineResetTimerRef);
    clearTimer(offlineDispatchTimerRef);
  };

  const clearAllTimers = () => {
    clearTransientTimers();
    clearTimer(statusClearTimerRef);
  };

  const clearStatus = () => {
    clearPersistedOverlayStatus();
    setStatus(null);
  };

  const updateStatus = (nextStatusOrFn: StatusUpdate) => {
    const shown = setStatus((currentStatus) =>
      resolveUpdatedStatus(currentStatus, nextStatusOrFn),
    );
    return (
      typeof nextStatusOrFn === "function" ||
      shown === nextStatusOrFn ||
      isEquivalentOverlayStatus(shown, nextStatusOrFn)
    );
  };

  const scheduleStatusClear = ({
    duration = STATUS_CLEAR_DURATION,
    clearWhen = [],
  }: ScheduleStatusClearOptions = {}) => {
    clearTimer(statusClearTimerRef);
    if (!(duration > 0)) return;
    const clearTypes = Array.isArray(clearWhen)
      ? clearWhen.filter(Boolean)
      : [];

    statusClearTimerRef.current = setTimeout(() => {
      statusClearTimerRef.current = null;
      setStatus((currentStatus) => {
        const nextStatus = resolveExpiredStatus(currentStatus, clearTypes);
        if (nextStatus !== currentStatus) clearPersistedOverlayStatus();
        return nextStatus;
      });
    }, duration);
  };

  const dispatchOfflineEvent = () => {
    clearTimer(offlineDispatchTimerRef);
    offlineDispatchTimerRef.current = setTimeout(() => {
      offlineDispatchTimerRef.current = null;
      window.dispatchEvent(new Event(OFFLINE_WINDOW_EVENT));
    }, 0);
  };

  const handleOffline = () => {
    updateStatus(createConnectionStatus(OFFLINE_STATUS_TYPE));
  };

  const handleOnline = () => {
    if (current?.type !== OFFLINE_STATUS_TYPE) return;
    setStatus(createConnectionStatus(ONLINE_STATUS_TYPE));
    clearTimer(onlineResetTimerRef);
    onlineResetTimerRef.current = setTimeout(() => {
      onlineResetTimerRef.current = null;
      setStatus((nextStatus) =>
        nextStatus?.type === ONLINE_STATUS_TYPE ? null : nextStatus,
      );
    }, STATUS_CLEAR_DURATION);
  };

  return {
    apiErrorQueueRef,
    batchTimerRef,
    clearAllTimers,
    clearStatus,
    clearTimer,
    clearTransientTimers,
    dispatchOfflineEvent,
    handleOffline,
    handleOnline,
    scheduleStatusClear,
    setStatus,
    updateStatus,
  };
}

export function useDockStatus(
  options: { notFoundAction?: ComponentType | null } = {},
) {
  const pathname = usePathname();
  const notFoundAction = options?.notFoundAction || null;
  const notFoundActionRef = useRef(notFoundAction);
  useLayoutEffect(() => {
    notFoundActionRef.current = notFoundAction;
  }, [notFoundAction]);
  const [status, publishStatus] = useState<StatusState>(null);

  const previousPathRef = useRef(pathname);
  const skipPersistedStatusCleanupRef = useRef(false);
  const [
    {
      apiErrorQueueRef,
      batchTimerRef,
      clearAllTimers,
      clearStatus,
      clearTimer,
      clearTransientTimers,
      dispatchOfflineEvent,
      handleOffline,
      handleOnline,
      scheduleStatusClear,
      setStatus,
      updateStatus,
    },
  ] = useState(() => createStatusController(publishStatus));

  usePersistedOverlayStatusRestoration({
    scheduleStatusClear,
    setStatus,
    skipPersistedStatusCleanupRef,
  });
  usePersistedOverlayStatusCleanup({ skipPersistedStatusCleanupRef, status });
  useRouteErrorStatusCleanup({
    dispatchOfflineEvent,
    pathname,
    previousPathRef,
    setStatus,
  });

  useLayoutEffect(() => {
    const unsubscribes = [
      subscribeToApiErrorStatusEvents({
        apiErrorQueueRef,
        batchTimerRef,
        clearStatus,
        clearTimer,
        updateStatus,
      }),
      subscribeToApplicationErrorStatusEvents({
        clearStatus,
        dispatchOfflineEvent,
        updateStatus,
      }),
      subscribeToGenericStatusEvents({
        scheduleStatusClear,
        setStatus,
        updateStatus,
      }),
      subscribeToNotFoundStatusEvents({
        notFoundActionRef,
        setStatus,
        updateStatus,
      }),
      subscribeToGuardStatusEvents({ clearStatus, setStatus, updateStatus }),
      subscribeToConnectionStatusEvents({ handleOffline, handleOnline }),
    ];
    return () => {
      unsubscribes.forEach((fn) => fn());
      clearTransientTimers();
    };
  }, [
    apiErrorQueueRef,
    batchTimerRef,
    clearStatus,
    clearTimer,
    clearTransientTimers,
    dispatchOfflineEvent,
    handleOffline,
    handleOnline,
    notFoundActionRef,
    scheduleStatusClear,
    setStatus,
    updateStatus,
  ]);

  useDockStatusTimerCleanup(clearAllTimers);

  return status;
}
