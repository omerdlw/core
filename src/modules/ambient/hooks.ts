"use client";

import { use, useEffect, useMemo, useRef, useState } from "react";

import { shallowEqual } from "@/foundation/utils";
import { useRequiredContext, useStore } from "@/react/hooks";
import { defineThemeSpec, useTheme } from "@/react/theme";

import { AmbientContext } from "./context";
import {
  applyScopedCssVariables,
  resolveAmbientVarMap,
  resolveTargetElement,
} from "./dom";
import {
  extractPaletteFromImage,
  followPrimedPalette,
  primeAmbientPalette,
} from "./extractor";
import { getAmbientSettings, resolveAnalysis } from "./settings";
import type {
  AmbientConfig,
  AmbientContextValue,
  AmbientDescriptor,
  AmbientExtractOptions,
  AmbientImageSource,
  AmbientOverrides,
  AmbientPalette,
  AmbientState,
  AmbientTarget,
  AmbientThemeSlot,
  DefineAmbientOptions,
  DefinedAmbient,
} from "./types";

export const ambientTheme = defineThemeSpec<AmbientThemeSlot>("ambient");

function useStableObject<T extends object | null | undefined>(value: T): T {
  "use no memo";

  const ref = useRef<T>(value);
  /* eslint-disable react-hooks/refs */
  if (!shallowEqual(ref.current, value)) {
    ref.current = value;
  }
  return ref.current;
  /* eslint-enable react-hooks/refs */
}

export function useAmbientColor(
  imageSource: AmbientImageSource,
  options: AmbientExtractOptions | null = null,
): { isExtracting: boolean; palette: AmbientPalette | null } {
  const stableOptions = useStableObject(options);
  const offered = useStableObject(options?.initialPalette ?? null);
  const ground = resolveAnalysis(stableOptions?.analysis).ground;
  const initialPalette = offered?.ground === ground ? offered : null;

  const srcKey =
    typeof imageSource === "string" ? imageSource : imageSource?.src;

  const seeded =
    srcKey && initialPalette?.source === srcKey ? initialPalette : null;

  const [result, setResult] = useState<{
    palette: AmbientPalette | null;
    source: string;
  } | null>(null);

  const settled = result?.source === srcKey ? result : null;
  const isExtracting = Boolean(imageSource && !seeded && !settled);

  useEffect(() => {
    if (seeded && srcKey) primeAmbientPalette(srcKey, seeded);
  }, [seeded, srcKey]);

  useEffect(() => {
    if (!imageSource || !srcKey || seeded) return;

    let active = true;
    const unfollow = followPrimedPalette(srcKey, (palette) =>
      setResult({ palette, source: srcKey }),
    );

    void extractPaletteFromImage(imageSource, stableOptions ?? {})
      .catch(() => null)
      .then((palette) => {
        if (active) setResult({ palette, source: srcKey });
      });

    return () => {
      active = false;
      unfollow();
    };
  }, [imageSource, seeded, srcKey, stableOptions]);

  const palette = imageSource
    ? (seeded ?? settled?.palette ?? initialPalette)
    : initialPalette;

  return { isExtracting, palette };
}

interface ScopedVariablesOptions {
  linger: number | undefined;
  scope: AmbientTarget;
  transition: boolean;
}

function useScopedVariables(
  varMap: Record<string, string>,
  { linger, scope, transition }: ScopedVariablesOptions,
): void {
  const transitionClasses = useTheme(ambientTheme)
    .slots.transition.split(/\s+/)
    .filter(Boolean);
  const transitionKey = transitionClasses.join(" ");
  const varKey = JSON.stringify(varMap);

  useEffect(() => {
    const vars = JSON.parse(varKey) as Record<string, string>;
    if (Object.keys(vars).length === 0) return;

    const targetEl = resolveTargetElement(scope);
    if (!targetEl) return;

    if (transition) {
      targetEl.classList.add(...transitionKey.split(" ").filter(Boolean));
    }

    const restoreVariables = applyScopedCssVariables(targetEl, vars, {
      linger: linger ?? (scope ? 0 : getAmbientSettings().linger),
    });

    return () => {
      restoreVariables();
      if (transition && scope) {
        targetEl.classList.remove(...transitionKey.split(" ").filter(Boolean));
      }
    };
  }, [linger, scope, transition, transitionKey, varKey]);
}

