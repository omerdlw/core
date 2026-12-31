import type { Look } from "@omerdlw/motion";

/** A look, or a function that makes one from what the element is given. */
export type MotionView = Look | ((data: never) => Look);

export type MotionViews = Readonly<Record<string, MotionView | undefined>>;

export function lookOf(
  view: MotionView | undefined,
  data?: unknown,
): Look | undefined {
  return typeof view === "function" ? view(data as never) : view;
}

/** The view as `exit` takes it: the engine calls a function with the `data`. */
export function exitOf(view: MotionView | undefined) {
  return view as Look | ((data: unknown) => Look) | undefined;
}

export function viewProps(views: MotionViews | undefined, data?: unknown) {
  return {
    animate: lookOf(views?.visible, data),
    enter: lookOf(views?.hidden, data),
    exit: exitOf(views?.exit),
  };
}
