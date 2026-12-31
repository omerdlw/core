import { createStore, isPlainObject, report } from "@/foundation/utils";

import { DOCK_RESIDENT_UNDO_MS } from "../constants";
import { isStorable } from "../residents/runtime/storage";
import type {
  DockHoldAction,
  DockHoldAdded,
  DockHoldOptions,
  DockHoldThing,
} from "../types";
import { centerOf, createHoldFlight } from "./flight";
import {
  addThing,
  findTarget,
  fitScale,
  ownerKeeps,
  type Point,
  putBack,
} from "./model";
import {
  DEFAULT_LABELS,
  type DockCarry,
  type DockHoldState,
  getHoldLimit,
  KEEP_TARGET,
} from "./state";

const STORAGE_KEY = "dock_hold";
export const DEFAULT_LIFT_KEY = "h";
const DONE_MS = 1000;
const FLOOR_GAP = 8;
const TARGET_REACH = 30;
const DOCK_REACH = 6;
const HAND_CLEARANCE = 24;
const SHRUNK = 0.08;
const NOWHERE: DockHoldPlaces = { getDock: () => null, getTargets: () => [] };

interface StoredHand {
  owner: string | null;
  things: readonly DockHoldThing[];
}

const isText = (value: unknown) =>
  value === undefined || value === null || typeof value === "string";

function isHoldThing(value: unknown): value is DockHoldThing {
  return (
    isPlainObject(value) &&
    typeof value.key === "string" &&
    typeof value.kind === "string" &&
    typeof value.title === "string" &&
    isText(value.picture) &&
    isText(value.icon) &&
    (value.data === undefined || isPlainObject(value.data)) &&
    isStorable(value.data)
  );
}

function readHand(): StoredHand {
  try {
    const stored: unknown = JSON.parse(
      window.sessionStorage.getItem(STORAGE_KEY) ?? "null",
    );
    if (isPlainObject(stored) && Array.isArray(stored.things))
      return {
        owner: typeof stored.owner === "string" ? stored.owner : null,
        things: stored.things.filter(isHoldThing),
      };
  } catch {
    return { owner: null, things: [] };
  }
  return { owner: null, things: [] };
}

function writeHand(hand: StoredHand): void {
  try {
    if (hand.things.length === 0) window.sessionStorage.removeItem(STORAGE_KEY);
    else window.sessionStorage.setItem(STORAGE_KEY, JSON.stringify(hand));
  } catch (error) {
    report("Dock hold storage", error, "warn");
  }
}

export interface DockHoldPlaces {
  getDock: () => DOMRect | null;
  getTargets: () => { id: string; rect: DOMRect }[];
}

function focusLater(element: HTMLElement): void {
  setTimeout(() => element.focus({ preventScroll: true }));
}

