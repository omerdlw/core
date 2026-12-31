# Events — `@omerdlw/core/events`

> **Read this first if you need to:** announce something across features, listen to a framework event, or add an event of your own. Server-safe.

```ts
import { globalEvents, EVENT_TYPES } from "@omerdlw/core/events";

const off = globalEvents.subscribe(EVENT_TYPES.STATE_CHANGE, (payload) => { … });  // returns unsubscribe
globalEvents.emit(EVENT_TYPES.STATE_CHANGE, { message: "Saved", notify: true });
```

| Member                                                                       | Notes                                                                                                                |
| :--------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------- |
| `subscribe(event, cb)`                                                       | Returns an unsubscribe function. Typed by `FrameworkEventMap`, or `subscribe<T>(name: string, cb)` for ad-hoc names. |
| `emit(event, payload)`                                                       | Calls a **snapshot** of the listeners; a throwing listener is reported (`report`) and does not stop the others.      |
| `emitDebounced(event, payload, waitMs = 100)` / `cancelDebounced(event?)`    | Trailing-edge emit per event name.                                                                                   |
| `unsubscribeAll(event?)`, `hasListeners`, `getListenerCount`, `getAllEvents` | Management.                                                                                                          |
| `EventEmitter<TEvents>`                                                      | The class, for isolated buses (tests).                                                                               |

`globalEvents` is a **process-wide singleton** stored on `globalThis` under `Symbol.for("__base_framework_global_events__")`, so duplicated bundles still share one bus.

Core events (`EVENT_TYPES`): `API_UNAUTHORIZED { error?, status?, source? }`, `API_ERROR { error, isCritical?, message?, retry?, status? }`, `APP_ERROR { error?, message?, resetError?, source? }`, `STATE_CHANGE { message?, status? }`. Module- and feature-owned events (`DOCK_EVENTS.*`, `AUTH_EVENTS.*`) live with their owner and **augment** `FrameworkEventMap`:

```ts
declare module "@omerdlw/core/events" {
  interface FrameworkEventMap {
    MY_EVENT: { id: string };
  }
}
```

React side: `useGlobalEvent(event | event[] | null, callback, { debounceMs?, throttleMs? })` subscribes for the component's lifetime (callback always fresh; `null` disables); `useEventState(event, initial, reducer)` turns events into state.

Who listens to what: the dock turns `APP_ERROR` / critical `API_ERROR` into status cards. Anything meant to be said to the user, such as `API_UNAUTHORIZED`, is the app's to listen for.

Handlers run synchronously inside `emit`; keep them cheap or schedule the work.
