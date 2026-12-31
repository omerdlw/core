"use client";

import type { AnimateOptions } from "@omerdlw/motion";
import {
  m,
  Presence,
  useIsPresent,
  useReducedMotion,
  useValue,
} from "@omerdlw/motion/react";
import type { MotionValue } from "@omerdlw/motion/values";
import {
  createContext,
  type CSSProperties,
  type ReactNode,
  type RefObject,
  use,
  useEffect,
  useEffectEvent,
  useLayoutEffect,
  useRef,
  useState,
  useSyncExternalStore,
} from "react";

import { exitOf, lookOf, type MotionViews, viewProps } from "@/react/theme";

import { renderIconNode } from "../card/icon";
import { DOCK_RESIDENT_UNDO_LABEL, VISUALLY_HIDDEN } from "../constants";
import { useDockActions } from "../context";
import { useDockMotion } from "../motion";
import { type FrameRun, runOnFrames } from "../stack/glide";
import { landOnPixel } from "../stack/landing";
import { DOCK_MOVING_ATTRIBUTE } from "../stack/use-shell";
import { SurfaceExtensionsContext } from "../surface/context";
import { useDockTheme } from "../theme";
import type { DockResidentSide, ResolvedSurfaceEntry } from "../types";
import {
  getResidentLabel,
  RESIDENT_SHORTCUTS,
  type ResidentBoard,
  type ResidentFlights,
} from "./board";
import type { SurfaceAnnouncement } from "./runtime/residency";
import { useResidentDrag } from "./use-drag";

const RESIDENT_ICON_SIZE = 22;
const CONTENT_FACE = "content";
const COME_BACK_MS = 1200;
const NOOP_SUBSCRIBE = () => () => {};
const NOTHING = () => null;
const HOLDABLE: CSSProperties = {
  touchAction: "none",
  userSelect: "none",
  WebkitTouchCallout: "none",
};
export const FALLBACK_VARIANTS: MotionViews = {
  hidden: { opacity: 0 },
  visible: { opacity: 1 },
  exit: { opacity: 0 },
};
const GONE = { opacity: 0, timing: { duration: 0 } };

function useResidentWidth(
  elementRef: RefObject<HTMLElement | null>,
  face: string,
  transition: AnimateOptions,
): MotionValue<number | string> {
  const width = useValue<number | string>("auto");
  const isReduced = useReducedMotion();
  const last = useRef({ face, width: 0 });
  const run = useRef<FrameRun | null>(null);

  useLayoutEffect(() => {
    const element = elementRef.current;
    if (!element) return;
    if (last.current.face === face) {
      if (run.current) return;
      const natural = element.offsetWidth;
      if (Math.abs(natural - last.current.width) <= 1) return;
    }
    const from = run.current ? Number(width.get()) : last.current.width;
    run.current?.stop();
    run.current = null;
    element.style.width = "auto";
    const to = element.offsetWidth;
    last.current = { face, width: to };
    if (isReduced || !from || from === to) {
      element.removeAttribute(DOCK_MOVING_ATTRIBUTE);
      width.jump("auto");
      return;
    }
    element.setAttribute(DOCK_MOVING_ATTRIBUTE, "");
    element.style.width = `${from}px`;
    width.jump(from);
    const controls = runOnFrames(
      landOnPixel(transition, Math.abs(to - from), window.devicePixelRatio),
      false,
      (left) => width.set(to + left * (from - to)),
    );
    run.current = controls;
    void controls.finished.then(() => {
      if (run.current !== controls) return;
      run.current = null;
      element.removeAttribute(DOCK_MOVING_ATTRIBUTE);
      element.style.width = "auto";
      last.current.width = element.offsetWidth;
      width.jump("auto");
    });
  });

  useLayoutEffect(
    () => () => {
      run.current?.stop();
      run.current = null;
    },
    [],
  );

  return width;
}

export const ResidentFlightsContext = createContext<ResidentFlights>(new Map());

function useResidentContent(entry: ResolvedSurfaceEntry): ReactNode {
  const store = use(SurfaceExtensionsContext)?.residents ?? null;
  const content = useSyncExternalStore(
    store?.subscribe ?? NOOP_SUBSCRIBE,
    () => (store?.getAction(entry.id) as ReactNode) ?? null,
    NOTHING,
  );
  return content ?? renderIconNode(entry.icon, RESIDENT_ICON_SIZE);
}

function useArrivalFocus(
  board: ResidentBoard,
  entry: ResolvedSurfaceEntry,
  buttonRef: RefObject<HTMLButtonElement | null>,
) {
  const focus = useEffectEvent(() => {
    if (board.arrival.focusId === entry.id)
      buttonRef.current?.focus({ preventScroll: true });
  });
  useLayoutEffect(() => focus(), []);
}

/** A face that is replaced fades; one that leaves with its chip goes as it is. */
function ResidentFace({
  children,
  isChipLeaving,
}: {
  children: ReactNode;
  isChipLeaving: boolean;
}) {
  const isPresent = useIsPresent();
  const { scene } = useDockMotion();
  const theme = useDockTheme();
  const views = scene.residentContent ?? FALLBACK_VARIANTS;
  const isReplaced = !isPresent && !isChipLeaving;
  return (
    <m.span
      enter={lookOf(views.hidden)}
      animate={lookOf(views.visible)}
      exit={isChipLeaving ? undefined : exitOf(views.exit)}
      aria-hidden={isReplaced ? true : undefined}
      className={theme.slots.residentContent}
      style={{
        ...theme.styles.residentContent,
        position: isReplaced ? "absolute" : undefined,
      }}
    >
      {children}
    </m.span>
  );
}

