"use client";
import { useState, useEffect } from "react";
import Link from "next/link";
import { CalendarDays, ClipboardList, Film, Target, Users } from "lucide-react";
import { TeamCrest } from "@/components/brand/team-crest";
import { clubFor } from "@/features/matches/coach-directory";
import {
  matchDate,
  teamMatches,
  teamName,
  teamRoster,
  upcomingMatches,
} from "@/features/matches/coach-schedule";
import { s } from "@/types/workspace";
import { useWorkspace } from "./provider";
import { ReferenceMatchCard } from "./reference-match";
import { WeekAgenda } from "./week-agenda";
import { CoachSetup } from "./coach-setup";
import { readOfflineBench } from "@/features/workspace/offline-bench";
import styles from "./match-hub.module.css";

export function MatchHub() {
  const w = useWorkspace();
  return <CoachHome key={w.org + ":" + w.user} />;
}
function CoachHome() {
  const w = useWorkspace(),
    t = w.t;
  const teams = w.list("teams"),
    own = teams.filter((team) => team.is_own_team);
  const [selected, setSelected] = useState("");
  const team = own.find((item) => item.id === selected) ?? own[0];
  const all = w.list("matches");
  const matches = team ? teamMatches(all, team.id) : all;
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 60000);
    return () => clearInterval(timer);
  }, []);
  const nextMatches = upcomingMatches(matches, now);
  const next = nextMatches[0];
  const roster = team
    ? teamRoster(
        w.list("team_players"),
        w.list("players"),
        team.id,
        w.list("seasons"),
      )
    : [];
  const recent = matches
    .filter((match) => !nextMatches.some((v) => v.id === match.id))
    .sort((a, b) =>
      s(b.starts_at ?? b.updated_at ?? b.created_at).localeCompare(
        s(a.starts_at ?? a.updated_at ?? a.created_at),
      ),
    )
    .slice(0, 5);
  const day = new Intl.DateTimeFormat("en-GB", { timeZone: "Africa/Cairo" });
  const today = day.format(now);
  const marks = w.list("bench_marks");
  const review = recent.find((match) => marks.some((mark) =>
    mark.match_id === match.id && !mark.clip_id,
  ));
  const scheduledToday = matches.find((match) => {
    const startsAt = Date.parse(s(match.starts_at));
    return ["scheduled", "ready"].includes(s(match.status)) && Number.isFinite(startsAt) &&
      startsAt <= now && now - startsAt < 3 * 60 * 60 * 1000 &&
      day.format(startsAt) === today;
  });
  const live = scheduledToday;
  const practice = w.list("practice_sessions").find((item) => {
    const startsAt = Date.parse(s(item.starts_at));
    return item.team_id === team?.id && Number.isFinite(startsAt) && day.format(startsAt) === today;
  });
  const action = !team
    ? { href: "#coach-setup", label: t("ابدأ إعداد فريقك", "Set up your team") }
    : live
      ? { href: `/matches/${live.id}?mode=bench`, label: t("افتح دكة المباراة", "Open match bench") }
      : review
        ? { href: `/matches/${review.id}?mode=analysis&tab=clips`, label: t("راجع لقطات المباراة", "Review match moments") }
        : practice
          ? { href: `/training?session=${practice.id}`, label: t("افتح حصة اليوم", "Open today's practice") }
          : next
            ? { href: `/matches/${next.id}?prepare=1`, label: t("جهّز المباراة", "Prepare match") }
            : { href: "/matches", label: t("إدارة المباريات", "Manage matches") };
  const label = (id: unknown) =>
    teamName(
      teams.find((v) => v.id === id),
      w.lang,
    );
  const crest = (id: unknown) => {
    const v = teams.find((v) => v.id === id);
    return s(v?.logo_url) || clubFor(s(v?.name))?.logo;
  };
  return (
    <div className="match-hub">
      <header className={styles.coachHeading}>
        {team && (
          <TeamCrest name={teamName(team, w.lang)} logoUrl={crest(team.id)} />
        )}
        <div>
          <small>{t("مساحة المدرب", "Coach workspace")}</small>
          <h1>{team ? teamName(team, w.lang) : t("اليوم", "Today")}</h1>
        </div>
        {own.length > 1 && (
          <select
            aria-label={t("اختر فريقك", "Choose your team")}
            value={team?.id || ""}
            onChange={(e) => setSelected(e.target.value)}
          >
            {own.map((v) => (
              <option key={v.id} value={v.id}>
                {teamName(v, w.lang)}
              </option>
            ))}
          </select>
        )}
      </header>
      <section className={styles.nextMatch} aria-label={t("مهمتك الآن", "Your next task")}>
        <h2>{t("مهمتك الآن", "Your next task")}</h2>
        {live || review ? (
          <p>{label((live ?? review)?.home_team_id)} — {label((live ?? review)?.away_team_id)}</p>
        ) : practice && <p>{s(practice.title)}</p>}
        <Link className={styles.primaryAction} href={action.href}>
          <ClipboardList size={19} />
          {action.label}
        </Link>
      </section>
      {team && (() => {
        const focusMatch = live ?? next;
        const offlineGrant = readOfflineBench();
        const hasLineup = focusMatch
          ? w.list("match_roster").some((r) => r.match_id === focusMatch.id && r.team_id === team.id)
          : false;
        const hasOffline = Boolean(
          focusMatch && offlineGrant?.match === focusMatch.id && offlineGrant.org === w.org && offlineGrant.user === w.user,
        );
        const hasVideo = focusMatch
          ? w.list("videos").some((v) => v.match_id === focusMatch.id)
          : false;
        const items = [
          {
            key: "roster",
            done: roster.length >= 7,
            label: t(`القائمة (${roster.length})`, `Roster (${roster.length})`),
            href: `/team?team=${team.id}`,
          },
          {
            key: "lineup",
            done: hasLineup,
            label: t("تشكيل المباراة", "Match lineup"),
            href: focusMatch ? `/matches/${focusMatch.id}?prepare=1` : "/matches",
          },
          {
            key: "offline",
            done: hasOffline,
            label: t("دكة أوفلاين", "Offline bench"),
            href: focusMatch ? `/matches/${focusMatch.id}?mode=bench` : "/mobile-bench",
          },
          {
            key: "video",
            done: hasVideo,
            label: t("ربط الفيديو", "Video source"),
            href: focusMatch ? `/matches/${focusMatch.id}?mode=analysis` : "/video-lab",
          },
        ];
        const doneCount = items.filter((i) => i.done).length;
        const pct = Math.round((doneCount / items.length) * 100);
        const circumference = 2 * Math.PI * 34;
        const offset = circumference * (1 - pct / 100);
        return (
          <section className="sesen-readiness" aria-label={t("جاهزية اليوم", "Match readiness")}>
            <div className="sesen-readiness-ring">
              <svg viewBox="0 0 82 82" aria-hidden="true">
                <defs>
                  <linearGradient id="sesenReadyGrad" x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0%" stopColor="#11d3d7" />
                    <stop offset="100%" stopColor="#d8b57b" />
                  </linearGradient>
                </defs>
                <circle cx="41" cy="41" r="34" fill="none" stroke="#1b303c" strokeWidth="6" />
                <circle
                  cx="41"
                  cy="41"
                  r="34"
                  fill="none"
                  stroke="url(#sesenReadyGrad)"
                  strokeWidth="6"
                  strokeLinecap="round"
                  strokeDasharray={circumference}
                  strokeDashoffset={offset}
                />
              </svg>
              <strong dir="ltr">{pct}%</strong>
            </div>
            <div>
              <strong>
                {t("جاهزية المباراة", "Match readiness")} · {doneCount}/{items.length}
              </strong>
              <div className="sesen-readiness-steps">
                {items.map((item) => (
                  <Link
                    key={item.key}
                    href={item.href}
                    className="sesen-readiness-chip"
                    data-done={item.done ? "true" : "false"}
                  >
                    <span aria-hidden="true">{item.done ? "✓" : "○"}</span>
                    <span>{item.label}</span>
                  </Link>
                ))}
              </div>
            </div>
          </section>
        );
      })()}
      {next ? (
        <section
          className={styles.nextMatch}
          aria-label={t("المباراة القادمة", "Next match")}
        >
          <div className={styles.sectionHead}>
            <span className={styles.kicker}>
              <CalendarDays size={16} />
              {t("المباراة القادمة", "Next match")}
            </span>
            <time dateTime={s(next.starts_at)}>
              {matchDate(next.starts_at, w.lang)}
            </time>
          </div>
          <div className={styles.versus}>
            <div>
              <TeamCrest
                name={label(next.home_team_id)}
                logoUrl={crest(next.home_team_id)}
              />
              <b>{label(next.home_team_id)}</b>
              <small>{t("صاحب الأرض", "Home")}</small>
            </div>
            <span>VS</span>
            <div>
              <TeamCrest
                name={label(next.away_team_id)}
                logoUrl={crest(next.away_team_id)}
              />
              <b>{label(next.away_team_id)}</b>
              <small>{t("ضيف", "Away")}</small>
            </div>
          </div>
          {next.venue && <p>{s(next.venue)}</p>}
          {action.href !== `/matches/${next.id}?prepare=1` && (
            <Link href={`/matches/${next.id}?prepare=1`}>{t("جهّز المباراة", "Prepare match")}</Link>
          )}
        </section>
      ) : (
        <section className={styles.empty}>
          <CalendarDays size={22} />
          <h2>
            {t("لا توجد مباراة قادمة مُجدولة", "No upcoming match scheduled")}
          </h2>
          <Link href="/matches">{t("إدارة المباريات", "Manage matches")}</Link>
        </section>
      )}
      <div className={styles.quickGrid}>
        <Link href={team ? `/team?team=${team.id}` : "/team"}>
          <Users />
          <div>
            <strong>{roster.length}</strong>
            <span>{t("لاعبًا في القائمة", "Roster players")}</span>
          </div>
        </Link>
        <Link href={team ? `/training?team=${team.id}` : "/training"}>
          <CalendarDays />
          <div>
            <strong>{t("التدريب", "Training")}</strong>
            <span>{t("الحصص والحضور", "Sessions & attendance")}</span>
          </div>
        </Link>
        <Link href="/opponents">
          <Target />
          <div>
            <strong>{t("الخصوم", "Opponents")}</strong>
            <span>{t("دراسة المنافس", "Scout opponent")}</span>
          </div>
        </Link>
        <Link href="/meetings">
          <Film />
          <div>
            <strong>{t("اجتماع الفريق", "Team meeting")}</strong>
            <span>{t("لقطات وتوجيهات", "Clips & feedback")}</span>
          </div>
        </Link>
      </div>
      <WeekAgenda teamId={team?.id} />
      <section className={styles.section}>
        <div className={styles.sectionHead}>
          <h2>{t("مباريات الفريق", "Team matches")}</h2>
          <Link href="/matches">{t("الكل", "View all")}</Link>
        </div>
        {nextMatches.length > 1 && (
          <ul className={styles.matches}>
            {nextMatches.slice(1, 4).map((match) => (
              <li key={match.id}>
                <Link
                  className={styles.match}
                  href={`/matches/${match.id}?prepare=1`}
                >
                  <div>
                    <h3>
                      {label(match.home_team_id)} — {label(match.away_team_id)}
                    </h3>
                    <small>{matchDate(match.starts_at, w.lang)}</small>
                  </div>
                  <b>{t("التجهيز", "Prepare")}</b>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {recent.length > 0 && (
          <ul className={styles.matches}>
            {recent.map((match) => (
              <li key={match.id}>
                <Link className={styles.match} href={`/matches/${match.id}`}>
                  <div>
                    <h3>
                      {label(match.home_team_id)} — {label(match.away_team_id)}
                    </h3>
                    <small>{matchDate(match.starts_at, w.lang)}</small>
                    <span>
                      {match.home_score != null && match.away_score != null
                        ? `${match.home_score} – ${match.away_score}`
                        : t("النتيجة غير مسجلة", "Result not recorded")}
                    </span>
                  </div>
                  <b>{t("فتح", "Open")}</b>
                </Link>
              </li>
            ))}
          </ul>
        )}
        {!matches.length && (
          <p>
            {t(
              "أضف مباراتك الأولى لتبدأ.",
              "Add your first match to get started.",
            )}
          </p>
        )}
      </section>
      <div id="coach-setup"><CoachSetup /></div>
      <details className={styles.example}>
        <summary>
          {t(
            "تجربة التحليل · الأهلي والزمالك",
            "Analysis example · Al Ahly vs Zamalek",
          )}
        </summary>
        <ReferenceMatchCard />
      </details>
    </div>
  );
}
