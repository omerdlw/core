"use client";

import { m, Presence } from "@omerdlw/motion/react";
import { useEffect, useRef } from "react";

import { useIsSurfaceResident, useSurfaceResident } from "@/modules/dock";
import { useOptionalModuleMotion, useTheme, viewProps } from "@/react/theme";

import { spotlightTheme } from "../constants";
import type { SpotlightPanelProps } from "../types";
import { BoxView } from "./box";
import { EntriesView } from "./entries";
import { Suggestions } from "./options";
import { Picker } from "./pickers";
import { usePanel } from "./use-panel";

export function SpotlightPanel(props: SpotlightPanelProps) {
  const model = usePanel(props);
  const theme = useTheme(spotlightTheme);
  const view = useOptionalModuleMotion(spotlightTheme)?.view;
  const { box, entries, inputRef, isEmpty, note, problem, sentence } = model;
  const isDrafting = box.sentenceId !== null || box.query.trim() !== "";
  useSurfaceResident(props.face ?? null, {
    when: entries.length > 0 || isDrafting,
  });

  const isAway = useIsSurfaceResident();
  const wasAway = useRef(isAway);
  useEffect(() => {
    if (wasAway.current && !isAway)
      inputRef.current?.focus({ preventScroll: true });
    wasAway.current = isAway;
  }, [inputRef, isAway]);

  if (isEmpty) return null;
  const picker = sentence ? (
    <Picker model={model} theme={theme} />
  ) : (
    <Suggestions model={model} theme={theme} />
  );
  return (
    <div className={theme.slots.root} data-spotlight="">
      <EntriesView model={model} theme={theme} />
      {note ? <p className={theme.slots.note}>{note}</p> : null}
      {view ? (
        <div className={theme.slots.view}>
          <Presence propagate={false} initial={false} mode="popLayout">
            <m.div
              key={sentence ? `${sentence.id}:${box.active}` : "free"}
              {...viewProps(view)}
            >
              {picker}
            </m.div>
          </Presence>
        </div>
      ) : (
        picker
      )}
      {problem ? <p className={theme.slots.problem}>{problem}</p> : null}
      <BoxView model={model} theme={theme} />
    </div>
  );
}
