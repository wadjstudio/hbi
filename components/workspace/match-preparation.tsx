"use client";
import Link from "next/link";
import { useState } from "react";
import { CalendarDays, ClipboardList, Film, Target } from "lucide-react";
import { TeamCrest } from "@/components/brand/team-crest";
import {
  matchDate,
  teamName,
  upcomingMatches,
} from "@/features/matches/coach-schedule";
import { clubFor } from "@/features/matches/coach-directory";
import { s } from "@/types/workspace";
import { useWorkspace } from "./provider";
import { MatchSheet } from "./match-sheet";
import { BenchLineup } from "./bench-lineup";
import { VideoWorkspace } from "./video-workspace";
import styles from "./match-hub.module.css";

export function MatchEntry({
  matchId,
  initialSession,
  initialTimeMs,
  initialTab,
  forcePreparation,
  forceAnalysis,
}: {
  matchId: string;
  initialSession: string;
  initialTimeMs: number;
  initialTab: "events" | "analytics" | "clips";
  forcePreparation: boolean;
  forceAnalysis: boolean;
}) {
  const w = useWorkspace(),
    t = w.t,
    match = w.list("matches").find((m) => m.id === matchId);
  const [now] = useState(Date.now);
  const scheduled = match && upcomingMatches([match], now).length > 0;
  if (!match || forceAnalysis || (!forcePreparation && !scheduled))
    return (
      <VideoWorkspace
        matchId={matchId}
        initialSession={initialSession}
        initialTimeMs={initialTimeMs}
        initialTab={initialTab}
      />
    );
  const teams = w.list("teams");
  const home = teams.find((v) => v.id === match.home_team_id),
    away = teams.find((v) => v.id === match.away_team_id);
  const roster = w.list("match_roster").filter((r) => r.match_id === match.id);
  return (
    <div className="match-hub">
      <section className={styles.nextMatch}>
        <div className={styles.sectionHead}>
          <span className={styles.kicker}>
            <CalendarDays size={16} />
            {t("تجهيز المباراة", "Match preparation")}
          </span>
          <time>{matchDate(match.starts_at, w.lang)}</time>
        </div>
        <div className={styles.versus}>
          {[home, away]
            .map((v, i) => (
              <div key={v?.id ?? i}>
                <TeamCrest
                  name={teamName(v, w.lang)}
                  logoUrl={s(v?.logo_url) || clubFor(s(v?.name))?.logo}
                />
                <b>{teamName(v, w.lang)}</b>
                <small>
                  {i === 0 ? t("صاحب الأرض", "Home") : t("ضيف", "Away")}
                </small>
              </div>
            ))
            .flatMap((v, i) => (i === 0 ? [v, <span key="vs">VS</span>] : [v]))}
        </div>
        <p>{s(match.venue) || t("الصالة غير محددة", "Venue not set")}</p>
        <Link
          className={styles.primaryAction}
          href={`/matches/${matchId}?mode=bench`}
        >
          {t("افتح دكة المباراة", "Open match bench")}
        </Link>
      </section>
      <div className={styles.quickGrid}>
        <Link href="/opponents">
          <Target />
          <div>
            <strong>{t("دراسة الخصم", "Scout opponent")}</strong>
            <span>{t("الأنماط واللقطات", "Patterns & footage")}</span>
          </div>
        </Link>
        <Link href="/team">
          <ClipboardList />
          <div>
            <strong>{t("قائمة الفريق", "Team roster")}</strong>
            <span>{t("اختيار اللاعبين", "Review players")}</span>
          </div>
        </Link>
        <Link href="/tactics">
          <ClipboardList />
          <div>
            <strong>{t("التكتيكات", "Tactics")}</strong>
            <span>{t("جهّز خطة اللعب", "Prepare tactics")}</span>
          </div>
        </Link>
        <Link href={`/matches/${matchId}?mode=analysis`}>
          <Film />
          <div>
            <strong>{t("الفيديو والتحليل", "Video & analysis")}</strong>
            <span>
              {t("التشكيل، التسجيل والمراجعة", "Lineup, tagging & review")}
            </span>
          </div>
        </Link>
      </div>
      <section className="hbi-panel panel">
        <header>
          <h2>{t("خطة المباراة", "Game plan")}</h2>
          <small>
            {roster.length}{" "}
            {t("لاعبًا في قائمة المباراة", "match roster entries")}
          </small>
        </header>
        <MatchSheet match={match} />
      </section>
      <BenchLineup
        key={match.id}
        match={match}
        side={away?.is_own_team ? "away" : "home"}
        period={1}
        clockMs={0}
        preparation
      />
    </div>
  );
}
