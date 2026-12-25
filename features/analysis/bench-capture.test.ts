import { describe, expect, it } from "vitest";
import { alignedBenchMark } from "./bench-evidence";

describe("bench capture without a running match clock", () => {
  const match = { id: "match", organization_id: "club" };
  const mark = {
    id: "mark", organization_id: "club", match_id: "match", period: 1,
    clock_ms: 0, clock_known: false, captured_at: "2026-12-22T10:00:00.000Z",
  };
  const session = {
    id: "review", organization_id: "club", match_id: "match",
    is_primary: true, video_id: "video",
  };
  const video = { id: "video", organization_id: "club", match_id: "match", duration_ms: 18000 };

  it("requires a reviewed video time and keeps the evidence inside the source", () => {
    expect(alignedBenchMark(mark, match, session, video, [])).toBeNull();
    expect(alignedBenchMark(mark, match, session, video, [], 2000)).toEqual({
      at: 2000, start: 0, end: 6000,
    });
    expect(alignedBenchMark(mark, match, session, video, [], 17000)?.end).toBe(18000);
    expect(alignedBenchMark(mark, match, session, video, [], 18000)).toBeNull();
  });

  it("rejects a manually selected time on a different fixture or alternate session", () => {
    expect(alignedBenchMark(mark, match, session, { ...video, match_id: "other" }, [], 2000)).toBeNull();
    expect(alignedBenchMark(mark, match, { ...session, is_primary: false }, video, [], 2000)).toBeNull();
  });
});
