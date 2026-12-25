"use client";
import { useState } from "react";
import { useWorkspace } from "./provider";
import { Panel, rowLabel, useAction } from "./controls";
import { canWrite } from "@/lib/permissions/roles";
import { lineupSnapshot } from "@/features/players/lineup-snapshot";
import { positions, s, n, type Row } from "@/types/workspace";
import { formatTime } from "@/lib/video/time";
import styles from "./bench.module.css";

export function BenchLineup({
  match,
  side,
  period,
  clockMs,
  preparation = false,
}: {
  match: Row;
  side: "home" | "away";
  period: number;
  clockMs: number;
  preparation?: boolean;
}) {
  const w = useWorkspace(),
    a = useAction(),
    t = w.t;
  const teamId = s(match[side + "_team_id"]);
  const session = w
    .list("analysis_sessions")
    .find((v) => v.match_id === match.id && v.is_primary);
  const roster = w
    .list("match_roster")
    .filter((v) => v.match_id === match.id && v.team_id === teamId);
  const members = w
    .list("team_players")
    .filter((v) => v.team_id === teamId && !v.ends_on);
  const players = w
    .list("players")
    .filter(
      (p) =>
        members.some((v) => v.player_id === p.id) ||
        roster.some((v) => v.player_id === p.id),
    );
  const snapshot = lineupSnapshot(
    { organizationId: w.org, matchId: match.id, sessionId: session?.id || "" },
    teamId,
    { period, clockMs },
    { roster, intervals: w.list("on_court_intervals") },
  );
  const [choice, setChoice] = useState<Record<string, string>>({});
  const [reserves, setReserves] = useState<string[]>([]);
  const [out, setOut] = useState(""),
    [incoming, setIncoming] = useState("");
  const can = canWrite(w.role, "on_court_intervals");
  const label = (id: unknown) => {
    const player = players.find((p) => p.id === id);
    return player ? rowLabel(player) : t("لاعب غير متاح", "Player unavailable");
  };
  const remaining = roster.filter(
    (r) => !snapshot.active.some((v) => v.player_id === r.player_id),
  );
  const chosen = (p: string) =>
    s(snapshot.active.find((v) => v.position === p)?.player_id || choice[p]);
  const selectedIds = positions.map(chosen).filter(Boolean);
  const valid = selectedIds.length === 7 && new Set(selectedIds).size === 7;
  const periodIntervals = snapshot.intervals.filter((v) => v.period === period);

  async function prepare() {
    if (
      !valid ||
      clockMs !== 0 ||
      periodIntervals.some(
        (v) => n(v.start_clock_ms) !== 0 || v.end_clock_ms != null,
      )
    )
      throw new Error("Choose seven distinct players before opening a period");
    let primary = session;
    if (!primary)
      primary = await w.save("analysis_sessions", {
        match_id: match.id,
        is_primary: true,
        title: t("جلسة المباراة", "Match session"),
      });
    for (const p of players.filter(
      (p) =>
        selectedIds.includes(p.id) ||
        reserves.includes(p.id) ||
        roster.some((v) => v.player_id === p.id),
    )) {
      const row = roster.find((v) => v.player_id === p.id);
      const starting = selectedIds.includes(p.id);
      if (!row || (period === 1 && row.starting !== starting)) {
        await w.save("match_roster", {
          ...row,
          match_id: match.id,
          team_id: teamId,
          player_id: p.id,
          side,
          shirt_number: p.shirt_number ?? null,
          starting: period === 1 ? starting : (row?.starting ?? false),
        });
      }
    }
    for (const position of positions) {
      if (periodIntervals.some((v) => v.position === position)) continue;
      await w.save("on_court_intervals", {
        analysis_session_id: primary.id,
        match_id: match.id,
        team_id: teamId,
        player_id: choice[position],
        position,
        period,
        start_clock_ms: 0,
        verified: true,
      });
    }
    setChoice({});
  }
  const outgoing = snapshot.active.find((v) => v.player_id === out);
  return (
    <Panel
      title={t("التشكيل والبدلاء", "Lineup & bench")}
      actions={<strong>{snapshot.active.length}/7</strong>}
    >
      <div className={styles.lineup}>
        {positions.map((position) => {
          const active = snapshot.active.find((v) => v.position === position);
          return (
            <div key={position} className={styles.position}>
              <b>{position}</b>
              {active ? (
                <button
                  type="button"
                  aria-pressed={out === active.player_id}
                  onClick={() => setOut(s(active.player_id))}
                >
                  {label(active.player_id)}
                  <small>
                    {formatTime(
                      Math.max(0, clockMs - n(active.start_clock_ms)),
                    )}
                  </small>
                </button>
              ) : (
                <small>{t("غير محدد", "Unassigned")}</small>
              )}
            </div>
          );
        })}
      </div>
      {can && periodIntervals.length < 7 && period <= 4 && clockMs === 0 && (
        <details open={preparation}>
          <summary>
            {t("اختر السبعة الأساسيين", "Select starting seven")}
          </summary>
          <p>
            {t(
              "اختر كل مركز ثم البدلاء المتاحين. تحفظ القائمة والفترات محليًا للمزامنة.",
              "Choose each position and available reserves. The roster and intervals save locally for synchronization.",
            )}
          </p>
          <div className="form-grid">
            {positions.map((pos) => (
              <label key={pos}>
                {pos}
                <select
                  value={chosen(pos)}
                  disabled={
                    a.busy || snapshot.active.some((v) => v.position === pos)
                  }
                  onChange={(e) =>
                    setChoice((old) => ({ ...old, [pos]: e.target.value }))
                  }
                >
                  <option value="">—</option>
                  {players.map((p) => (
                    <option
                      key={p.id}
                      value={p.id}
                      disabled={
                        selectedIds.includes(p.id) && chosen(pos) !== p.id
                      }
                    >
                      {rowLabel(p)}
                    </option>
                  ))}
                </select>
              </label>
            ))}
          </div>
          <p>{t("البدلاء المتاحون", "Available reserves")}</p>
          <div className={styles.playerChoice}>
            {players
              .filter((p) => !selectedIds.includes(p.id))
              .map((p) => (
                <label key={p.id}>
                  <input
                    type="checkbox"
                    disabled={
                      a.busy || roster.some((r) => r.player_id === p.id)
                    }
                    checked={
                      reserves.includes(p.id) ||
                      roster.some((r) => r.player_id === p.id)
                    }
                    onChange={(e) =>
                      setReserves((old) =>
                        e.target.checked
                          ? [...old, p.id]
                          : old.filter((id) => id !== p.id),
                      )
                    }
                  />
                  {rowLabel(p)}
                </label>
              ))}
          </div>
          <button
            disabled={!valid || a.busy}
            onClick={() => void a.run(prepare)}
          >
            {t("اعتماد التشكيل", "Confirm lineup")}
          </button>
        </details>
      )}
      {snapshot.active.length > 0 && (
        <div className="toolbar">
          <label>
            {t("خروج", "Out")}
            <select value={out} onChange={(e) => setOut(e.target.value)}>
              <option value="">—</option>
              {snapshot.active.map((v) => (
                <option key={v.id} value={s(v.player_id)}>
                  {label(v.player_id)}
                </option>
              ))}
            </select>
          </label>
          <label>
            {t("دخول", "In")}
            <select
              value={incoming}
              onChange={(e) => setIncoming(e.target.value)}
            >
              <option value="">—</option>
              {remaining.map((v) => (
                <option key={v.id} value={s(v.player_id)}>
                  {label(v.player_id)}
                </option>
              ))}
            </select>
          </label>
          <button
            disabled={
              !can ||
              !session ||
              !outgoing ||
              !incoming ||
              clockMs <= n(outgoing?.start_clock_ms) ||
              a.busy
            }
            onClick={() =>
              void a.run(async () => {
                await w.substitute({
                  id: crypto.randomUUID(),
                  organization_id: w.org,
                  analysis_session_id: session!.id,
                  match_id: match.id,
                  team_id: teamId,
                  out_player_id: out,
                  in_player_id: incoming,
                  period,
                  clock_ms: clockMs,
                  video_ms: null,
                  position: outgoing!.position,
                });
                setOut("");
                setIncoming("");
              })
            }
          >
            {t("أكد التبديل", "Confirm substitution")}
          </button>
        </div>
      )}
      {!!remaining.length && (
        <small>
          {t("البدلاء", "Bench")} ·{" "}
          {remaining.map((v) => label(v.player_id)).join(" · ")}
        </small>
      )}
      {a.error && <p role="alert">{a.error}</p>}
    </Panel>
  );
}