export function createDockHold({ isBlocked }: { isBlocked: () => boolean }) {
  const store = createStore<DockHoldState>(
    {
      carry: null,
      done: null,
      labels: DEFAULT_LABELS,
      notice: null,
      options: null,
      pending: [],
      things: [],
    },
    { freezeSnapshots: false },
  );
  const flight = createHoldFlight(() => store.getSnapshot().carry);
  const { getCenter, land, values } = flight;
  let places = NOWHERE;
  let owner: string | null | undefined;
  let ids = 0;
  let start: Point = { x: 0, y: 0 };
  let isClear = true;
  let doneTimer: ReturnType<typeof setTimeout> | undefined;
  let noticeTimer: ReturnType<typeof setTimeout> | undefined;
  let late: (() => void)[] = [];

  const get = store.getSnapshot;
  const set = (patch: Partial<DockHoldState>) => void store.setState(patch);

  const setThings = (things: readonly DockHoldThing[]) => {
    if (things === get().things) return;
    set({ things });
    if (owner !== undefined) writeHand({ owner, things });
  };

  const without = (keys: readonly string[]) => {
    const { things } = get();
    const left = things.filter(({ key }) => !keys.includes(key));
    return left.length === things.length ? things : left;
  };

  const tellLate = () =>
    queueMicrotask(() => {
      if (!get().carry && !get().notice) late.shift()?.();
    });

  const tell = (
    text: string | null,
    thing: DockHoldThing,
    undo: (() => void | Promise<void>) | null = null,
  ) => {
    clearTimeout(noticeTimer);
    if (text === null) {
      set({ notice: null });
      tellLate();
      return;
    }
    ids += 1;
    const id = ids;
    const clear = () => {
      if (get().notice?.id !== id) return;
      set({ notice: null });
      tellLate();
    };
    const takeBack = async () => {
      if (get().notice?.id !== id) return;
      clear();
      try {
        await undo?.();
      } catch (error) {
        report("Dock hold undo", error);
      }
    };
    set({
      notice: { id, text, thing, undo: undo ? () => void takeBack() : null },
    });
    noticeTimer = setTimeout(clear, DOCK_RESIDENT_UNDO_MS);
  };

  const readFloor = () => {
    const tops = places.getTargets().map(({ rect }) => rect.top);
    const dock = places.getDock();
    if (dock) tops.push(dock.top);
    return tops.length
      ? Math.min(...tops) - FLOOR_GAP
      : Number.POSITIVE_INFINITY;
  };

  const finish = (carry: DockCarry) => {
    if (get().carry?.id !== carry.id) return;
    set({ carry: null });
    carry.element?.removeAttribute("data-dock-lifted");
    tellLate();
    if (carry.focus?.isConnected && !get().pending.length)
      focusLater(carry.focus);
  };

  const toDock = (carry: DockCarry) => {
    const dock = places.getDock();
    const center = getCenter();
    return land(
      carry,
      dock ? { x: dock.left + dock.width / 2, y: dock.top - 10 } : center,
      fitScale(carry.size, flight.getFeel().hand),
      1,
      flight.getFeel().drop,
    );
  };

  const goBack = async (carry: DockCarry) => {
    if (carry.from === "hand") await toDock(carry);
    else if (carry.element?.isConnected) {
      const rect = carry.element.getBoundingClientRect();
      await land(carry, centerOf(rect), 1, 1, flight.getFeel().home);
    } else
      await land(carry, getCenter(), values.scale.get(), 0, {
        duration: 0.2,
      });
    finish(carry);
  };

  const isStill = (heldBy: string | null | undefined) =>
    owner === heldBy ||
    (owner !== undefined && ownerKeeps(heldBy ?? null, owner));

  const run = async (
    action: DockHoldAction,
    things: readonly DockHoldThing[],
    focus: HTMLElement | null = null,
  ) => {
    ids += 1;
    const id = ids;
    const heldBy = owner;
    const shown = things.at(-1);
    if (!shown) return;
    set({ pending: [...get().pending, { action: action.id, id }] });
    let outcome: Awaited<ReturnType<DockHoldAction["run"]>>;
    try {
      outcome = await action.run(things);
    } catch (error) {
      report("Dock hold action", error);
      outcome = { status: "failed" };
    }
    set({ pending: get().pending.filter((entry) => entry.id !== id) });
    if (focus?.isConnected && outcome.status !== "handed" && !get().carry)
      focusLater(focus);
    if (outcome.status !== "done" || !isStill(heldBy)) return;
    const { undo } = outcome;
    const held = get().things;
    const taken = things
      .map((thing) => ({
        index: held.findIndex(({ key }) => key === thing.key),
        thing,
      }))
      .filter(({ index }) => index >= 0)
      .sort((a, b) => a.index - b.index);
    setThings(without(taken.map(({ thing }) => thing.key)));
    const restore = () => {
      if (!isStill(heldBy)) return;
      setThings(
        taken.reduce(
          (all, { index, thing }) => putBack(all, thing, index),
          get().things,
        ),
      );
    };
    const { message } = outcome;
    const say = () =>
      tell(
        message,
        shown,
        undo
          ? async () => {
              restore();
              await undo();
            }
          : null,
      );
    if (get().carry) late.push(say);
    else say();
    clearTimeout(doneTimer);
    set({ done: action.id });
    doneTimer = setTimeout(() => set({ done: null }), DONE_MS);
  };

  const hold = (thing: DockHoldThing): DockHoldAdded => {
    const { options, things } = get();
    if (!options || owner === undefined) return "off";
    if (!isHoldThing(thing)) return "unsafe";
    const added = addThing(things, thing, getHoldLimit(options));
    setThings(added.things);
    return added.outcome;
  };

  const release = (keys: readonly string[]) => setThings(without(keys));

  const canKeep = () => owner !== undefined && getHoldLimit(get().options) > 0;

  const aim = (carry: DockCarry, target: string | null) => {
    if (target === carry.target) return;
    set({ carry: { ...carry, target } });
    flight.resize(carry, target !== null);
  };

  const getLive = (): DockCarry | null => {
    const { carry } = get();
    return carry && !carry.isLanding ? carry : null;
  };

  const settle = (): DockCarry | null => {
    const carry = getLive();
    if (!carry) return null;
    const landing = { ...carry, isLanding: true };
    set({ carry: landing });
    return landing;
  };

  const putDown = async (carry: DockCarry) => {
    await land(
      carry,
      getCenter(),
      values.scale.get(),
      0,
      flight.getFeel().drop,
    );
    const { labels, things } = get();
    const index = things.findIndex(({ key }) => key === carry.thing.key);
    release([carry.thing.key]);
    finish(carry);
    const heldBy = owner;
    tell(labels.away, carry.thing, () => {
      if (owner === heldBy)
        setThings(putBack(get().things, carry.thing, index));
    });
  };

  const keep = async (carry: DockCarry) => {
    const { labels, options, things } = get();
    const { outcome } = addThing(things, carry.thing, getHoldLimit(options));
    if (outcome === "full") {
      await goBack(carry);
      tell(labels.full, carry.thing);
      return;
    }
    await toDock(carry);
    const added = hold(carry.thing);
    finish(carry);
    tell(added === "unsafe" ? null : labels.held, carry.thing);
  };

  const cancel = () => {
    const carry = settle();
    if (carry) void goBack(carry);
  };

  return {
    aimAt: (target: string) => {
      const carry = getLive();
      if (!carry) return;
      const rect =
        target === KEEP_TARGET
          ? places.getDock()
          : places.getTargets().find(({ id }) => id === target)?.rect;
      if (rect) {
        flight.glideTo(centerOf(rect));
      }
      aim(carry, target);
    },
    cancel,
    canKeep,
    configure: (options: DockHoldOptions | null) => {
      if (options && options.owner !== undefined) {
        const next = options.owner;
        const hand =
          owner === undefined ? readHand() : { owner, things: get().things };
        const things = ownerKeeps(hand.owner, next) ? hand.things : [];
        const isNew = owner !== next;
        if (owner !== undefined && !ownerKeeps(owner, next)) {
          late = [];
          cancel();
        }
        owner = next;
        if (isNew) {
          clearTimeout(noticeTimer);
          set({
            notice: null,
            things: things.slice(0, getHoldLimit(options)),
          });
          writeHand({ owner, things: get().things });
        }
      }
      set({
        labels: options
          ? { ...DEFAULT_LABELS, ...options.labels }
          : get().labels,
        options,
      });
    },
    dispose: () => {
      const { carry } = get();
      carry?.element?.removeAttribute("data-dock-lifted");
      if (carry) set({ carry: null });
      flight.dispose();
      clearTimeout(doneTimer);
      clearTimeout(noticeTimer);
      late = [];
    },
    drop: () => {
      const carry = settle();
      if (!carry) return;
      const { options } = get();
      if (carry.target === KEEP_TARGET) {
        void keep(carry);
        return;
      }
      const action = options?.actions.find(({ id }) => id === carry.target);
      if (!action) {
        if (carry.from === "hand" && isClear) void putDown(carry);
        else void goBack(carry);
        return;
      }
      const reason = action.refuse?.([carry.thing]) ?? null;
      if (reason !== null) {
        void goBack(carry).then(() => tell(reason, carry.thing));
        return;
      }
      const target = places.getTargets().find(({ id }) => id === action.id);
      void land(
        carry,
        target ? centerOf(target.rect) : getCenter(),
        SHRUNK * values.scale.get(),
        0,
        flight.getFeel().drop,
      ).then(() => {
        void run(action, [carry.thing], carry.focus);
        finish(carry);
      });
    },
    getCarriedBox: () => flight.getFeel().carried,
    getCenter,
    getLiftKey: () =>
      (get().options?.liftKey ?? DEFAULT_LIFT_KEY).toLowerCase(),
    hold,
    isLive: () => getLive() !== null,
    isCarrying: () => get().carry !== null,
    lift: (
      thing: DockHoldThing,
      {
        element,
        from,
        point,
        via,
      }: {
        element: HTMLElement;
        from: DockCarry["from"];
        point: Point | null;
        via: DockCarry["via"];
      },
    ): boolean => {
      const { carry, options } = get();
      if (!options || carry || isBlocked()) return false;
      const rect = element.getBoundingClientRect();
      const center = centerOf(rect);
      const grab = point ?? center;
      clearTimeout(noticeTimer);
      clearTimeout(doneTimer);
      ids += 1;
      start = grab;
      isClear = from === "page";
      const size = {
        height: element.offsetHeight || rect.height,
        width: element.offsetWidth || rect.width,
      };
      flight.takeOff(grab, center.y + size.height / 2);
      const next: DockCarry = {
        element,
        focus:
          via === "keyboard" ? (document.activeElement as HTMLElement) : null,
        from,
        id: ids,
        isLanding: false,
        offset: { x: center.x - grab.x, y: center.y - grab.y },
        size,
        target: null,
        thing,
        via,
      };
      element.setAttribute("data-dock-lifted", "");
      set({ carry: next, done: null, notice: null });
      flight.resize(next, false);
      options.onLift?.(thing);
      return true;
    },
    measure: () => {
      if (!getLive()) return;
      flight.setFloor(readFloor());
    },
    move: (point: Point) => {
      const carry = getLive();
      if (!carry) return;
      isClear ||=
        Math.hypot(point.x - start.x, point.y - start.y) > HAND_CLEARANCE;
      const target = isClear
        ? findTarget(point, places.getTargets(), TARGET_REACH)
        : null;
      const dock = places.getDock();
      const isKeeping =
        isClear && !target && dock !== null && canKeep()
          ? findTarget(point, [{ id: KEEP_TARGET, rect: dock }], DOCK_REACH)
          : null;
      const next = target ?? isKeeping;
      flight.moveTo(point, next !== null);
      aim(carry, next);
    },
    place: (next: DockHoldPlaces | null) => {
      places = next ?? NOWHERE;
    },
    putDownKey: (key: string) => {
      const { labels, things } = get();
      const index = things.findIndex((thing) => thing.key === key);
      const thing = things[index];
      if (!thing) return;
      release([key]);
      const heldBy = owner;
      tell(labels.away, thing, () => {
        if (owner === heldBy) setThings(putBack(get().things, thing, index));
      });
    },
    release,
    runMany: (action: DockHoldAction, things: readonly DockHoldThing[]) => {
      const reason = action.refuse?.(things) ?? null;
      const shown = things.at(-1);
      if (reason !== null && shown) tell(reason, shown);
      else void run(action, things);
    },
    setFeel: flight.setFeel,
    store,
    values,
  };
}

export type DockHoldController = ReturnType<typeof createDockHold>;
