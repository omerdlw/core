import type { DockMotion } from "../../../src/modules/dock/index.ts";
import {
  contentSwap,
  contentSwapTransitions,
  press,
  staggerDelay,
} from "./helpers.ts";
import { motion, tween } from "./tokens.ts";

const { durations, easings, springs } = motion;

const HEADER = 0.32;
const ACTION_DISMISS = 0.32;
const COLLAPSE = 0.52;

const swap = (duration: number, enterEase: typeof easings.enter) =>
  contentSwapTransitions({
    duration,
    exitDuration: durations.fast,
    enterEase,
    exitEase: easings.exit,
  });

const headerSwap = swap(HEADER, easings.enter);
const textSwap = swap(durations.base, easings.emphasized);

const expand = tween(durations.cinematic, easings.weighted);
const card = tween(COLLAPSE, easings.enter);

const pressRole = press({ tapScale: 0.97, spring: springs.press });

const crossfade = {
  distance: Math.round(18 * 0.42),
  duration: durations.moderate,
  scale: 1 - 0.018,
};

const SCENE_AWAY = {
  opacity: 0,
  y: 0,
  scale: 0.98,
  timing: tween(durations.fast, easings.exit),
};

export const dockMotion: DockMotion = {
  scene: {
    shell: { duration: 0.576, bounce: 0 },
    card: springs.deck,
    layer: {
      enter: { opacity: 0, y: 0, scale: 0.98 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: tween(durations.base, easings.enter),
      },
      hidden: SCENE_AWAY,
      exit: SCENE_AWAY,
    },
  },
  transitions: {
    stack: tween(COLLAPSE, easings.enter),
    expand,
    layout: { duration: 0.45, ease: [0.4, 0, 0.1, 1] },
    cardExpanded: springs.deck,
    fade: tween(durations.moderate, easings.emphasized),
    text: textSwap.enter,
    headerSwap: headerSwap.enter,
    actionDismiss: tween(ACTION_DISMISS, easings.exit),
    icon: tween(durations.fast, easings.enter),
    badge: springs.badge,
    hud: tween(durations.moderate, easings.emphasized),
    press: pressRole.transition,
    scrubberTooltip: tween(durations.fast, easings.emphasized),
    scrubberFollow: springs.tooltip,
    mediaVolume: { duration: durations.fast, ease: easings.enter },
  },
  variants: {
    fade: {
      hidden: { opacity: 0, y: 6, scale: 0.99 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: textSwap.enter,
      },
      exit: {
        opacity: 0,
        y: -4,
        scale: 0.99,
        timing: textSwap.exit,
      },
    },
    textCrossfade: {
      hidden: {
        opacity: 0,
        y: crossfade.distance,
        scale: crossfade.scale,
      },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: { duration: crossfade.duration, ease: easings.enter },
      },
      exit: {
        opacity: 0,
        y: crossfade.distance,
        scale: crossfade.scale,
        timing: {
          duration: Math.min(crossfade.duration * 0.7, durations.moderate),
          ease: easings.exit,
        },
      },
    },
    description: (opacity = 0.7) => ({
      hidden: { opacity: 0, y: 4, scale: 0.99 },
      visible: {
        opacity,
        y: 0,
        scale: 1,
        timing: { duration: durations.base, ease: easings.emphasized },
      },
      exit: {
        opacity: 0,
        y: -3,
        scale: 0.99,
        timing: { duration: durations.fast, ease: easings.exit },
      },
    }),
    headerSwap: contentSwap({
      travel: 4,
      exitTravel: 4,
      enterScale: 0.99,
      exitScale: 0.99,
      duration: HEADER,
      exitDuration: durations.fast,
      enterEase: easings.enter,
      exitEase: easings.exit,
    }),
    actionDismiss: {
      hidden: { opacity: 0, y: 6, scale: 0.99 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: { duration: durations.fast, ease: easings.enter },
      },
      exit: {
        opacity: 0,
        y: -5,
        scale: 0.99,
        timing: { duration: ACTION_DISMISS, ease: easings.exit },
      },
    },
    commandBar: {
      hidden: { opacity: 0, x: 5, scale: 0.97 },
      visible: (index: unknown = 0) => ({
        opacity: 1,
        x: 0,
        scale: 1,
        timing: {
          duration: durations.base,
          delay: staggerDelay(Number(index) || 0, { base: 0.02, cap: 0.12 }),
          ease: easings.enter,
        },
      }),
      exit: {
        opacity: 0,
        x: 4,
        scale: 0.98,
        timing: { duration: durations.fast, ease: easings.exit },
      },
    },
    icon: {
      hidden: { opacity: 0, y: 0, scale: 0.92 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: { duration: durations.fast, ease: easings.enter },
      },
      exit: {
        opacity: 0,
        y: 0,
        scale: 0.92,
        timing: { duration: durations.fast, ease: easings.exit },
      },
    },
    badge: {
      hidden: { opacity: 0, y: 0, scale: 0.88 },
      visible: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 0, y: 0, scale: 0.9 },
    },
    hud: {
      hidden: { opacity: 0, y: 4, scale: 0.99 },
      visible: {
        opacity: 1,
        y: 0,
        scale: 1,
        timing: tween(durations.moderate, easings.emphasized),
      },
      exit: {
        opacity: 0,
        y: 3,
        scale: 0.99,
        timing: textSwap.exit,
      },
    },
    scrubberTooltip: {
      hidden: { opacity: 0, y: 4, scale: 0.98 },
      visible: { opacity: 1, y: 0, scale: 1 },
      exit: { opacity: 0, y: 3, scale: 0.99 },
    },
    breadcrumbs: {
      hidden: { opacity: 0, y: -5, scale: 0.985 },
      visible: { opacity: 1, y: 0, scale: 1, timing: expand },
      exit: { opacity: 0, y: -3, scale: 0.99, timing: card },
    },
    backdrop: {
      hidden: { opacity: 0 },
      visible: { opacity: 1 },
      exit: { opacity: 0 },
    },
    press: pressRole.variants,
    mediaVolumeThumb: { idle: { scale: 1 }, dragging: { scale: 1.18 } },
  },
  deck: {
    stacking: {
      collapsed: {
        offsetY: -10,
        scale: 0.88,
        opacityStep: 0.2,
        opacityMin: 0.1,
      },
      expanded: { offsetY: -72 },
      shelf: { offsetY: -42, scale: 0.94 },
      visible: { stack: 3, extensions: 2, status: 1 },
    },
    breadcrumbOffset: -44,
    fullscreenOpacity: 0,
    origin: "50% 100%",
  },
  opacity: { banner: 0.95, description: 0.7 },
  drag: {
    elastic: { top: 0.05, bottom: 0.5 },
    range: [0, 180],
    opacity: [1, 0.75],
    scale: [1, 0.96],
    dismiss: { offset: 65, velocity: 400 },
  },
  skeleton: "animate-pulse motion-reduce:animate-none",
  timings: {
    expandStagger: 0.055,
    expandStaggerCap: 0.16,
  },
};
