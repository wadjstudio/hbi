import { z } from "zod";

const key = z.uuid();
const title = z.string().trim().min(1).max(180);
export const coachingContracts = {
  practice_sessions: z.object({
    team_id: key,
    title,
    starts_at: z.iso.datetime({ offset: true }),
  }),
  practice_blocks: z.object({
    session_id: key,
    title,
    minutes: z.number().int().min(1).max(300),
    position: z.number().int().nonnegative(),
    clip_id: key.nullish(),
    tactic_id: key.nullish(),
  }),
  practice_attendance: z.object({
    session_id: key,
    player_id: key,
    availability: z.enum(["unknown", "available", "declined"]).optional(),
    attendance: z.enum(["unmarked", "present", "absent"]).optional(),
  }),
  development_goals: z.object({
    team_id: key,
    title,
    player_id: key.nullish(),
    clip_id: key.nullish(),
    review_clip_id: key.nullish(),
    status: z.enum(["open", "improved", "working", "insufficient"]).optional(),
  }),
  bench_marks: z.object({
    captured_at: z.iso.datetime({ offset: true }).nullish(),
    clock_known: z.boolean().optional(),
    match_id: key,
    period: z.number().int().min(1).max(6),
    clock_ms: z.number().int().nonnegative(),
    kind: z.enum([
      "mark",
      "goal",
      "shot",
      "save",
      "loss",
      "substitution",
      "suspension",
    ]),
    side: z.enum(["home", "away"]),
    player_id: key.nullish(),
    goalkeeper_id: key.nullish(),
    event_id: key.nullish(),
    clip_id: key.nullish(),
    shot_result: z
      .enum(["goal", "save", "miss", "blocked", "unknown"])
      .nullish(),
    shot_zone: z.string().nullish(),
  }),
};

export function videoTimeForMark(
  segments: Record<string, unknown>[],
  period: unknown,
  clockMs: number,
) {
  const hits = segments.filter(
    (v) =>
      v.running === true &&
      v.period === period &&
      clockMs >= Number(v.clock_start_ms) &&
      clockMs <
        Number(v.clock_start_ms) +
          Number(v.video_end_ms) -
          Number(v.video_start_ms),
  );
  const segment = hits.length === 1 ? hits[0] : undefined;
  return segment
    ? Number(segment.video_start_ms) + clockMs - Number(segment.clock_start_ms)
    : null;
}
