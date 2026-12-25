"use client";
import { useRef, useState } from "react";
import type { useWorkspace } from "@/features/workspace/provider";
import type { Row } from "@/types/workspace";

type Save = ReturnType<typeof useWorkspace>["save"];

export type EventHistoryItem = {
  event: Row;
  shot?: Row;
  previousEvent?: Row;
  previousShot?: Row;
  restoredEvent?: Row;
  restoredShot?: Row;
};

// Undo/redo for recorded events and their shot rows. Revisions are carried
// across steps so each save stays compatible with optimistic concurrency.
export function useEventHistory(save: Save) {
  const undo = useRef<EventHistoryItem[]>([]),
    redo = useRef<EventHistoryItem[]>([]),
    stepping = useRef(false);
  const [counts, setCounts] = useState({ undo: 0, redo: 0 });

  function reset() {
    undo.current = [];
    redo.current = [];
    setCounts({ undo: 0, redo: 0 });
  }

  function push(item: EventHistoryItem) {
    undo.current.push(item);
    redo.current = [];
    setCounts({ undo: undo.current.length, redo: 0 });
  }

  async function step(direction: "undo" | "redo") {
    if (stepping.current) return;
    const source = direction === "undo" ? undo : redo;
    const target = direction === "undo" ? redo : undo;
    const item = source.current[source.current.length - 1];
    if (!item) return;
    stepping.current = true;
    try {
      if (direction === "undo") {
        if (item.previousEvent) {
          item.restoredEvent = await save("events", {
            ...item.previousEvent,
            revision: item.event.revision,
          });
          if (item.previousShot)
            item.restoredShot = await save("shot_attempts", {
              ...item.previousShot,
              revision: item.shot?.revision ?? 0,
            });
          else if (item.shot) await save("shot_attempts", item.shot, true);
        } else {
          if (item.shot) await save("shot_attempts", item.shot, true);
          await save("events", item.event, true);
          item.restoredEvent = undefined;
          item.restoredShot = undefined;
        }
      } else {
        item.event = await save("events", {
          ...item.event,
          revision: item.restoredEvent?.revision ?? 0,
        });
        if (item.shot)
          item.shot = await save("shot_attempts", {
            ...item.shot,
            revision: item.restoredShot?.revision ?? 0,
          });
        else if (item.restoredShot)
          await save("shot_attempts", item.restoredShot, true);
      }
      source.current.pop();
      target.current.push(item);
      setCounts({ undo: undo.current.length, redo: redo.current.length });
    } finally {
      stepping.current = false;
    }
  }

  return { counts, reset, push, step };
}
