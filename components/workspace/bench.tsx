"use client";
import { useState, useEffect, useRef } from "react";
import Link from "next/link";
import {
  Play,
  Pause,
  Undo2,
  Film,
  Target,
  Shield,
  CircleDot,
  ArrowLeftRight,
  Timer,
  Flag,
  Vibrate,
  Volume2,
  VolumeX,
  Sun,
  Share2,
  Sparkles,
} from "lucide-react";
import { useWorkspace } from "./provider";
import { prepareOfflineBench, readOfflineBench } from "@/features/workspace/offline-bench";
import { useAction, Panel, rowLabel } from "./controls";
import {
  benchGoal,
  benchResult,
  shootingSide,
  shotZones,
  suspensionRemaining,
} from "@/features/analysis/bench-evidence";
import { buildMatchStories, currentStreak } from "@/features/analysis/match-stories";
import { shareOrDownloadMatchCard } from "@/features/reports/match-share-card";
import {
  isHapticsEnabled,
  setHapticsEnabled,
  triggerHaptic,
} from "@/lib/native/haptics";
import {
  isAudioCueEnabled,
  playAudioCue,
  setAudioCueEnabled,
} from "@/lib/native/audio-cue";
import { BenchMomentum } from "./bench-momentum";
import { lineupSnapshot } from "@/features/players/lineup-snapshot";
import { BenchLineup } from "./bench-lineup";
import { BenchEvidence } from "./bench-evidence";
import { MatchSheet } from "./match-sheet";
import { canWrite } from "@/lib/permissions/roles";
import { formatTime } from "@/lib/video/time";
import { teamName } from "@/features/matches/coach-schedule";
import { s, type Row } from "@/types/workspace";
import styles from "./bench.module.css";

const actions = [
  ["goal", "هدف", "Goal", Target],
  ["save", "تصدي", "Save", Shield],
  ["shot", "تصويبة", "Shot", CircleDot],
  ["loss", "فقد كرة", "Turnover", Undo2],
  ["substitution", "تبديل", "Substitution", ArrowLeftRight],
  ["suspension", "إيقاف دقيقتين", "Suspension", Timer],
  ["mark", "علّم اللحظة", "Mark moment", Flag],
] as const;
type Clock = {
  periodEnds?: Record<number, number>;
  period: number;
  base: number;
  start: number | null;
  side: "home" | "away";
  undo: string;
};
function captureTimestamp(eventTime: number) {
  // Modern browsers report event timestamps relative to the page time origin.
  return Math.round(eventTime < 1e12 ? performance.timeOrigin + eventTime : eventTime);
}

