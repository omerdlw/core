import { useReducedMotion } from "@omerdlw/motion/react";
import assert from "node:assert/strict";
import { describe, test } from "node:test";
import { createElement as h, type ReactNode } from "react";

import { defineModule } from "../../../src/core/kernel/index.ts";
import { CoreProvider } from "../../../src/core/provider/index.ts";
import { defineMotion } from "../../../src/foundation/utils/tempo.ts";
import {
  defineTheme,
  defineThemeSpec,
  ModuleMotionConfig,
  ThemeProvider,
  useModuleMotion,
  useMotionTokens,
  useOptionalModuleMotion,
} from "../../../src/react/theme/index.ts";
import { REDUCED_MOTION_TRANSITION } from "../../support/motion/reduced.ts";
import { motion as starterTokens } from "../../support/motion/tokens.ts";
import { render, renderHook } from "../../support/render.ts";
import { withThemes } from "../../support/themes.ts";

describe("module motion from the theme", () => {
  interface SampleMotion {
    enter: { duration: number };
    timings: { hold: number };
  }
  const spec = defineThemeSpec<"root", SampleMotion>("sample-motion");
  const sampleMotion: SampleMotion = {
    enter: { duration: 0.4 },
    timings: { hold: 0.2 },
  };
  const entry = defineTheme(spec, {
    slots: { root: "x" },
    motion: sampleMotion,
  });
  const wrap =
    (themes: any[], motion?: any) =>
    ({ children }: { children?: ReactNode }) =>
      h(ThemeProvider, { motion, themes }, children);

  test("plays the app's motion as written at tempo 1", async () => {
    const { result } = await renderHook(() => useModuleMotion(spec), {
      wrapper: wrap([entry]),
    });
    assert.equal(result.current, sampleMotion);
  });

  test("follows the app's tempo, and stays the same object across renders", async () => {
    const tokens = defineMotion({ tempo: 2 });
    const seen: unknown[] = [];
    const view = await renderHook(
      () => {
        const motion = useModuleMotion(spec);
        seen.push(motion);
        return motion;
      },
      { wrapper: wrap([entry], tokens) },
    );
    assert.deepEqual(view.result.current, {
      enter: { duration: 0.8 },
      timings: { hold: 0.4 },
    });
    await view.rerender(h(wrap([entry], tokens), null));
    assert.ok(seen.every((motion) => motion === seen[0]));
  });

  test("collapses for reduced motion when the app asks for it always", async () => {
    const { result } = await renderHook(
      () => ({ motion: useModuleMotion(spec), tokens: useMotionTokens() }),
      { wrapper: wrap([entry], defineMotion({ reducedMotion: "always" })) },
    );
    assert.equal(result.current.tokens.reduced, true);
    assert.deepEqual(result.current.motion.enter, REDUCED_MOTION_TRANSITION);
  });

  test("never reduces when the app opts out", async () => {
    const { result } = await renderHook(() => useMotionTokens(), {
      wrapper: wrap([entry], defineMotion({ reducedMotion: "never" })),
    });
    assert.equal(result.current.reduced, false);
  });

  test("hands the app's vocabulary to app code", async () => {
    const { result } = await renderHook(
      () => useMotionTokens<typeof starterTokens>(),
      {
        wrapper: wrap([entry], starterTokens),
      },
    );
    assert.deepEqual(result.current.easings.enter, [0.25, 1, 0.5, 1]);
    assert.equal(result.current.tempo, 1);
  });

  test("a theme without motion fails loudly and says where it goes", async () => {
    const bare = { id: spec.id, config: { slots: { root: "x" } } };
    function Probe() {
      useModuleMotion(spec);
      return null;
    }
    const originalError = console.error;
    console.error = () => {};
    try {
      await assert.rejects(
        render(h(wrap([bare]), null, h(Probe))),
        /Motion for theme "sample-motion" is missing[\s\S]*defineTheme[\s\S]*docs\/theming/,
      );
    } finally {
      console.error = originalError;
    }
  });

  test("the optional reader is null without motion", async () => {
    const bare = { id: spec.id, config: { slots: { root: "x" } } };
    const { result } = await renderHook(() => useOptionalModuleMotion(spec), {
      wrapper: wrap([bare]),
    });
    assert.equal(result.current, null);
  });
});

describe("reduced motion reaches every module", () => {
  const probe = (sink: { value?: boolean }) =>
    function PolicyProbe() {
      sink.value = useReducedMotion();
      return null;
    };
  const always = defineMotion({ reducedMotion: "always" });
  const provide = (...children: ReactNode[]) =>
    h(ThemeProvider, { motion: always, themes: [] }, ...children);

  test("ModuleMotionConfig applies the app's policy while it is mounted", async () => {
    const sink: { value?: boolean } = {};
    const view = await render(
      provide(h(ModuleMotionConfig, null, h(probe(sink)))),
    );
    assert.equal(sink.value, true);
    await view.rerender(provide(h(probe(sink))));
    assert.equal(sink.value, false);
  });

  test("the policy stays while any module overlay is still mounted", async () => {
    const sink: { value?: boolean } = {};
    const tree = (second: boolean) =>
      provide(
        h(ModuleMotionConfig, { key: "first" }, h(probe(sink))),
        second ? h(ModuleMotionConfig, { key: "second" }, null) : null,
      );
    const view = await render(tree(true));
    await view.rerender(tree(false));
    assert.equal(sink.value, true);
  });

  test("CoreProvider puts module overlays in it", async () => {
    const overlay: { value?: boolean } = {};
    const probeModule = defineModule({
      id: "motionProbe",
      Overlay: probe(overlay),
    });
    const Themed = withThemes();
    await render(
      provide(
        h(Themed, null, h(CoreProvider, { modules: [probeModule] }, null)),
      ),
    );
    assert.equal(overlay.value, true);
  });
});

describe("a module plays the app's motion", () => {
  const sampleTheme = defineThemeSpec<"panel", { enter: object }>("sample");

  function Panel() {
    useModuleMotion(sampleTheme);
    return h("p", null, "Shown");
  }

  const show = (motion?: unknown) =>
    render(
      h(
        ThemeProvider,
        {
          motion: starterTokens,
          themes: [
            {
              id: sampleTheme.id,
              config: {
                slots: { panel: "panel" },
                ...(motion ? { motion } : {}),
              },
            },
          ],
        },
        h(Panel),
      ),
    );

  test("a module reads the motion from its theme", async () => {
    await show({ enter: { duration: 0.2 } });
    assert.match(document.body.textContent, /Shown/);
  });

  test("a module without motion in its theme says what is missing", async () => {
    const originalError = console.error;
    console.error = () => {};
    try {
      await assert.rejects(show(), /Motion for theme "sample" is missing/);
    } finally {
      console.error = originalError;
    }
  });
});