interface DockResidentProps {
  board: ResidentBoard;
  entry: ResolvedSurfaceEntry;
  side: DockResidentSide;
}

export function DockResident({
  announcement,
  board,
  entry,
  side,
}: DockResidentProps & { announcement: SurfaceAnnouncement | null }) {
  const { restoreSurface } = useDockActions();
  const { scene } = useDockMotion();
  const theme = useDockTheme();
  const content = useResidentContent(entry);
  const isPresent = useIsPresent();
  const [isFlung, setFlung] = useState(false);
  const [hasMoved, setMoved] = useState(false);
  const frameRef = useRef<HTMLDivElement | null>(null);
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const face = announcement ? `announcement:${announcement.id}` : CONTENT_FACE;
  const width = useResidentWidth(buttonRef, face, scene.shell);
  const { id } = entry;
  const { held } = board;
  const flight = use(ResidentFlightsContext).get(id);
  const isMoved = !isPresent && (hasMoved || flight !== undefined);
  if (isMoved !== hasMoved) setMoved(isMoved);
  const drag = useResidentDrag(frameRef, scene.shell, {
    onCancel: board.end,
    onDrop: (offset, velocity) => {
      const release = board.drop(id, offset, velocity);
      setFlung(release === "fly");
      return release;
    },
    onMove: (offset) => board.hover(id, offset),
    onStart: (element) => board.start(id, element),
  });
  useArrivalFocus(board, entry, buttonRef);

  const land = useEffectEvent(() => {
    const element = frameRef.current;
    if (!element || !flight || flight.element === element) return;
    const rect = element.getBoundingClientRect();
    flight.hide();
    drag.flyFrom({
      x: flight.rect.left - rect.left,
      y: flight.rect.top - rect.top,
    });
  });
  useLayoutEffect(() => land(), []);

  const comeBack = useEffectEvent(() => {
    setFlung(false);
    drag.goHome();
  });
  useEffect(() => {
    if (!isFlung || !isPresent) return;
    const timer = setTimeout(() => comeBack(), COME_BACK_MS);
    return () => clearTimeout(timer);
  }, [isFlung, isPresent]);

  const views = scene.resident ?? FALLBACK_VARIANTS;
  const flung = isFlung && views.flung ? views.flung : views.exit;
  const isHeld = held?.id === id;
  return (
    <m.div
      ref={frameRef}
      layout
      layoutMode="position"
      timing={scene.shell}
      data-dock-resident={isPresent ? id : undefined}
      style={{
        display: "flex",
        flexShrink: announcement ? 0 : 1,
        maxWidth: "100%",
        minWidth: 0,
        x: drag.x,
        y: drag.y,
      }}
    >
      <m.button
        ref={buttonRef}
        type="button"
        enter={flight ? false : lookOf(views.hidden, side)}
        animate={lookOf(views.visible, side)}
        exit={isMoved ? GONE : lookOf(flung, side)}
        className={theme.slots.resident}
        aria-keyshortcuts={RESIDENT_SHORTCUTS}
        data-announcing={announcement ? "" : undefined}
        data-dragging={isHeld ? "" : undefined}
        data-leaving={isHeld && held.isLeaving ? "" : undefined}
        data-target={held?.target?.id === id ? "" : undefined}
        style={{ ...theme.styles.resident, ...HOLDABLE, width }}
        onClick={(event) => {
          event.stopPropagation();
          if (drag.consumeDrag() && event.detail > 0) return;
          restoreSurface(id);
        }}
        onKeyDown={(event) => {
          if (event.altKey || event.ctrlKey || event.metaKey) return;
          if (!board.press(id, event.key)) return;
          event.preventDefault();
          event.stopPropagation();
        }}
        onPointerDown={drag.onPointerDown}
      >
        <span style={VISUALLY_HIDDEN}>{getResidentLabel(entry)}</span>
        <Presence initial={false} propagate={false}>
          <ResidentFace key={face} isChipLeaving={!isPresent}>
            {announcement?.content ?? content}
          </ResidentFace>
        </Presence>
      </m.button>
    </m.div>
  );
}

export function DockResidentUndo({ board, entry, side }: DockResidentProps) {
  const { scene } = useDockMotion();
  const theme = useDockTheme();
  const isPresent = useIsPresent();
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  useArrivalFocus(board, entry, buttonRef);
  return (
    <m.div
      layout
      layoutMode="position"
      timing={scene.shell}
      data-dock-resident={isPresent ? entry.id : undefined}
      style={{ display: "flex" }}
    >
      <m.button
        ref={buttonRef}
        type="button"
        {...viewProps(scene.resident ?? FALLBACK_VARIANTS, side)}
        className={theme.slots.resident}
        data-undo=""
        style={theme.styles.resident}
        onClick={(event) => {
          event.stopPropagation();
          board.keep(entry.id, event.detail === 0);
        }}
      >
        <span
          className={theme.slots.residentContent}
          style={theme.styles.residentContent}
        >
          {entry.resident?.undoLabel ?? DOCK_RESIDENT_UNDO_LABEL}
        </span>
        <span style={VISUALLY_HIDDEN}>{getResidentLabel(entry)}</span>
      </m.button>
    </m.div>
  );
}
