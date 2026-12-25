import { describe, expect, it } from "vitest";
import { buildMatchStories, currentStreak } from "@/features/analysis/match-stories";
import { buildMomentumBuckets } from "@/components/workspace/bench-momentum";
import type { Row } from "@/types/workspace";

const mark = (id: string, kind: string, side: "home" | "away", period: number, min: number): Row => ({
  id,
  organization_id: "org-1",
  kind,
  side,
  period,
  clock_ms: min * 60000,
  clock_known: true,
  shot_result: kind === "goal" || kind === "save" ? kind : null,
});

describe("match-stories", () => {
  it("returns empty when fewer than 3 marks exist", () => {
    expect(buildMatchStories([mark("1", "goal", "home", 1, 2)], "home")).toEqual([]);
  });

  it("detects unanswered scoring runs, save streaks, and turnover clusters", () => {
    const marks = [
      mark("1", "goal", "home", 1, 2),
      mark("2", "goal", "home", 1, 4),
      mark("3", "goal", "home", 1, 6),
      mark("4", "save", "home", 1, 7),
      mark("5", "save", "home", 1, 8),
      mark("6", "loss", "home", 1, 10),
      mark("7", "loss", "home", 1, 12),
      mark("8", "loss", "home", 1, 14),
    ];
    const stories = buildMatchStories(marks, "home");
    expect(stories.map((s) => s.id)).toEqual(["scoring-run", "save-streak", "turnover-cluster"]);
  });

  it("detects active goal streak from latest marks", () => {
    const marks = [
      mark("1", "goal", "away", 1, 1),
      mark("2", "goal", "home", 1, 3),
      mark("3", "goal", "home", 1, 5),
      mark("4", "goal", "home", 1, 7),
    ];
    expect(currentStreak(marks, "home")).toEqual({ kind: "goal", count: 3 });
  });
});

describe("buildMomentumBuckets", () => {
  it("scores own goals +2, opponent goals -2, saves +1, losses -1 in the last 10m window", () => {
    const marks = [
      mark("1", "goal", "home", 1, 2),
      mark("2", "save", "home", 1, 2),
      mark("3", "goal", "away", 1, 5),
      mark("4", "loss", "home", 1, 5),
    ];
    const buckets = buildMomentumBuckets(marks, "home", 1, 9 * 60000);
    expect(buckets).toHaveLength(10);
    expect(buckets[2]).toBe(3);
    expect(buckets[5]).toBe(-3);
  });
});
