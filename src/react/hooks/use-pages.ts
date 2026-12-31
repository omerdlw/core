"use client";

import { useEffect, useEffectEvent, useRef, useState } from "react";

import { report } from "@/foundation/utils";

import type { TaskNotify } from "./use-task";

export interface Page<T, C> {
  items: T[];
  next: C | null;
  total?: number | null;
}

export interface PagesOptions<T, C> {
  enabled?: boolean;
  fallback?: string;
  id?: (item: T) => number | string;
  initial?: Page<T, C>;
  key?: unknown;
  load: (cursor: C | null) => Promise<Page<T, C>>;
  name: string;
  notify?: TaskNotify;
}

export interface Pages<T, C> {
  drop(gone: (item: T) => boolean): () => void;
  error: unknown;
  hasMore: boolean;
  items: T[];
  loading: boolean;
  more(): void;
  next: C | null;
  pending: boolean;
  reload(): void;
  total: number | null;
  update(change: (items: T[]) => T[]): void;
}

interface PagesState<T, C> {
  error: unknown;
  from: { epoch: number; key: unknown } | null;
  items: T[];
  next: C | null;
  pending: boolean;
  seed: Page<T, C> | undefined;
  total: number | null;
}

function seeded<T, C>(seed: Page<T, C> | undefined): PagesState<T, C> {
  return {
    error: null,
    from: null,
    items: seed?.items ?? [],
    next: seed?.next ?? null,
    pending: false,
    seed,
    total: seed?.total ?? null,
  };
}

export function usePages<T, C>({
  enabled = true,
  fallback,
  id,
  initial,
  key,
  load,
  name,
  notify,
}: PagesOptions<T, C>): Pages<T, C> {
  const self = initial === undefined;
  const [state, setState] = useState(() => seeded<T, C>(initial));
  const [epoch, setEpoch] = useState(0);
  const request = useRef(0);
  const busy = useRef(false);

  if (!self && state.seed !== initial) setState(seeded(initial));

  const read = useEffectEvent((cursor: C | null) => load(cursor));

  useEffect(() => {
    if (!enabled || (!self && epoch === 0)) return;
    request.current += 1;
    const mine = request.current;
    const from = { epoch, key };
    read(null).then(
      (page) => {
        if (mine !== request.current) return;
        setState((current) => ({ ...seeded(page), from, seed: current.seed }));
      },
      (error: unknown) => {
        if (mine !== request.current) return;
        setState((current) => ({ ...current, error, from }));
      },
    );
  }, [enabled, epoch, key, self]);

  const wanted = enabled && (self || epoch > 0);
  const current =
    state.from !== null && state.from.epoch === epoch && state.from.key === key;

  const more = () => {
    const cursor = state.next;
    if (cursor === null || busy.current) return;
    busy.current = true;
    const mine = request.current;
    setState((previous) => ({ ...previous, pending: true }));
    void load(cursor).then(
      (page) => {
        busy.current = false;
        if (mine !== request.current) return;
        setState((previous) => {
          const known = id ? new Set(previous.items.map(id)) : null;
          const fresh =
            id && known
              ? page.items.filter((item) => !known.has(id(item)))
              : page.items;
          return {
            ...previous,
            items: [...previous.items, ...fresh],
            next: page.next,
            pending: false,
          };
        });
      },
      (error: unknown) => {
        busy.current = false;
        setState((previous) => ({ ...previous, pending: false }));
        if (!fallback) return;
        report(name, error);
        notify?.(fallback, "failure");
      },
    );
  };

  const drop = (gone: (item: T) => boolean) => {
    let before: PagesState<T, C> | null = null;
    setState((previous) => {
      const count = previous.items.filter(gone).length;
      if (count === 0) return previous;
      before = previous;
      return {
        ...previous,
        items: previous.items.filter((item) => !gone(item)),
        next:
          typeof previous.next === "number"
            ? (Math.max(0, previous.next - count) as C)
            : previous.next,
        total:
          previous.total === null ? null : Math.max(0, previous.total - count),
      };
    });
    return () => {
      if (before) setState(before);
    };
  };

  return {
    drop,
    error: current ? state.error : null,
    hasMore: state.next !== null,
    items: state.items,
    loading: wanted && !current && state.items.length === 0,
    more,
    next: state.next,
    pending: state.pending,
    reload: () => setEpoch((value) => value + 1),
    total: state.total,
    update: (change) =>
      setState((previous) => ({ ...previous, items: change(previous.items) })),
  };
}
