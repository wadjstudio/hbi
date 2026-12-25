import { benchGoal, benchResult, shootingSide } from "./bench-evidence";
import type { Row } from "@/types/workspace";

export type MatchStory = {
  id: string;
  tone: "positive" | "warning" | "neutral";
  ar: string;
  en: string;
};

export function buildMatchStories(
  marks: Row[],
  ownSide: "home" | "away",
  events: Row[] = [],
  shots: Row[] = [],
): MatchStory[] {
  if (marks.length < 3) return [];
  const stories: MatchStory[] = [];
  const otherSide = ownSide === "home" ? "away" : "home";
  const ordered = [...marks].sort(
    (a, b) => Number(a.period) - Number(b.period) || Number(a.clock_ms) - Number(b.clock_ms),
  );

  // 1. Best scoring run (consecutive own goals without conceding)
  let run = 0;
  let bestRun = 0;
  let bestRunEndMs = 0;
  let bestRunPeriod = 1;
  for (const m of ordered) {
    if (!benchGoal(m, events, shots)) continue;
    if (shootingSide(m) === ownSide) {
      run += 1;
      if (run > bestRun) {
        bestRun = run;
        bestRunEndMs = Number(m.clock_ms);
        bestRunPeriod = Number(m.period);
      }
    } else {
      run = 0;
    }
  }
  if (bestRun >= 3) {
    const min = Math.floor(bestRunEndMs / 60000);
    stories.push({
      id: "scoring-run",
      tone: "positive",
      ar: `أقوى سلسلة هجومية: ${bestRun} أهداف متتالية لنا (شوط ${bestRunPeriod} حتى د. ${min}).`,
      en: `Best scoring run: ${bestRun} unanswered goals (P${bestRunPeriod} through ${min}′).`,
    });
  }

  // 2. Goalkeeper save streak or total
  let saveRun = 0;
  let bestSaveRun = 0;
  let totalSaves = 0;
  for (const m of ordered) {
    const result = benchResult(m);
    if (m.kind === "save" || result === "save") {
      if (m.side === ownSide) {
        totalSaves += 1;
        saveRun += 1;
        if (saveRun > bestSaveRun) bestSaveRun = saveRun;
      }
    } else if (benchGoal(m, events, shots) && shootingSide(m) === otherSide) {
      saveRun = 0;
    }
  }
  if (bestSaveRun >= 2) {
    stories.push({
      id: "save-streak",
      tone: "positive",
      ar: `سلسلة تصديات مميزة: ${bestSaveRun} تصديات متتالية لحارسنا (${totalSaves} إجمالًا).`,
      en: `Goalkeeper streak: ${bestSaveRun} consecutive saves (${totalSaves} total).`,
    });
  }

  // 3. Turnover cluster within 5 minutes
  const ownLosses = ordered.filter(
    (m) => m.kind === "loss" && m.side === ownSide && m.clock_known !== false,
  );
  let maxCluster = 0;
  let clusterStartMin = 0;
  let clusterPeriod = 1;
  for (let i = 0; i < ownLosses.length; i += 1) {
    const base = ownLosses[i]!;
    const windowCount = ownLosses.filter(
      (x) =>
        Number(x.period) === Number(base.period) &&
        Number(x.clock_ms) >= Number(base.clock_ms) &&
        Number(x.clock_ms) - Number(base.clock_ms) <= 5 * 60 * 1000,
    ).length;
    if (windowCount > maxCluster) {
      maxCluster = windowCount;
      clusterStartMin = Math.floor(Number(base.clock_ms) / 60000);
      clusterPeriod = Number(base.period);
    }
  }
  if (maxCluster >= 3) {
    stories.push({
      id: "turnover-cluster",
      tone: "warning",
      ar: `انتبه لفقد الكرة: ${maxCluster} مرات خلال 5 دقائق (شوط ${clusterPeriod} من د. ${clusterStartMin}).`,
      en: `Turnover cluster: ${maxCluster} turnovers in 5 min (P${clusterPeriod} from ${clusterStartMin}′).`,
    });
  }

  // 4. Suspension summary if no 3rd insight yet
  if (stories.length < 3) {
    const ownSusp = ordered.filter((m) => m.kind === "suspension" && m.side === ownSide).length;
    const oppSusp = ordered.filter((m) => m.kind === "suspension" && m.side === otherSide).length;
    if (ownSusp + oppSusp > 0) {
      stories.push({
        id: "suspensions",
        tone: ownSusp > oppSusp ? "warning" : "neutral",
        ar: `الإيقافات (2 د): لنا ${ownSusp} · علينا ${oppSusp}.`,
        en: `2-min suspensions: us ${ownSusp} · opponent ${oppSusp}.`,
      });
    }
  }

  return stories.slice(0, 3);
}

export function currentStreak(
  marks: Row[],
  ownSide: "home" | "away",
  events: Row[] = [],
  shots: Row[] = [],
): { kind: "goal" | "save" | null; count: number } {
  const ordered = [...marks].sort(
    (a, b) => Number(b.period) - Number(a.period) || Number(b.clock_ms) - Number(a.clock_ms),
  );
  let goalCount = 0;
  for (const m of ordered) {
    if (!benchGoal(m, events, shots)) continue;
    if (shootingSide(m) === ownSide) goalCount += 1;
    else break;
  }
  if (goalCount >= 3) return { kind: "goal", count: goalCount };

  let saveCount = 0;
  for (const m of ordered) {
    const r = benchResult(m);
    if ((m.kind === "save" || r === "save") && m.side === ownSide) {
      saveCount += 1;
    } else if (benchGoal(m, events, shots) && shootingSide(m) !== ownSide) {
      break;
    }
  }
  if (saveCount >= 3) return { kind: "save", count: saveCount };
  return { kind: null, count: 0 };
}
