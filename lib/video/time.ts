import { n, type Row } from "@/types/workspace";
export function matchClock(
  rows: Row[],
  ms: number,
): { period: number; clockMs: number } | null {
  if (!Number.isFinite(ms)) return null;
  const hits = rows.filter(
    (r) => n(r.video_start_ms) <= ms && ms < n(r.video_end_ms),
  );
  if (hits.length !== 1) return null;
  const r = hits[0];
  if (!r) return null;
  return {
    period: n(r.period),
    clockMs: Math.round(
      n(r.clock_start_ms) + (r.running ? ms - n(r.video_start_ms) : 0),
    ),
  };
}
export function formatTime(ms: number): string {
  const safe = Number.isFinite(ms) ? Math.max(0, Math.floor(ms / 1000)) : 0;
  return `${Math.floor(safe / 60)}:${String(safe % 60).padStart(2, "0")}`;
}
