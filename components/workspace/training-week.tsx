"use client";
import { useState } from "react";
import Link from "next/link";
import { useWorkspace } from "./provider";
import { Panel, rowLabel, SelectRow, useAction } from "./controls";
import { canWrite } from "@/lib/permissions/roles";
import { s, type Row } from "@/types/workspace";
import { practiceLibrary } from "@/features/analysis/practice-library";

export function TrainingWeek(props: {
  clipId?: string;
  sessionId?: string;
  teamId?: string;
}) {
  const w = useWorkspace();
  return <Planner key={w.org + ":" + w.user} {...props} />;
}

function Planner({
  clipId,
  sessionId,
  teamId: initialTeam,
}: {
  clipId?: string;
  sessionId?: string;
  teamId?: string;
}) {
  const w = useWorkspace(),
    t = w.t,
    a = useAction();
  const teams = w.list("teams"),
    sessions = w.list("practice_sessions");
  const [chosen, setChosen] = useState(initialTeam || ""),
    [session, setSession] = useState(sessionId || "");
  const active = sessions.find((v) => v.id === session);
  const teamId = s(
    active?.team_id ||
      teams.find((v) => v.id === chosen)?.id ||
      teams.find((v) => v.is_own_team)?.id ||
      teams[0]?.id,
  );
  const rosterIds = new Set(
    w
      .list("team_players")
      .filter((v) => v.team_id === teamId && !v.ends_on)
      .map((v) => v.player_id),
  );
  const players = w.list("players").filter((v) => rosterIds.has(v.id));
  const blocks = w
    .list("practice_blocks")
    .filter((v) => v.session_id === session)
    .sort(
      (a, b) =>
        Number(a.position) - Number(b.position) || a.id.localeCompare(b.id),
    );
  const [stage, setStage] = useState<number | null>(null);
  const [clip, setClip] = useState(clipId || "");
  const clips = w
    .list("clips")
    .filter((c) =>
      w
        .list("matches")
        .some(
          (m) =>
            m.id === c.match_id &&
            [m.home_team_id, m.away_team_id].includes(teamId),
        ),
    );
  const selectedClip = clips.find((c) => c.id === clip);
  const [date, setDate] = useState(""),
    [title, setTitle] = useState(""),
    [cue, setCue] = useState(""),
    [minutes, setMinutes] = useState("10");
  const [exercise, setExercise] = useState(""),
    [tactic, setTactic] = useState("");
  const [librarySearch, setLibrarySearch] = useState("");
  const priorBlocks = w
    .list("practice_blocks")
    .filter((b) =>
      sessions.some((p) => p.id === b.session_id && p.team_id === teamId),
    );
  const boards = w
    .list("tactic_documents")
    .filter((v) => !v.team_id || v.team_id === teamId);
  const [player, setPlayer] = useState(""),
    [goal, setGoal] = useState("");
  const goals = w.list("development_goals").filter((v) => v.team_id === teamId);
  const attendance = w
    .list("practice_attendance")
    .filter((v) => v.session_id === session);
  const [copyDate, setCopyDate] = useState("");
  const [copyKey, setCopyKey] = useState("");
  const can = canWrite(w.role, "practice_sessions");
  const busy = a.busy || !can;
  function evidence(id: unknown) {
    const c = clips.find((v) => v.id === id);
    return (
      c && (
        <Link href={`/matches/${c.match_id}?at=${c.start_ms}`}>
          {t("شاهد اللقطة", "Watch clip")} · {s(c.title)}
        </Link>
      )
    );
  }
  async function record(
    p: Row,
    key: "availability" | "attendance",
    value: string,
  ) {
    const row = attendance.find((v) => v.player_id === p.id);
    await w.save("practice_attendance", {
      ...row,
      session_id: session,
      player_id: p.id,
      [key]: value,
    });
  }
  const block = stage === null ? undefined : blocks[stage];
  if (block)
    return (
      <Panel title={s(active?.title)}>
        <article className="practice-stage">
          <small>
            {(stage ?? 0) + 1} / {blocks.length}
          </small>
          <h1>{s(block.title)}</h1>
          <strong>
            {s(block.minutes)} {t("دقيقة", "min")}
          </strong>
          <p>{s(block.cue)}</p>
          {evidence(block.clip_id)}
          {s(block.tactic_id) && (
            <Link href={`/tactics/${block.tactic_id}`}>
              {t("لوحة التمرين", "Practice board")}
            </Link>
          )}
          <div className="toolbar">
            <button
              disabled={!stage}
              onClick={() => setStage((stage ?? 0) - 1)}
            >
              {t("السابق", "Back")}
            </button>
            <button
              onClick={() =>
                setStage(
                  (stage ?? 0) + 1 < blocks.length ? (stage ?? 0) + 1 : null,
                )
              }
            >
              {t("التالي", "Next")}
            </button>
            <button onClick={() => setStage(null)}>
              {t("إنهاء العرض", "Close")}
            </button>
          </div>
        </article>
      </Panel>
    );
  return (
    <main className="coach-week">
      <h1>{t("تدريب الفريق", "Team training")}</h1>
      <SelectRow
        label={t("الفريق", "Team")}
        rows={teams}
        value={teamId}
        empty={false}
        onChange={(id) => {
          setChosen(id);
          setSession("");
          setPlayer("");
          setClip("");
        }}
      />
      {!teamId && (
        <Link href="/overview">
          {t("أضف فريقك أولًا", "Set up your team first")}
        </Link>
      )}
      {teamId && (
        <>
          <Panel title={t("الحصص", "Sessions")}>
            <div className="toolbar">
              {sessions
                .filter((v) => v.team_id === teamId)
                .sort((a, b) => s(b.starts_at).localeCompare(s(a.starts_at)))
                .map((v) => (
                  <button
                    key={v.id}
                    aria-pressed={v.id === session}
                    onClick={() => setSession(v.id)}
                  >
                    {s(v.title)} ·{" "}
                    {new Date(s(v.starts_at)).toLocaleDateString(w.lang)}
                  </button>
                ))}
            </div>
            {can && (
              <form
                className="form-grid"
                onSubmit={(e) => {
                  e.preventDefault();
                  void a.run(async () => {
                    const row = await w.save("practice_sessions", {
                      team_id: teamId,
                      title: title.trim(),
                      starts_at: new Date(date).toISOString(),
                    });
                    setSession(row.id);
                    setTitle("");
                    setDate("");
                  });
                }}
              >
                <label>
                  {t("اسم الحصة", "Session name")}
                  <input
                    required
                    value={title}
                    maxLength={180}
                    onChange={(e) => setTitle(e.target.value)}
                  />
                </label>
                <label>
                  {t("موعد التدريب", "Training time")}
                  <input
                    required
                    type="datetime-local"
                    value={date}
                    onChange={(e) => setDate(e.target.value)}
                  />
                </label>
                <button disabled={busy || !title.trim()}>
                  {t("أضف الحصة", "Add session")}
                </button>
              </form>
            )}
          </Panel>
          {active && (
            <Panel title={s(active.title)}>
              {can && (
                <details>
                  <summary>
                    {t("انسخ الحصة ليوم آخر", "Copy session to another day")}
                  </summary>
                  <form
                    className="toolbar"
                    onSubmit={(e) => {
                      e.preventDefault();
                      void a.run(async () => {
                        const id = copyKey || crypto.randomUUID();
                        setCopyKey(id);
                        if (!sessions.some((v) => v.id === id))
                          await w.save("practice_sessions", {
                            id,
                            team_id: teamId,
                            title: s(active.title),
                            starts_at: new Date(copyDate).toISOString(),
                          });
                        for (const b of blocks) {
                          const bytes = new Uint8Array(
                            await crypto.subtle.digest(
                              "SHA-256",
                              new TextEncoder().encode(id + b.id),
                            ),
                          );
                          const hex = Array.from(bytes.slice(0, 16), (v) =>
                            v.toString(16).padStart(2, "0"),
                          ).join("");
                          const blockId =
                            hex.slice(0, 8) +
                            "-" +
                            hex.slice(8, 12) +
                            "-4" +
                            hex.slice(13, 16) +
                            "-a" +
                            hex.slice(17, 20) +
                            "-" +
                            hex.slice(20);
                          if (
                            !w
                              .list("practice_blocks")
                              .some((v) => v.id === blockId)
                          )
                            await w.save("practice_blocks", {
                              id: blockId,
                              session_id: id,
                              title: b.title,
                              minutes: b.minutes,
                              cue: b.cue,
                              position: b.position,
                              clip_id: b.clip_id,
                              tactic_id: b.tactic_id,
                            });
                        }
                        setCopyKey("");
                        setCopyDate("");
                        setSession(id);
                      });
                    }}
                  >
                    <label>
                      {t("الموعد الجديد", "New time")}
                      <input
                        required
                        value={copyDate}
                        type="datetime-local"
                        onChange={(e) => setCopyDate(e.target.value)}
                      />
                    </label>
                    <button disabled={busy}>
                      {t("نسخ التمارين", "Copy exercises")}
                    </button>
                  </form>
                </details>
              )}
              <h3>{t("الحضور والتوافر", "Attendance and availability")}</h3>
              <p>
                {attendance.filter((v) => v.attendance === "present").length} /{" "}
                {players.length} {t("حاضر", "present")}
              </p>
              {players.map((p) => {
                const r = attendance.find((v) => v.player_id === p.id);
                return (
                  <div className="toolbar" key={p.id}>
                    <strong>{rowLabel(p)}</strong>
                    <select
                      aria-label={
                        rowLabel(p) + " · " + t("التوافر", "Availability")
                      }
                      disabled={busy}
                      value={s(r?.availability) || "unknown"}
                      onChange={(e) =>
                        void a.run(() =>
                          record(p, "availability", e.target.value),
                        )
                      }
                    >
                      <option value="unknown">{t("لم يرد", "No reply")}</option>
                      <option value="available">
                        {t("متاح", "Available")}
                      </option>
                      <option value="declined">{t("اعتذر", "Declined")}</option>
                    </select>
                    <button
                      disabled={busy}
                      aria-pressed={r?.attendance === "present"}
                      onClick={() =>
                        void a.run(() => record(p, "attendance", "present"))
                      }
                    >
                      {t("حاضر", "Present")}
                    </button>
                    <button
                      disabled={busy}
                      aria-pressed={r?.attendance === "absent"}
                      onClick={() =>
                        void a.run(() => record(p, "attendance", "absent"))
                      }
                    >
                      {t("غائب", "Absent")}
                    </button>
                  </div>
                );
              })}
              <h3>{t("فقرات الحصة", "Practice sequence")}</h3>
              <ol>
                {blocks.map((b) => (
                  <li key={b.id}>
                    {s(b.title)} · {s(b.minutes)} {t("دقيقة", "min")}
                    <p>{s(b.cue)}</p>
                    {evidence(b.clip_id)}
                  </li>
                ))}
              </ol>
              {!!blocks.length && (
                <button onClick={() => setStage(0)}>
                  {t("ابدأ الشرح في الملعب", "Start courtside view")}
                </button>
              )}
              {can && (
                <form
                  className="editor"
                  onSubmit={(e) => {
                    e.preventDefault();
                    const form = e.currentTarget;
                    const f = new FormData(form);
                    void a.run(async () => {
                      await w.save("practice_blocks", {
                        session_id: session,
                        title: s(f.get("exercise")).trim(),
                        cue,
                        minutes: Number(minutes),
                        position: blocks.length,
                        clip_id: selectedClip?.id || null,
                        tactic_id:
                          boards.find((b) => b.id === tactic)?.id || null,
                      });
                      form.reset();
                      setCue("");
                      setExercise("");
                      setTactic("");
                    });
                  }}
                >
                  <SelectRow
                    label={t(
                      "استخدم تمرينًا سابقًا",
                      "Use a previous exercise",
                    )}
                    rows={priorBlocks}
                    value=""
                    onChange={(id) => {
                      const b = priorBlocks.find((v) => v.id === id);
                      if (b) {
                        setExercise(s(b.title));
                        setCue(s(b.cue));
                        setMinutes(s(b.minutes));
                        setClip(s(b.clip_id));
                        setTactic(s(b.tactic_id));
                      }
                    }}
                  />
                  <details>
                    <summary>
                      {t("مكتبة تمارين كرة اليد", "Handball exercise library")}
                    </summary>
                    <label>
                      {t(
                        "ابحث بالهدف أو المركز",
                        "Search by objective or position",
                      )}
                      <input
                        type="search"
                        value={librarySearch}
                        onChange={(e) => setLibrarySearch(e.target.value)}
                      />
                    </label>
                    <div className="toolbar">
                      {practiceLibrary
                        .filter((p) =>
                          [p.ar, p.en, p.arCue, p.enCue]
                            .join(" ")
                            .toLowerCase()
                            .includes(librarySearch.trim().toLowerCase()),
                        )
                        .map((p) => (
                          <button
                            type="button"
                            key={p.id}
                            onClick={() => {
                              setExercise(t(p.ar, p.en));
                              setCue(t(p.arCue, p.enCue));
                              setMinutes(String(p.minutes));
                            }}
                          >
                            {t(p.ar, p.en)}
                          </button>
                        ))}
                    </div>
                  </details>
                  <label>
                    {t("التمرين", "Exercise")}
                    <input
                      name="exercise"
                      value={exercise}
                      onChange={(e) => setExercise(e.target.value)}
                      required
                      maxLength={180}
                    />
                  </label>
                  <label>
                    {t("دقائق", "Minutes")}
                    <input
                      type="number"
                      required
                      min="1"
                      max="300"
                      value={minutes}
                      onChange={(e) => setMinutes(e.target.value)}
                    />
                  </label>
                  <SelectRow
                    label={t("لوحة تكتيكية", "Tactical board")}
                    rows={boards}
                    value={tactic}
                    onChange={setTactic}
                  />
                  <label>
                    {t("توجيه المدرب", "Coaching cue")}
                    <textarea
                      value={cue}
                      onChange={(e) => setCue(e.target.value)}
                    />
                  </label>
                  <SelectRow
                    label={t("لقطة للشرح", "Teaching clip")}
                    rows={clips}
                    value={selectedClip?.id || ""}
                    onChange={setClip}
                  />
                  <button disabled={busy}>
                    {t("أضف التمرين", "Add exercise")}
                  </button>
                </form>
              )}
            </Panel>
          )}
          <Panel title={t("ما الذي نريد تحسينه؟", "Development goals")}>
            {can && (
              <form
                className="editor"
                onSubmit={(e) => {
                  e.preventDefault();
                  void a.run(async () => {
                    await w.save("development_goals", {
                      team_id: teamId,
                      title: goal.trim(),
                      player_id: player || null,
                      clip_id: selectedClip?.id || null,
                    });
                    setGoal("");
                  });
                }}
              >
                <label>
                  {t("هدف قابل للملاحظة", "Observable goal")}
                  <input
                    required
                    maxLength={180}
                    value={goal}
                    onChange={(e) => setGoal(e.target.value)}
                  />
                </label>
                <SelectRow
                  label={t("للاعب (اختياري)", "Player (optional)")}
                  rows={players}
                  value={player}
                  onChange={setPlayer}
                />
                <SelectRow
                  label={t("دليل الهدف", "Goal evidence")}
                  rows={clips}
                  value={selectedClip?.id || ""}
                  onChange={setClip}
                />
                <button disabled={busy || !goal.trim()}>
                  {t("احفظ الهدف", "Save goal")}
                </button>
              </form>
            )}
            {goals.map((g) => (
              <article key={g.id}>
                <strong>{s(g.title)}</strong> {evidence(g.clip_id)}
                <select
                  aria-label={t("تقييم الهدف", "Goal assessment")}
                  disabled={busy}
                  value={s(g.status) || "open"}
                  onChange={(e) =>
                    void a.run(() =>
                      w.save("development_goals", {
                        ...g,
                        status: e.target.value,
                      }),
                    )
                  }
                >
                  <option value="open">{t("قيد المتابعة", "Open")}</option>
                  <option value="improved">{t("اتحسّن", "Improved")}</option>
                  <option value="working">
                    {t("يحتاج تدريب", "Needs work")}
                  </option>
                  <option value="insufficient">
                    {t("العينة غير كافية", "Insufficient evidence")}
                  </option>
                </select>
                <SelectRow
                  label={t("دليل المتابعة", "Follow-up evidence")}
                  rows={clips}
                  value={s(g.review_clip_id)}
                  onChange={(id) => {
                    if (can)
                      void a.run(() =>
                        w.save("development_goals", {
                          ...g,
                          review_clip_id: id || null,
                        }),
                      );
                  }}
                />
                {evidence(g.review_clip_id)}
              </article>
            ))}
          </Panel>
        </>
      )}
      {a.error && <p role="alert">{a.error}</p>}
    </main>
  );
}
