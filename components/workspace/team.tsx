"use client";
import { useState } from "react";
import Link from "next/link";
import { Users, Search, CalendarDays } from "lucide-react";
import { TeamCrest } from "@/components/brand/team-crest";
import { IdentityImage } from "@/components/brand/identity-image";
import {
  teamName,
  teamRoster,
  teamMatches,
  upcomingMatches,
} from "@/features/matches/coach-schedule";
import { clubFor, normalizedName } from "@/features/matches/coach-directory";
import { s, type Row } from "@/types/workspace";
import { useWorkspace } from "./provider";
import { Entities } from "./entities";
import { Analytics } from "./analytics";
import { rowLabel } from "./controls";
import styles from "./match-hub.module.css";

export function TeamPage({ teamId }: { teamId?: string } = {}) {
  const w = useWorkspace();
  return <TeamView key={w.org + ":" + teamId} initialTeam={teamId} />;
}
function TeamView({ initialTeam }: { initialTeam?: string }) {
  const w = useWorkspace(),
    t = w.t,
    teams = w.list("teams"),
    own = teams.filter((t) => t.is_own_team);
  const [selected, setSelected] = useState(initialTeam || ""),
    [search, setSearch] = useState("");
  const team = own.find((v) => v.id === selected) ?? own[0];
  const roster = team
    ? teamRoster(
        w.list("team_players"),
        w.list("players"),
        team.id,
        w.list("seasons"),
      )
    : [];
  const filtered = roster.filter(({ player, membership }) =>
    normalizedName(
      rowLabel(player) +
        " " +
        s(membership.shirt_number ?? player.shirt_number) +
        " " +
        s(player.primary_position),
    ).includes(normalizedName(search)),
  );
  return (
    <div className="match-hub">
      {team ? (
        <>
          <header className={styles.coachHeading}>
            <TeamCrest
              name={teamName(team, w.lang)}
              logoUrl={s(team.logo_url) || clubFor(s(team.name))?.logo}
            />
            <div>
              <small>{t("فريقي", "My team")}</small>
              <h1>{teamName(team, w.lang)}</h1>
            </div>
            {own.length > 1 && (
              <select
                aria-label={t("اختر فريقك", "Choose your team")}
                value={team.id}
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
          <section className="hbi-panel panel">
            <header>
              <h2>
                <Users size={18} /> {t("قائمة اللاعبين", "Player roster")}
              </h2>
              <b>{roster.length}</b>
            </header>
            <label className={styles.search}>
              <Search size={18} />
              <input
                type="search"
                placeholder={t(
                  "ابحث عن لاعب بالاسم أو الرقم",
                  "Search player name or number",
                )}
                aria-label={t("ابحث عن لاعب", "Search players")}
                value={search}
                onChange={(e) => setSearch(e.target.value)}
              />
            </label>
            <div className={styles.rosterGrid}>
              {filtered.map(({ player, membership }) => (
                <Link
                  href={`/players/${player.id}`}
                  key={player.id}
                  className={styles.playerCard}
                >
                  <IdentityImage
                    src={s(player.photo_url) || undefined}
                    width={46}
                    height={46}
                    alt=""
                    fallback={
                      <span className={styles.playerInitial}>
                        {s(membership.shirt_number ?? player.shirt_number) ||
                          "—"}
                      </span>
                    }
                  />
                  <div>
                    <b>{rowLabel(player)}</b>
                    <small>
                      {s(player.primary_position) ||
                        t("المركز غير محدد", "Position not set")}
                      {s(player.external_ref).startsWith("tanta26:review:")
                        ? " · " + t("راجع الاسم", "Check spelling")
                        : ""}
                    </small>
                  </div>
                </Link>
              ))}
            </div>
            {!filtered.length && (
              <p>
                {t(
                  "لا توجد أسماء مطابقة. أضف اللاعبين من إدارة القائمة.",
                  "No matching players. Manage your roster to add players.",
                )}
              </p>
            )}
            <Link href="/players">
              {t("إدارة سجلات اللاعبين", "Manage player profiles")}
            </Link>
          </section>
          <details className={styles.management}>
            <summary>{t("إدارة قائمة الموسم", "Manage season roster")}</summary>
            <Entities
              table="team_players"
              title={t("قائمة الموسم", "Season roster")}
              rows={w.list("team_players").filter((r) => r.team_id === team.id)}
            />
          </details>
          <details className={styles.management}>
            <summary>{t("إحصائيات الفريق", "Team statistics")}</summary>
            <Analytics />
          </details>
        </>
      ) : (
        <section className={styles.empty}>
          <h1>{t("ابدأ بإعداد فريقك", "Set up your team")}</h1>
          <Link href="/overview">{t("إعداد الفريق", "Team setup")}</Link>
        </section>
      )}
      <details className={styles.management}>
        <summary>
          {t("إدارة الفرق والمنافسين", "Manage teams & opponents")}
        </summary>
        <Entities table="teams" title={t("إدارة الفريق", "Team management")} />
      </details>
    </div>
  );
}
export function PlayersPage() {
  const w = useWorkspace();
  return (
    <Entities
      table="players"
      title={w.t("اللاعبون والحراس", "Players & goalkeepers")}
    />
  );
}
export function MatchesPage() {
  const w = useWorkspace(),
    t = w.t,
    teams = w.list("teams");
  const [scope, setScope] = useState("own"),
    [filter, setFilter] = useState(() =>
      upcomingMatches(w.list("matches"), Date.now()).length
        ? "upcoming"
        : "all",
    );
  const all = w.list("matches"),
    own = teams.filter((v) => v.is_own_team);
  const ids = new Set(
    own.flatMap((team) => teamMatches(all, team.id).map((m) => m.id)),
  );
  const scoped =
    scope === "own" && own.length ? all.filter((m) => ids.has(m.id)) : all;
  const [now] = useState(Date.now);
  const upcoming = upcomingMatches(scoped, now);
  const historical = scoped
    .filter((m) => !upcoming.some((v) => v.id === m.id))
    .sort((a, b) =>
      s(b.starts_at ?? b.created_at).localeCompare(
        s(a.starts_at ?? a.created_at),
      ),
    );
  const rows: Row[] =
    filter === "upcoming"
      ? upcoming
      : filter === "past"
        ? historical
        : [...upcoming, ...historical];
  return (
    <div className="match-hub">
      <header className={styles.coachHeading}>
        <CalendarDays size={28} />
        <h1>{t("المباريات", "Matches")}</h1>
      </header>
      <div className="toolbar">
        <label>
          {t("الفريق", "Team")}
          <select value={scope} onChange={(e) => setScope(e.target.value)}>
            <option value="own">{t("مباريات فريقي", "My team matches")}</option>
            <option value="all">{t("كل المباريات", "All matches")}</option>
          </select>
        </label>
        <div className="toolbar">
          {[
            ["upcoming", "القادمة", "Upcoming"],
            ["past", "السجل", "History"],
            ["all", "الكل", "All"],
          ].map(([key, ar, en]) => (
            <button
              key={key}
              aria-pressed={filter === key}
              onClick={() => setFilter(key!)}
            >
              {t(ar!, en!)}
            </button>
          ))}
        </div>
      </div>
      <Entities
        table="matches"
        title={t("جدول المباريات", "Match schedule")}
        rows={rows}
      />
    </div>
  );
}
