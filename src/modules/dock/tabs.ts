import { isPlainObject, report } from "@/foundation/utils";

const CHANNEL = "core:dock:1";
const REPORT_LABEL = "Dock tabs";

export type DockTabMessage =
  | { type: "bye" }
  | { type: "hello" }
  | {
      command: "cancel" | "clear" | "retry";
      id: string;
      tab: string;
      type: "operation-command";
    }
  | { operations: unknown[]; type: "operations" }
  | { at: number; type: "surface-closed"; uid: string }
  | { at: number; places: [string, number][]; type: "surface-places" }
  | { duration?: number; message: string; type: "surface-news"; uid: string }
  | {
      at: number;
      key: string;
      type: "surface-state";
      uid: string;
      value: unknown;
    }
  | { closed: [string, number][]; surfaces: unknown[]; type: "surfaces" };

export type DockTabListener = (message: DockTabMessage, from: string) => void;

export interface DockTabs {
  id: string;
  keepAlive: () => Promise<void>;
  listen: (listener: DockTabListener) => () => void;
  post: (message: DockTabMessage) => void;
  start: () => void;
  stop: () => void;
}

export function createDockId(): string {
  return `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 10)}`;
}

const getLocks = () =>
  typeof navigator === "undefined"
    ? null
    : ((navigator as { locks?: LockManager }).locks ?? null);

export function createDockTabs(): DockTabs {
  const id = createDockId();
  const listeners = new Set<DockTabListener>();
  const watched = new Set<string>();
  let alive: Promise<void> | null = null;
  let channel: BroadcastChannel | null = null;
  let ending = new AbortController();
  let release: (() => void) | null = null;

  const dispatch: DockTabListener = (message, from) => {
    for (const listener of [...listeners]) listener(message, from);
  };

  const post = (message: DockTabMessage) => {
    try {
      channel?.postMessage({ from: id, message });
    } catch (error) {
      report(REPORT_LABEL, error, "warn");
    }
  };

  const watch = (tab: string) => {
    const locks = getLocks();
    if (!locks || watched.has(tab)) return;
    watched.add(tab);
    locks
      .request(`${CHANNEL}:${tab}`, { signal: ending.signal }, () => {
        watched.delete(tab);
        dispatch({ type: "bye" }, tab);
      })
      .catch(() => watched.delete(tab));
  };

  const receive = ({ data }: MessageEvent<unknown>) => {
    if (!isPlainObject(data) || typeof data.from !== "string") return;
    if (!isPlainObject(data.message)) return;
    const message = data.message as DockTabMessage;
    if (message.type === "operations" && message.operations.length > 0)
      watch(data.from);
    dispatch(message, data.from);
  };

  const keepAlive = () => {
    const locks = getLocks();
    if (!locks || !channel) return Promise.resolve();
    alive ??= new Promise<void>((granted) => {
      locks
        .request(
          `${CHANNEL}:${id}`,
          { signal: ending.signal },
          () =>
            new Promise<void>((resolve) => {
              release = resolve;
              granted();
            }),
        )
        .catch(() => granted());
    });
    return alive;
  };

  const open = () => {
    if (channel || typeof BroadcastChannel === "undefined") return;
    ending = new AbortController();
    channel = new BroadcastChannel(CHANNEL);
    channel.addEventListener("message", receive);
    dispatch({ type: "hello" }, id);
    post({ type: "hello" });
  };

  const close = () => {
    if (!channel) return;
    post({ type: "bye" });
    channel.removeEventListener("message", receive);
    channel.close();
    channel = null;
    release?.();
    release = null;
    alive = null;
    ending.abort();
    watched.clear();
  };

  const reopen = ({ persisted }: PageTransitionEvent) => {
    if (persisted) open();
  };

  return {
    id,
    keepAlive,
    listen: (listener) => {
      listeners.add(listener);
      return () => {
        listeners.delete(listener);
      };
    },
    post,
    start: () => {
      window.addEventListener("pagehide", close);
      window.addEventListener("pageshow", reopen);
      open();
    },
    stop: () => {
      window.removeEventListener("pagehide", close);
      window.removeEventListener("pageshow", reopen);
      close();
    },
  };
}
