import { describe, expect, it } from "vitest";
import {
  alignedBenchMark,
  benchGoal,
  matchingBenchEvents,
  shootingSide,
  suspensionRemaining,
} from "@/features/analysis/bench-evidence";
import type { Row } from "@/types/workspace";

const row = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  organization_id: "org",
  ...fields,
});
const match = row("match", { home_team_id: "home", away_team_id: "away" });
const session = row("session", {
  match_id: "match",
  video_id: "video",
  is_primary: true,
});
const video = row("video", { match_id: "match", duration_ms: 60000 });
const mark = row("mark", {
  match_id: "match",
  period: 1,
  clock_ms: 1000,
  kind: "goal",
  side: "home",
});
const segment = row("segment", {
  analysis_session_id: "session",
  period: 1,
  clock_start_ms: 0,
  video_start_ms: 5000,
  video_end_ms: 55000,
  running: true,
});
const event = row("event", {
  match_id: "match",
  analysis_session_id: "session",
  team_id: "home",
  period: 1,
  event_type: "shot",
  match_clock_ms: 1000,
});
describe("bench evidence", () => {
  it("carries suspension time through a recorded period end", () => {
    const penalty = { ...mark, kind: "suspension", clock_ms: 1770000 };
    expect(suspensionRemaining(penalty, 1, 1780000)).toBe(110000);
    expect(suspensionRemaining(penalty, 2, 10000, { 1: 1800000 })).toBe(80000);
    expect(suspensionRemaining(penalty, 2, 90000, { 1: 1800000 })).toBe(0);
    expect(suspensionRemaining(penalty, 2, 10000)).toBe(0);
  });
  it("requires a unique running mapping in the primary match video", () => {
    expect(alignedBenchMark(mark, match, session, video, [segment])).toEqual({
      at: 6000,
      start: 0,
      end: 10000,
    });
    expect(
      alignedBenchMark(mark, match, session, video, [
        segment,
        { ...segment, id: "other" },
      ]),
    ).toBeNull();
    expect(
      alignedBenchMark(mark, match, session, video, [
        { ...segment, running: false },
      ]),
    ).toBeNull();
    expect(
      alignedBenchMark(mark, match, { ...session, is_primary: false }, video, [
        segment,
      ]),
    ).toBeNull();
  });
  it("never automatically matches events or counts a linked goal after a canonical correction", () => {
    expect(matchingBenchEvents(mark, match, session, [event], [])).toEqual([
      event,
    ]);
    expect(
      matchingBenchEvents(
        mark,
        match,
        session,
        [event],
        [{ ...mark, id: "other", event_id: event.id }],
      ),
    ).toEqual([]);
    expect(
      benchGoal(
        { ...mark, event_id: event.id },
        [event],
        [row("shot", { event_id: event.id, result: "miss" })],
      ),
    ).toBe(false);
    expect(benchGoal(mark, [], [])).toBe(true);
    expect(shootingSide({ ...mark, kind: "save" })).toBe("away");
  });
});