function loadClock(key: string, fallback: Clock): Clock {
  try {
    const c = JSON.parse(localStorage.getItem(key) || "null") as Clock | null;
    if (
      c &&
      Number.isInteger(c.period) &&
      c.period >= 1 &&
      c.period <= 6 &&
      Number.isFinite(c.base) &&
      c.base >= 0 &&
      (c.start === null ||
        (Number.isFinite(c.start) && c.start <= Date.now())) &&
      (c.side === "home" || c.side === "away") &&
      typeof c.undo === "string"
    )
      return c;
  } catch {}
  return fallback;
}
export function Bench({ matchId }: { matchId: string }) {
  const w = useWorkspace(),
    match = w.list("matches").find((m) => m.id === matchId);
  if (!match)
    return <Link href="/matches">{w.t("قائمة المباريات", "Match list")}</Link>;
  return <Board key={w.org + ":" + w.user + ":" + match.id} match={match} />;
}
function Board({ match }: { match: Row }) {
  const w = useWorkspace(),
    t = w.t,
    a = useAction(),
    can = canWrite(w.role, "bench_marks");
  const marks = w
    .list("bench_marks")
    .filter((v) => v.match_id === match.id)
    .sort(
      (x, y) =>
        Number(y.period) - Number(x.period) ||
        Number(y.clock_ms) - Number(x.clock_ms) ||
        s(y.created_at).localeCompare(s(x.created_at)),
    );
  const teams = w.list("teams"),
    team = (key: string) =>
      teamName(
        teams.find((v) => v.id === match[key + "_team_id"]),
        w.lang,
      );
  const ownSide = teams.some(
    (v) => v.id === match.away_team_id && v.is_own_team,
  )
    ? "away"
    : "home";
  const key = `sesen:bench:v1:${w.org}:${w.user}:${match.id}`;
  const [clock, setClock] = useState(() =>
    loadClock(key, {
      period: Number(marks[0]?.period) || 1,
      base: Number(marks[0]?.clock_ms) || 0,
      start: null,
      side: ownSide,
      undo: "",
    }),
  );
  const [detailed, setDetailed] = useState(false);
  const [arenaMode, setArenaMode] = useState(() => {
    try { return localStorage.getItem("sesen:bench:arena") === "1"; } catch { return false; }
  });
  const [hapticsOn, setHapticsOn] = useState(() => isHapticsEnabled());
  const [audioOn, setAudioOn] = useState(() => isAudioCueEnabled());
  const [filter, setFilter] = useState<"all" | "goal" | "save" | "loss" | "suspension">("all");
  const [shareMsg, setShareMsg] = useState("");
  const [toast, setToast] = useState<{ id: string; label: string; key: number } | null>(null);
  const [scorePopSide, setScorePopSide] = useState<"home" | "away" | null>(null);
  const alertedSuspensions = useRef<Set<string>>(new Set());
  const latestMarksRef = useRef<HTMLDivElement>(null);
  const toastTimerRef = useRef<number | null>(null);
  const toastSeqRef = useRef(0);
  const [prepared, setPrepared] = useState(() => {
    const grant = readOfflineBench();
    return grant?.match === match.id && grant.org === w.org && grant.user === w.user;
  });
  const [now, setNow] = useState(Date.now);
  const [player, setPlayer] = useState("");
  const [editing, setEditing] = useState("");
  useEffect(() => {
    if (clock.start === null) return;
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
  }, [clock.start]);
  useEffect(() => {
    try {
      localStorage.setItem(key, JSON.stringify(clock));
    } catch {}
  }, [key, clock]);
  const elapsed =
    clock.base + (clock.start === null ? 0 : Math.max(0, now - clock.start));
  const sessions = w
    .list("analysis_sessions")
    .filter((v) => v.match_id === match.id && v.is_primary);
  const session = sessions[0];
  const roster = w.list("match_roster").filter((v) => v.match_id === match.id);
  const selectedTeam = s(match[clock.side + "_team_id"]);
  const snapshot = lineupSnapshot(
    { organizationId: w.org, matchId: match.id, sessionId: session?.id || "" },
    selectedTeam,
    { period: clock.period, clockMs: elapsed },
    { roster, intervals: w.list("on_court_intervals") },
  );
  const activePlayers = snapshot.active
    .map((v) => w.list("players").find((p) => p.id === v.player_id))
    .filter((p): p is Row => Boolean(p));
  const events = w.list("events"),
    shots = w.list("shot_attempts");
  const score = (side: string) =>
    marks.filter((v) => shootingSide(v) === side && benchGoal(v, events, shots))
      .length;
  const suspensions = marks
    .map(mark => ({mark, remaining: suspensionRemaining(mark, clock.period, elapsed, clock.periodEnds ?? {})}))
    .filter(v => v.remaining > 0);
  const otherSide = ownSide === "home" ? "away" : "home";
  const streak = currentStreak(marks, ownSide, events, shots);
  const stories = buildMatchStories(marks, ownSide, events, shots);
  const filteredMarks = marks.filter((m) => {
    if (filter === "all") return true;
    if (filter === "goal") return benchGoal(m, events, shots);
    if (filter === "save") return m.kind === "save" || benchResult(m) === "save";
    return m.kind === filter;
  });

  useEffect(() => {
    for (const { mark, remaining } of suspensions) {
      if (remaining > 0 && remaining <= 3000 && !alertedSuspensions.current.has(mark.id)) {
        alertedSuspensions.current.add(mark.id);
        triggerHaptic("warning");
        playAudioCue("warning");
      }
    }
  }, [suspensions]);

  useEffect(() => () => {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
  }, []);

  function showUndoToast(id: string, label: string) {
    if (toastTimerRef.current != null) window.clearTimeout(toastTimerRef.current);
    setToast({ id, label, key: ++toastSeqRef.current });
    toastTimerRef.current = window.setTimeout(() => setToast(null), 5000);
  }

  function recordMark(
    capturedAt: number,
    kind: (typeof actions)[number][0],
    side: Clock["side"],
    assignPlayer = false,
  ) {
    const clockMs = clock.base + (clock.start === null ? 0 : Math.max(0, capturedAt - clock.start));
    if (kind === "goal") {
      triggerHaptic("goal");
      playAudioCue("goal");
      setScorePopSide(side);
      window.setTimeout(() => setScorePopSide(null), 320);
    } else if (kind === "save") {
      triggerHaptic("save");
      playAudioCue("save");
    } else if (kind === "loss" || kind === "suspension") {
      triggerHaptic("warning");
    } else {
      triggerHaptic("tap");
    }
    void a.run(async () => {
      const row = await w.save("bench_marks", {
        match_id: match.id,
        kind,
        period: clock.period,
        side,
        player_id:
          assignPlayer &&
          activePlayers.some((p) => p.id === player) &&
          (kind !== "save" || snapshot.active.some((v) => v.player_id === player && v.position === "GK"))
            ? player
            : null,
        ...(kind === "goal" || kind === "save" || kind === "shot"
          ? { shot_result: kind === "shot" ? "unknown" : kind }
          : {}),
        clock_ms: clockMs,
        captured_at: new Date(capturedAt).toISOString(),
        clock_known: clock.start !== null || (detailed && clock.base > 0),
      });
      setClock((c) => ({ ...c, undo: row.id }));
      const actionLabel = actions.find((x) => x[0] === kind);
      const text =
        kind === "goal"
          ? side === ownSide
            ? t("تم تسجيل هدف لنا", "Goal recorded for us")
            : t("تم تسجيل هدف علينا", "Goal recorded against")
          : t(`تم تسجيل ${actionLabel?.[1] ?? ""}`, `Recorded ${actionLabel?.[2] ?? kind}`);
      showUndoToast(row.id, text);
    });
  }

  async function undoMarkById(id: string) {
    const row = marks.find((m) => m.id === id);
    if (!row) return;
    if (row.event_id || row.clip_id) {
      triggerHaptic("error");
      throw new Error(
        t(
          "العلامة مرتبطة بدليل؛ صحح الحدث من الفيديو.",
          "This mark has evidence; correct the event in video review.",
        ),
      );
    }
    await w.save("bench_marks", row, true);
    triggerHaptic("undo");
    playAudioCue("undo");
    setToast(null);
    setClock((c) => (c.undo === id ? { ...c, undo: "" } : c));
  }

  return (
    <div className={`${styles.bench} ${arenaMode ? styles.arena : ""}`}>
      <div className={styles.scoreboard}>
        <div className={styles.score}>
          <div>
            <span>{team("home")}</span>
            <strong
              data-testid="bench-home-score"
              dir="ltr"
              className={scorePopSide === "home" ? styles.scorePop : undefined}
            >
              {score("home")}
            </strong>
          </div>
          <span aria-hidden="true">—</span>
          <div>
            <span>{team("away")}</span>
            <strong
              data-testid="bench-away-score"
              dir="ltr"
              className={scorePopSide === "away" ? styles.scorePop : undefined}
            >
              {score("away")}
            </strong>
          </div>
        </div>
        {streak.kind && (
          <div className={styles.streakBadge} role="status">
            <Sparkles size={14} aria-hidden="true" />
            <span>
              {streak.kind === "goal"
                ? t(`سلسلة ${streak.count} أهداف متتالية لنا`, `${streak.count} unanswered goals`)
                : t(`سلسلة ${streak.count} تصديات متتالية`, `${streak.count} consecutive saves`)}
            </span>
          </div>
        )}
        <small>
          {t("الأهداف المسجّلة على الدكة", "Goals marked on bench")}
          {" · "}
          {w.online ? t("متصل", "Online") : t("حفظ محلي", "Offline")} ·{" "}
          {w.pending.length} {t("بانتظار المزامنة", "pending")}
        </small>
        <div className={styles.clock}>
          <strong dir="ltr">{formatTime(elapsed)}</strong>
          <button
            disabled={!can || a.busy}
            onClick={() => {
              const ts = Date.now();
              setNow(ts);
              setClock((c) =>
                c.start === null
                  ? { ...c, start: ts }
                  : { ...c, base: c.base + ts - c.start, start: null },
              );
            }}
          >
            {clock.start === null ? <Play size={22} /> : <Pause size={22} />}
            <span>
              {clock.start === null
                ? t("تشغيل الساعة", "Start clock")
                : t("إيقاف الساعة", "Pause clock")}
            </span>
          </button>
        </div>
        <div className={styles.sideChoice} hidden={!detailed}>
          {(["home", "away"] as const).map((k) => (
            <button
              key={k}
              disabled={!can || a.busy}
              aria-pressed={clock.side === k}
              onClick={() => {
                setPlayer("");
                setClock((c) => ({ ...c, side: k }));
              }}
            >
              {team(k)}
            </button>
          ))}
        </div>
        {suspensions.map(({mark: v, remaining}) => (
          <small key={v.id}>
            {team(s(v.side))} · {t("إيقاف", "Suspension")} ·{" "}
            {formatTime(remaining)}{" "}
            {t("متبقية", "remaining")}
          </small>
        ))}
      </div>
      <div className={styles.benchTools} aria-label={t("أدوات الدكة", "Bench tools")}>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={arenaMode}
          onClick={() => {
            const next = !arenaMode;
            setArenaMode(next);
            try { localStorage.setItem("sesen:bench:arena", next ? "1" : "0"); } catch {}
            triggerHaptic("tap");
          }}
        >
          <Sun size={15} aria-hidden="true" />
          {t("وضع الصالة", "Arena mode")}
        </button>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={hapticsOn}
          onClick={() => {
            const next = !hapticsOn;
            setHapticsOn(next);
            setHapticsEnabled(next);
            if (next) triggerHaptic("tap");
          }}
        >
          <Vibrate size={15} aria-hidden="true" />
          {t("الاهتزاز", "Haptics")}
        </button>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={audioOn}
          onClick={() => {
            const next = !audioOn;
            setAudioOn(next);
            setAudioCueEnabled(next);
            if (next) playAudioCue("save");
          }}
        >
          {audioOn ? <Volume2 size={15} aria-hidden="true" /> : <VolumeX size={15} aria-hidden="true" />}
          {t("الصوت", "Sound")}
        </button>
        <button
          type="button"
          className={styles.toolChip}
          disabled={marks.length === 0}
          onClick={() => {
            setShareMsg("");
            void a.run(async () => {
              const result = await shareOrDownloadMatchCard({
                homeName: team("home"),
                awayName: team("away"),
                homeScore: score("home"),
                awayScore: score("away"),
                period: clock.period,
                clockText: formatTime(elapsed),
                dateText: new Date().toLocaleDateString(w.lang === "ar" ? "ar-EG" : "en-GB"),
                saves: marks.filter((m) => (m.kind === "save" || benchResult(m) === "save") && m.side === ownSide).length,
                turnovers: marks.filter((m) => m.kind === "loss" && m.side === ownSide).length,
                suspensions: marks.filter((m) => m.kind === "suspension").length,
                marksCount: marks.length,
              });
              triggerHaptic("save");
              setShareMsg(
                result === "shared"
                  ? t("تمت مشاركة الملخّص.", "Summary shared.")
                  : t("تم حفظ صورة الملخّص.", "Summary image saved."),
              );
            });
          }}
        >
          <Share2 size={15} aria-hidden="true" />
          {t("شارك الملخص", "Share summary")}
        </button>
      </div>
      {shareMsg && <small role="status">{shareMsg}</small>}
      <BenchMomentum
        marks={marks}
        ownSide={ownSide}
        period={clock.period}
        elapsedMs={elapsed}
        events={events}
        shots={shots}
        lang={w.lang}
        onSelect={() => latestMarksRef.current?.scrollIntoView({ behavior: "smooth", block: "start" })}
      />
      <fieldset className={styles.controls} disabled={!can || a.busy}>
        {detailed && activePlayers.length > 0 && (
          <div className={styles.playerChoice}>
            <button aria-pressed={!player} onClick={() => setPlayer("")}>
              {t("بدون لاعب", "No player")}
            </button>
            {activePlayers.map((p) => (
              <button
                key={p.id}
                aria-pressed={player === p.id}
                onClick={() => setPlayer(p.id)}
              >
                {s(p.shirt_number)} · {rowLabel(p)}
              </button>
            ))}
          </div>
        )}
        <div className={styles.actions}>
          <button data-kind="mark" onClick={(event) => recordMark(captureTimestamp(event.timeStamp), "mark", detailed ? clock.side : ownSide)}>
            <Flag size={24} />
            {t("علّم اللحظة", "Mark moment")}
          </button>
          {detailed ? actions.filter(([kind]) => kind !== "mark").map(([kind, ar, en, Icon]) => (
            <button key={kind} data-kind={kind} onClick={(event) => recordMark(captureTimestamp(event.timeStamp), kind, clock.side, true)}>
              <Icon size={23} />
              {t(ar, en)}
            </button>
          )) : (
            <>
              <button data-kind="goal" onClick={(event) => recordMark(captureTimestamp(event.timeStamp), "goal", ownSide)}>
                <Target size={23} />{t("هدف لنا", "Our goal")}
              </button>
              <button data-kind="goal-against" onClick={(event) => recordMark(captureTimestamp(event.timeStamp), "goal", otherSide)}>
                <Target size={23} />{t("هدف علينا", "Their goal")}
              </button>
              <button data-kind="save" onClick={(event) => recordMark(captureTimestamp(event.timeStamp), "save", ownSide)}>
                <Shield size={23} />{t("تصدي", "Save")}
              </button>
              <button data-kind="loss" onClick={(event) => recordMark(captureTimestamp(event.timeStamp), "loss", ownSide)}>
                <Undo2 size={23} />{t("فقد كرة", "Turnover")}
              </button>
            </>
          )}
        </div>
        <button
          type="button"
          className={styles.undo}
          disabled={!marks.some((m) => m.id === clock.undo)}
          onClick={() => void a.run(() => undoMarkById(clock.undo))}
        >
          <Undo2 size={18} />
          {t("تراجع عن آخر إدخال", "Undo my last mark")}
        </button>
      </fieldset>
      <button type="button" className={styles.modeButton} aria-expanded={detailed} onClick={() => setDetailed(!detailed)}>
        {detailed ? t("العودة للوضع السريع", "Back to quick mode") : t("التشكيل والتبديلات والتسجيل المفصّل", "Lineup, substitutions and detailed recording")}
      </button>
      {detailed && <BenchLineup
        key={selectedTeam}
        match={match}
        side={clock.side}
        period={clock.period}
        clockMs={elapsed}
      />}
      {can && w.online && w.source === "server" && (
        <section className={styles.details}>
          <button type="button" disabled={a.busy} onClick={() => void a.run(async () => {
            await prepareOfflineBench({ user: w.user, org: w.org, role: w.role, match: match.id });
            setPrepared(true);
          })}>
            {a.busy
              ? t("جارٍ التجهيز…", "Preparing…")
              : t("جهّز الدكة للعمل دون إنترنت", "Prepare bench for offline use")}
          </button>
          {prepared && (
            <p role="status">{t("الدكة جاهزة على الجهاز لمدة ٢٤ ساعة.", "Bench ready on this device for 24 hours.")}{" "}
              <a href="/mobile-bench">{t("افتح الدكة على الموبايل", "Open mobile bench")}</a>
            </p>
          )}
        </section>
      )}
      {a.error && <p role="alert">{a.error}</p>}
      <details className={styles.details}>
        <summary>
          {t("ضبط ساعة الشوط", "Set period clock")} · {clock.period}
        </summary>
        <fieldset disabled={!can || clock.start !== null || a.busy}>
          <label>
            {t("الشوط", "Period")}
            <input
              type="number"
              min="1"
              max="6"
              value={clock.period}
              onChange={(e) =>
                setClock((c) => ({
                  ...c,
                  period: Math.max(1, Math.min(6, Number(e.target.value))),
                  base: 0,
                }))
              }
            />
          </label>
          <label>
            {t("ضبط الوقت بالثواني", "Set time in seconds")}
            <input
              type="number"
              min="0"
              max="7200"
              value={Math.floor(clock.base / 1000)}
              onChange={(e) =>
                setClock((c) => ({
                  ...c,
                  base:
                    Math.max(0, Math.min(7200, Number(e.target.value))) * 1000,
                }))
              }
            />
          </label>
        </fieldset>
        {session && clock.period < 4 && (
          <button
            disabled={!can || a.busy || clock.start !== null || elapsed <= 0}
            onClick={() =>
              void a.run(async () => {
                await w.closePeriod({
                  analysis_session_id: session.id,
                  match_id: match.id,
                  period: clock.period,
                  end_clock_ms: elapsed,
                });
                setPlayer("");
                setClock((c) => ({
                  ...c,
                  period: c.period + 1,
                periodEnds: {...c.periodEnds, [c.period]: elapsed},
                  base: 0,
                  start: null,
                }));
              })
            }
          >
            {t("إنهاء الشوط وبدء التالي", "Finish period and prepare next")}
          </button>
        )}
      </details>
      {session && (
        <Panel
          title={t("آخر خمس هجمات مكتملة", "Last five completed possessions")}
        >
          {(() => {
            const possessions = w
              .list("possessions")
              .filter(
                (p) =>
                  p.analysis_session_id === session.id &&
                  p.end_ms != null &&
                  p.review_status === "reviewed",
              )
              .sort((a, b) => Number(b.end_ms) - Number(a.end_ms))
              .slice(0, 5);
            return possessions.length ? (
              possessions.map((p) => (
                <p key={p.id}>
                  {team(p.team_id === match.home_team_id ? "home" : "away")} ·{" "}
                  {s(p.result) || t("نتيجة غير محددة", "Unknown outcome")}
                  {" · "}
                  <Link
                    href={`/matches/${match.id}?mode=analysis&at=${p.start_ms}`}
                  >
                    {t("شاهد", "Watch")}
                  </Link>
                </p>
              ))
            ) : (
              <small>
                {t(
                  "ستظهر هنا الهجمات المكتملة التي راجعها المحلل.",
                  "Completed, reviewed possessions will appear here.",
                )}
              </small>
            );
          })()}
        </Panel>
      )}
      {stories.length > 0 && (
        <Panel title={t("أبرز لحظات المباراة", "Match highlights")}>
          <div className={styles.storiesList}>
            {stories.map((item) => (
              <p
                key={item.id}
                className={`${styles.storyItem} ${
                  item.tone === "positive"
                    ? styles.storyPositive
                    : item.tone === "warning"
                      ? styles.storyWarning
                      : ""
                }`}
              >
                {t(item.ar, item.en)}
              </p>
            ))}
          </div>
        </Panel>
      )}
      <div ref={latestMarksRef} />
      <Panel
        title={t("آخر العلامات المسجّلة", "Latest recorded marks")}
        actions={<b>{filteredMarks.length}</b>}
      >
        <div className={styles.filterPills} role="group" aria-label={t("تصفية العلامات", "Filter marks")}>
          {([
            ["all", "الكل", "All"],
            ["goal", "أهداف", "Goals"],
            ["save", "تصديات", "Saves"],
            ["loss", "فقد", "Turnovers"],
            ["suspension", "إيقافات", "Suspensions"],
          ] as const).map(([key, ar, en]) => (
            <button
              key={key}
              type="button"
              className={styles.filterPill}
              aria-pressed={filter === key}
              onClick={() => setFilter(key)}
            >
              {t(ar, en)}
            </button>
          ))}
        </div>
        {filteredMarks.slice(0, 10).map((m) => {
          const label = actions.find((x) => x[0] === m.kind);
          return (
            <article key={m.id} className={styles.mark}>
              {team(s(m.side))} · {label && t(label[1], label[2])} ·{" "}
              {m.period?.toString()} / {m.clock_known === false
                ? t("وقت اللعب غير محدد", "Match clock unknown")
                : formatTime(Number(m.clock_ms))}
              {m.captured_at && (
                <small> · {new Date(s(m.captured_at)).toLocaleTimeString(w.lang, {
                  hour: "2-digit", minute: "2-digit", second: "2-digit",
                })}</small>
              )}
              {s(m.player_id) && (
                <strong>
                  {" "}
                  ·{" "}
                  {rowLabel(
                    w.list("players").find((p) => p.id === m.player_id) ?? m,
                  )}
                </strong>
              )}
              {benchResult(m) && <small> · {benchResult(m)}</small>}
              {s(m.shot_zone) && (
                <small>
                  {" "}
                  ·{" "}
                  {
                    shotZones.find((z) => z[0] === m.shot_zone)?.[
                      w.lang === "ar" ? 1 : 2
                    ]
                  }
                </small>
              )}
              {can && !m.event_id && (
                <button
                  onClick={() => setEditing(editing === m.id ? "" : m.id)}
                >
                  {t("تعديل التفاصيل", "Edit details")}
                </button>
              )}
              {editing === m.id && (
                <form
                  className="form-grid"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const f = new FormData(e.currentTarget);
                    const seconds = s(f.get("clockSeconds"));
                    void a.run(async () => {
                      await w.save("bench_marks", {
                        ...m,
                        ...(seconds !== "" ? {
                          clock_ms: Math.round(Number(seconds) * 1000),
                          clock_known: true,
                        } : {}),
                        player_id: s(f.get("player")) || null,
                        ...(benchResult(m)
                          ? {
                              shot_result: s(f.get("result")),
                              shot_zone: s(f.get("zone")) || null,
                              goalkeeper_id: s(f.get("keeper")) || null,
                            }
                          : {}),
                      });
                      setEditing("");
                    });
                  }}
                >
                  <label>
                    {t("وقت اللعب في الشوط بالثواني", "Game clock seconds in this period")}
                    <input name="clockSeconds" type="number" min="0" max="7200" step="0.001"
                      defaultValue={m.clock_known === false ? "" : Number(m.clock_ms) / 1000} />
                  </label>
                  <label>
                    {t("اللاعب", "Player")}
                    <select name="player" defaultValue={s(m.player_id)}>
                      <option value="">—</option>
                      {roster
                        .filter(
                          (r) => r.team_id === match[s(m.side) + "_team_id"],
                        )
                        .map((r) => (
                          <option key={r.id} value={s(r.player_id)}>
                            {rowLabel(
                              w
                                .list("players")
                                .find((p) => p.id === r.player_id) ?? r,
                            )}
                          </option>
                        ))}
                    </select>
                  </label>
                  {benchResult(m) && (
                    <>
                      <label>
                        {t("النتيجة", "Result")}
                        <select name="result" defaultValue={benchResult(m)}>
                          {(
                            [
                              ["goal", "هدف"],
                              ["save", "تصدي"],
                              ["miss", "إهدار"],
                              ["blocked", "حجب"],
                              ["unknown", "غير محدد"],
                            ] as const
                          ).map(([v, ar]) => (
                            <option key={v} value={v}>
                              {t(ar, v)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("منطقة التصويب", "Shot zone")}
                        <select name="zone" defaultValue={s(m.shot_zone)}>
                          <option value="">—</option>
                          {shotZones.map(([v, ar, en]) => (
                            <option key={v} value={v}>
                              {t(ar, en)}
                            </option>
                          ))}
                        </select>
                      </label>
                      <label>
                        {t("الحارس", "Goalkeeper")}
                        <select name="keeper" defaultValue={s(m.goalkeeper_id)}>
                          <option value="">—</option>
                          {roster
                            .filter(
                              (r) =>
                                r.team_id ===
                                match[
                                  (shootingSide(m) === "home"
                                    ? "away"
                                    : "home") + "_team_id"
                                ],
                            )
                            .map((r) => (
                              <option key={r.id} value={s(r.player_id)}>
                                {rowLabel(
                                  w
                                    .list("players")
                                    .find((p) => p.id === r.player_id) ?? r,
                                )}
                              </option>
                            ))}
                        </select>
                      </label>
                    </>
                  )}
                  <button disabled={a.busy}>
                    {t("حفظ التصحيح", "Save correction")}
                  </button>
                </form>
              )}
              <BenchEvidence mark={m} match={match} session={session} />
            </article>
          );
        })}
      </Panel>
      <MatchSheet match={match} />
      <Link
        href={`/matches/${match.id}?mode=analysis`}
        className={styles.analysis}
      >
        <Film size={18} />
        {t("فتح الفيديو ومعايرة الساعة", "Open video and align clock")}
      </Link>
      {toast && (
        <div key={toast.key} className={styles.undoToast} role="status" aria-live="polite">
          <div className={styles.undoToastBody}>
            <span>{toast.label}</span>
            <button
              type="button"
              className={styles.undoToastBtn}
              onClick={() => void a.run(() => undoMarkById(toast.id))}
            >
              {t("تراجع", "Undo")}
            </button>
          </div>
          <div className={styles.undoToastBar} aria-hidden="true" />
        </div>
      )}
    </div>
  );
}