export function useAmbientTheme(
  config: AmbientConfig | string | null = null,
): AmbientState {
  const ambientActions = use(AmbientContext)?.actions ?? null;
  const normalizedConfig: AmbientConfig =
    typeof config === "string" ? { image: config } : config || {};

  const {
    colors = null,
    cssVars = null,
    image = null,
    initialPalette = null,
    linger,
    options = null,
    scope = null,
    transition = true,
  } = normalizedConfig;

  const stableInitialPalette = useStableObject(initialPalette);
  const stableOptions = useStableObject(options);
  const stableColors = useStableObject(colors);
  const stableCssVars = useStableObject(cssVars);

  const resolvedOptions: AmbientExtractOptions = {
    ...(stableOptions || {}),
    ...(stableInitialPalette ? { initialPalette: stableInitialPalette } : {}),
  };

  const { palette: extractedPalette, isExtracting } = useAmbientColor(
    image,
    resolvedOptions,
  );

  const hasActiveConfig = Boolean(image || stableColors);

  useEffect(() => {
    if (!hasActiveConfig || !ambientActions) return;
    ambientActions.setIsExtracting(isExtracting);
    ambientActions.setPalette((prev) =>
      shallowEqual(prev, extractedPalette) ? prev : extractedPalette,
    );
  }, [ambientActions, extractedPalette, hasActiveConfig, isExtracting]);

  const resolvedVarMap = resolveAmbientVarMap({
    colors: stableColors,
    cssVars: stableCssVars,
    image,
    palette: extractedPalette,
  });

  useScopedVariables(resolvedVarMap, { linger, scope, transition });

  return { isExtracting, palette: extractedPalette };
}

export function useAmbient(
  configOrImage?: AmbientConfig | string | null,
): AmbientContextValue {
  const { actions, store } = useRequiredContext(
    AmbientContext,
    "useAmbient",
    "AmbientProvider",
  );
  const shared = useStore(store);
  const { isExtracting, palette } = useAmbientTheme(configOrImage ?? null);

  return useMemo<AmbientContextValue>(
    () =>
      configOrImage
        ? { ...shared, ...actions, isExtracting, palette }
        : { ...shared, ...actions },
    [actions, configOrImage, isExtracting, palette, shared],
  );
}

function resolveValue<T, P>(value: T | ((props: P) => T), props: P): T {
  return typeof value === "function"
    ? (value as (props: P) => T)(props)
    : value;
}

export function defineAmbient(
  definition: DefineAmbientOptions = {},
): DefinedAmbient {
  const { defaultProps, id = "ambient-theme", ...config } = definition;

  const create = (
    props: Record<string, unknown> = {},
    { id: overrideId, ...overrides }: AmbientOverrides = {},
  ): AmbientDescriptor => {
    const mergedProps = { ...defaultProps, ...props };
    const merged = { ...config, ...overrides };

    return {
      ...merged,
      colors: resolveValue(merged.colors ?? null, mergedProps) ?? null,
      id: overrideId ?? id,
      image: resolveValue(merged.image ?? null, mergedProps),
      initialPalette: merged.initialPalette ?? null,
      options: { ...config.options, ...overrides.options },
      props: mergedProps,
      scope: merged.scope ?? null,
      transition: merged.transition ?? true,
    };
  };

  return Object.freeze({
    config: definition,
    create,
    id,
    use: function useDefinedAmbient(
      props?: Record<string, unknown>,
      overrides?: AmbientOverrides,
    ) {
      return useAmbientTheme(create(props, overrides));
    },
  });
}
