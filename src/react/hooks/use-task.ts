"use client";

import { useRef, useState } from "react";

import { isFailure } from "@/foundation/result";
import { report, toUserMessage, UserError } from "@/foundation/utils";

type Settled<T> = Exclude<T, { success: false }>;

/** Says how a job ended, in whatever way the product says things. */
export type TaskNotify = (
  message: string,
  outcome: "failure" | "success",
) => void;

export interface TaskOptions {
  fallback: string;
  message?: (error: unknown, fallback: string) => string;
  name?: string;
  notify?: TaskNotify;
}

export interface TaskRunOptions {
  fallback?: string;
  key?: string;
  name?: string;
  success?: string;
}

export interface Task {
  busy(key: string): boolean;
  pending: boolean;
  run<T>(
    work: () => Promise<T>,
    options?: TaskRunOptions,
  ): Promise<Settled<T> | null>;
}

type Outcome<T> = { error: unknown; ok: false } | { ok: true; value: T };

const errorText = (error: unknown): string =>
  typeof error === "string" ? error : String(error);

export function useTask({
  fallback,
  message,
  name,
  notify,
}: TaskOptions): Task {
  const running = useRef(new Set<string>());
  const [active, setActive] = useState<ReadonlySet<string>>(() => new Set());

  const mark = (key: string, on: boolean) => {
    if (on) running.current.add(key);
    else running.current.delete(key);
    setActive(new Set(running.current));
  };

  async function run<T>(
    work: () => Promise<T>,
    {
      fallback: failure = fallback,
      key = "",
      name: scope = name,
      success,
    }: TaskRunOptions = {},
  ): Promise<Settled<T> | null> {
    if (running.current.has(key)) return null;
    mark(key, true);
    const outcome: Outcome<Settled<T>> = await work().then(
      (value) =>
        isFailure(value)
          ? { error: new UserError(errorText(value.error)), ok: false }
          : { ok: true, value: value as Settled<T> },
      (error: unknown) => ({ error, ok: false }),
    );
    mark(key, false);
    if (outcome.ok) {
      if (success) notify?.(success, "success");
      return outcome.value;
    }
    const { error } = outcome;
    if (scope && !(error instanceof UserError)) report(scope, error);
    notify?.(
      message
        ? message(error, failure)
        : toUserMessage(error, { fallback: failure }),
      "failure",
    );
    return null;
  }

  return {
    busy: (key) => active.has(key),
    pending: active.size > 0,
    run,
  };
}
