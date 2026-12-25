import { n, s, type Row } from "@/types/workspace";
import { videoTimeForMark } from "./coaching-contracts";

export function suspensionRemaining(mark: Row, period: number, clockMs: number, periodEnds: Record<number, number> = {}) {
  const startPeriod = n(mark.period);
  if (mark.clock_known === false || mark.kind !== "suspension" || startPeriod < 1 || startPeriod > period) return 0;
  let playedMs = clockMs - n(mark.clock_ms);
  for (let p = startPeriod; p < period; p++) {
    const end = periodEnds[p];
    if (typeof end !== "number" || !Number.isFinite(end) || end <= 0 || (p === startPeriod && end < n(mark.clock_ms))) return 0;
    playedMs += end;
  }
  return playedMs < 0 ? 0 : Math.max(0, 120000 - playedMs);
}

export const shotZones = [
  ["lw", "الجناح الأيسر", "Left wing"],
  ["nine_meter_left", "٩م يسار", "Left 9m"],
  ["nine_meter_center", "٩م وسط", "Center 9m"],
  ["nine_meter_right", "٩م يمين", "Right 9m"],
  ["rw", "الجناح الأيمن", "Right wing"],
  ["pivot_center", "الدائرة", "Pivot"],
  ["seven_meter", "٧م", "7m"],
] as const;

export function benchResult(mark: Row) {
  return (
    s(mark.shot_result) ||
    (mark.kind === "goal"
      ? "goal"
      : mark.kind === "save"
        ? "save"
        : mark.kind === "shot"
          ? "unknown"
          : "")
  );
}

export function shootingSide(mark: Row) {
  return mark.kind === "save"
    ? mark.side === "home"
      ? "away"
      : "home"
    : s(mark.side);
}

export function benchGoal(mark: Row, events: Row[], shots: Row[]) {
  if (mark.event_id) {
    const event = events.find((e) => e.id === mark.event_id);
    if (event)
      return (
        shots.find((v) => v.event_id === event.id)?.result === "goal" ||
        (!shots.some((v) => v.event_id === event.id) &&
          event.event_type === "goal")
      );
  }
  return benchResult(mark) === "goal";
}

export function alignedBenchMark(
  mark: Row,
  match: Row,
  session: Row,
  video: Row,
  segments: Row[],
  reviewedVideoMs?: number,
) {
  if (
    session.match_id !== match.id ||
    !session.is_primary ||
    session.video_id !== video.id ||
    video.match_id !== match.id ||
    mark.match_id !== match.id ||
    [mark, session, video].some(
      (r) => r.organization_id !== match.organization_id,
    )
  )
    return null;
  let at = reviewedVideoMs ?? null;
  if (reviewedVideoMs === undefined && mark.clock_known !== false) {
    at = videoTimeForMark(
      segments.filter(
        (v) =>
          v.analysis_session_id === session.id &&
          v.organization_id === match.organization_id,
      ),
      mark.period,
      n(mark.clock_ms),
    );
  }
  const elapsed = n(video.duration_ms);
  if (at === null || !Number.isSafeInteger(at) || at < 0 || at >= elapsed || !Number.isFinite(elapsed))
    return null;
  return {
    at,
    start: Math.max(0, at - 8000),
    end: Math.min(elapsed, at + 4000),
  };
}

export function matchingBenchEvents(
  mark: Row,
  match: Row,
  session: Row,
  events: Row[],
  marks: Row[],
) {
  const team = match[shootingSide(mark) + "_team_id"];
  return events
    .filter(
      (e) =>
        e.organization_id === match.organization_id &&
        e.analysis_session_id === session.id &&
        e.match_id === match.id &&
        e.team_id === team &&
        e.period === mark.period &&
        !marks.some((m) => m.id !== mark.id && m.event_id === e.id),
    )
    .filter((e) =>
      benchResult(mark)
        ? [
            "shot",
            "goal",
            "save",
            "miss",
            "blocked_shot",
            "seven_meter_shot",
          ].includes(s(e.event_type))
        : mark.kind === "loss"
          ? e.event_type === "turnover"
          : mark.kind === "suspension"
            ? e.event_type === "two_minute_penalty"
            : false,
    )
    .sort(
      (a, b) =>
        Math.abs(n(a.match_clock_ms) - n(mark.clock_ms)) -
        Math.abs(n(b.match_clock_ms) - n(mark.clock_ms)),
    );
}
