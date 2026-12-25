import { s, type Row } from "@/types/workspace";
import { clubFor } from "./coach-directory";

export function teamName(team: Row | undefined, lang: "ar" | "en") {
  if (!team) return "—";
  const club = clubFor(s(team.name));
  return club ? club[lang] : s(team.name);
}
export function teamMatches(matches: Row[], teamId: string) {
  return matches.filter(
    (match) => match.home_team_id === teamId || match.away_team_id === teamId,
  );
}
export function upcomingMatches(matches: Row[], now: number) {
  return matches
    .filter(
      (match) =>
        match.status === "scheduled" && Date.parse(s(match.starts_at)) >= now,
    )
    .sort((a, b) => Date.parse(s(a.starts_at)) - Date.parse(s(b.starts_at)));
}
export function teamRoster(
  members: Row[],
  players: Row[],
  teamId: string,
  seasons: Row[] = [],
) {
  const current = seasons.find((s) => s.is_current);
  const active = members.filter(
    (m) =>
      m.team_id === teamId &&
      (!m.ends_on ||
        Date.parse(s(m.ends_on)) >= new Date().setHours(0, 0, 0, 0)),
  );
  const hasCurrent = current && active.some((m) => m.season_id === current.id);
  const eligible = active.filter(
    (m) => !hasCurrent || !m.season_id || m.season_id === current.id,
  );
  const unique = new Map(eligible.map((m) => [m.player_id, m]));
  return players
    .filter((p) => unique.has(p.id))
    .map((player) => ({ player, membership: unique.get(player.id)! }));
}
export function matchDate(date: unknown, lang: "ar" | "en") {
  const instant = Date.parse(s(date));
  if (!Number.isFinite(instant))
    return lang === "ar" ? "الموعد غير محدد" : "Time not set";
  return new Intl.DateTimeFormat(lang === "ar" ? "ar-EG" : "en-GB", {
    timeZone: "Africa/Cairo",
    weekday: "short",
    day: "numeric",
    month: "short",
    hour: "numeric",
    minute: "2-digit",
  }).format(instant);
}
