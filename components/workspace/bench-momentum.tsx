"use client";

import { benchGoal, shootingSide } from "@/features/analysis/bench-evidence";
import type { Row } from "@/types/workspace";
import styles from "./bench.module.css";

export function buildMomentumBuckets(
  marks: Row[],
  ownSide: "home" | "away",
  period: number,
  elapsedMs: number,
  events: Row[] = [],
  shots: Row[] = [],
  windowMinutes = 10,
): number[] {
  const bucketCount = windowMinutes;
  const endMin = Math.max(windowMinutes - 1, Math.floor(elapsedMs / 60000));
  const startMin = endMin - windowMinutes + 1;
  const buckets = Array.from({ length: bucketCount }, () => 0);

  for (const m of marks) {
    if (Number(m.period) !== period || m.clock_known === false) continue;
    const min = Math.floor(Number(m.clock_ms) / 60000);
    const idx = min - startMin;
    if (idx < 0 || idx >= bucketCount) continue;
    if (benchGoal(m, events, shots)) {
      buckets[idx] = (buckets[idx] ?? 0) + (shootingSide(m) === ownSide ? 2 : -2);
    } else if (m.kind === "save") {
      buckets[idx] = (buckets[idx] ?? 0) + (m.side === ownSide ? 1 : -1);
    } else if (m.kind === "loss") {
      buckets[idx] = (buckets[idx] ?? 0) + (m.side === ownSide ? -1 : 1);
    }
  }
  return buckets;
}

export function BenchMomentum({
  marks,
  ownSide,
  period,
  elapsedMs,
  events,
  shots,
  lang,
  onSelect,
}: {
  marks: Row[];
  ownSide: "home" | "away";
  period: number;
  elapsedMs: number;
  events: Row[];
  shots: Row[];
  lang: "ar" | "en";
  onSelect?: () => void;
}) {
  const buckets = buildMomentumBuckets(marks, ownSide, period, elapsedMs, events, shots);
  const maxAbs = Math.max(2, ...buckets.map((v) => Math.abs(v)));
  const hasActivity = buckets.some((v) => v !== 0);
  const net = buckets.reduce((sum, v) => sum + v, 0);

  const label =
    lang === "ar"
      ? `الزخم آخر 10 دقائق: ${net > 0 ? `+${net} لصالحنا` : net < 0 ? `${net} ضدنا` : "متعادل"}`
      : `Momentum (last 10m): ${net > 0 ? `+${net} us` : net < 0 ? `${net} them` : "even"}`;

  return (
    <button
      type="button"
      className={styles.momentumCard}
      onClick={onSelect}
      aria-label={label}
    >
      <div className={styles.momentumHeader}>
        <span>{lang === "ar" ? "الزخم (آخر 10 دقائق)" : "Momentum (last 10m)"}</span>
        <strong
          dir="ltr"
          className={
            net > 0
              ? styles.momentumUp
              : net < 0
                ? styles.momentumDown
                : styles.momentumEven
          }
        >
          {net > 0 ? `+${net}` : net}
        </strong>
      </div>
      {hasActivity ? (
        <svg
          className={styles.momentumSvg}
          viewBox="0 0 200 40"
          preserveAspectRatio="none"
          aria-hidden="true"
        >
          <line x1="0" y1="20" x2="200" y2="20" stroke="#2c4a58" strokeWidth="1" strokeDasharray="3 3" />
          {buckets.map((val, i) => {
            const x = i * 20 + 3;
            const w = 14;
            if (val === 0) {
              return <rect key={i} x={x} y={19} width={w} height={2} rx={1} fill="#365363" />;
            }
            const h = Math.max(4, Math.round((Math.abs(val) / maxAbs) * 18));
            const y = val > 0 ? 20 - h : 20;
            const fill = val > 0 ? "#11d3d7" : "#ff6b6b";
            return <rect key={i} x={x} y={y} width={w} height={h} rx={2.5} fill={fill} />;
          })}
        </svg>
      ) : (
        <small className={styles.momentumEmpty}>
          {lang === "ar"
            ? "سجّل هدفًا أو تصديًا أو فقدًا لبدء مؤشر الزخم."
            : "Record a goal, save, or turnover to start momentum."}
        </small>
      )}
    </button>
  );
}
