import { describe, it, expect } from "vitest";
import {
  teamMatches,
  upcomingMatches,
  teamRoster,
  teamName,
  matchDate,
} from "@/features/matches/coach-schedule";
import { type Row } from "@/types/workspace";

const row = (id: string, fields: Partial<Row> = {}): Row => ({
  id,
  organization_id: "org",
  ...fields,
});
describe("coach schedule", () => {
  it("prioritizes future scheduled matches for the team", () => {
    const rows = [
      row("later", {
        home_team_id: "own",
        status: "scheduled",
        starts_at: "2026-12-19T16:00:00Z",
      }),
      row("next", {
        away_team_id: "own",
        status: "scheduled",
        starts_at: "2026-12-13T12:00:00Z",
      }),
      row("past", {
        home_team_id: "own",
        status: "scheduled",
        starts_at: "2026-12-05T12:00:00Z",
      }),
      row("other", {
        home_team_id: "other",
        status: "scheduled",
        starts_at: "2026-12-10T12:00:00Z",
      }),
      row("final", {
        away_team_id: "own",
        status: "analysed",
        starts_at: "2026-12-10T12:00:00Z",
      }),
    ];
    expect(
      upcomingMatches(teamMatches(rows, "own"), Date.parse("2026-12-09")).map(
        (m) => m.id,
      ),
    ).toEqual(["next", "later"]);
  });
  it("shows the imported Tanta team alias and kickoff in Cairo", () => {
    expect(teamName(row("own", { name: "tanta first team" }), "ar")).toBe(
      "نادي طنطا الرياضي",
    );
    expect(matchDate("2026-12-13T12:00:00Z", "en")).toContain("14:00");
  });
  it("deduplicates roster players and excludes rival players", () => {
    const player = row("p", { first_name: "Player", last_name: "One" });
    const rival = row("q", { first_name: "Player", last_name: "Two" });
    const list = [
      row("m", { player_id: "p", team_id: "own" }),
      row("m2", { player_id: "p", team_id: "own", season_id: "season" }),
      row("m3", { player_id: "q", team_id: "away" }),
    ];
    expect(
      teamRoster(list, [player, rival], "own", [
        row("season", { is_current: true }),
      ]).map((v) => v.player.id),
    ).toEqual(["p"]);
  });
});
