"use client";
import { useState } from "react";
import Link from "next/link";
import { useWorkspace } from "./provider";
import { useAction } from "./controls";
import {
  alignedBenchMark,
  benchResult,
  matchingBenchEvents,
  shootingSide,
} from "@/features/analysis/bench-evidence";
import { formatTime } from "@/lib/video/time";
import { canWrite } from "@/lib/permissions/roles";
import { positionAt } from "@/lib/analytics/metrics";
import { addCoachClipToMeeting, saveCoachMeeting } from "@/features/analysis/coach-clips";
import { n, s, type Row } from "@/types/workspace";

export function BenchEvidence({
  mark,
  match,
  session,
  onSeek,
  captureTime,
}: {
  mark: Row;
  match: Row;
  session?: Row;
  onSeek?: (ms: number) => void;
  captureTime?: () => number;
}) {
  const w = useWorkspace(),
    a = useAction(),
    t = w.t;
  const [selected, setSelected] = useState("");
  const [reviewTime, setReviewTime] = useState<number>();
  const [meetingId,setMeetingId]=useState("");
  const video = w.list("videos").find((v) => v.id === session?.video_id);
  const marks = w.list("bench_marks"),
    events = w.list("events"),
    shots = w.list("shot_attempts");
  const alignment =
    session && video
      ? alignedBenchMark(
          mark,
          match,
          session,
          video,
          w.list("video_clock_segments"),
          reviewTime,
        )
      : null;
  const existing = events.find((e) => e.id === mark.event_id);
  const clip = w.list("clips").find((c) => c.id === mark.clip_id);
  const ownTeam = w.list("teams").find((team) => team.is_own_team &&
    (team.id === match.home_team_id || team.id === match.away_team_id));
  const [now] = useState(Date.now);
  const nextPractice = w.list("practice_sessions")
    .filter((item) => item.team_id === ownTeam?.id && Date.parse(s(item.starts_at)) >= now)
    .sort((a, b) => Date.parse(s(a.starts_at)) - Date.parse(s(b.starts_at)))[0];
  const candidates = session
    ? matchingBenchEvents(mark, match, session, events, marks)
        .filter(e=>alignment && Math.abs(n(e.timestamp_ms)-alignment.at)<=15000)
    : [];
  const can = Boolean(
    alignment && canWrite(w.role, "bench_marks") && canWrite(w.role, "events"),
  );
  const result = benchResult(mark);
  const canCreate = Boolean(
    result || mark.kind === "loss" || mark.kind === "suspension",
  );

  async function saveClip(eventId?: string) {
    if (!alignment || !session || !video)
      throw new Error("Calibrate the primary match video");
    const saved = clip ?? w.list("clips").find((c) => c.id === mark.id);
    const canonical=events.find(e=>e.id===eventId);
    const evidenceStart=canonical?Math.max(0,Math.min(alignment.start,n(canonical.timestamp_ms)-2000)):alignment.start;
    const evidenceEnd=canonical?Math.min(n(video.duration_ms),Math.max(alignment.end,n(canonical.timestamp_ms)+2000)):alignment.end;
    if(saved && canonical && (n(canonical.timestamp_ms)<n(saved.start_ms)||n(canonical.timestamp_ms)>n(saved.end_ms)))
      throw new Error(t("الحدث خارج حدود المقطع المحفوظ. راجع حدود المقطع قبل الربط.","Event is outside the saved clip. Review its range before linking."));
    const item =
      saved ??
      (await w.save("clips", {
        id: mark.id,
        match_id: match.id,
        video_id: video.id,
        title:
          t("لحظة الدكة", "Bench moment") +
          " · " +
          formatTime(alignment.at),
        start_ms: evidenceStart,
        end_ms: evidenceEnd,
      }));
    const linkedEvent = eventId || s(mark.event_id);
    if (
      linkedEvent &&
      !w
        .list("evidence_links")
        .some((e) => e.event_id === linkedEvent && e.clip_id === item.id)
    )
      await w.save("evidence_links", {
        id: mark.id,
        event_id: linkedEvent,
        clip_id: item.id,
      });
    await w.save("bench_marks", {
      ...mark,
      clip_id: item.id,
      ...(eventId ? { event_id: eventId } : {}),
    });
  }
  async function reconcile() {
    if (!alignment || !session || !video)
      throw new Error("Calibrate the primary match video");
    if (mark.event_id) return;
    if (selected !== "new") {
      const candidate = candidates.find((e) => e.id === selected);
      if (!candidate) throw new Error("Select an existing event");
      await saveClip(candidate.id);
      return;
    }
    if (!canCreate || mark.clock_known === false)
      throw new Error(t("اضبط وقت اللعب قبل إنشاء حدث.", "Set the match clock before creating an event."));
    const team = match[shootingSide(mark) + "_team_id"];
    const actor = mark.kind === "save" ? null : (mark.player_id ?? null);
    const position = actor
      ? positionAt(
          w
            .list("on_court_intervals")
            .filter((v) => v.analysis_session_id === session.id),
          s(actor),
          n(mark.period),
          n(mark.clock_ms),
        )
      : null;
    const event =
      events.find((e) => e.id === mark.id) ??
      (await w.save("events", {
        id: mark.id,
        match_id: match.id,
        analysis_session_id: session.id,
        timestamp_ms: alignment.at,
        period: mark.period,
        match_clock_ms: mark.clock_ms,
        team_id: team,
        actor_player_id: actor,
        actor_position: position,
        event_type: result
          ? "shot"
          : mark.kind === "loss"
            ? "turnover"
            : "two_minute_penalty",
        outcome:
          result === "goal"
            ? "success"
            : result && result !== "unknown"
              ? "failure"
              : "unknown",
        note: t("تمت مراجعته من علامة الدكة", "Reviewed from bench mark"),
      }));
    if (result && !shots.some((v) => v.event_id === event.id))
      await w.save("shot_attempts", {
        id: mark.id,
        event_id: event.id,
        shooter_id: actor,
        shooter_position: position,
        goalkeeper_id:
          mark.goalkeeper_id ??
          (mark.kind === "save" ? (mark.player_id ?? null) : null),
        empty_goal: false,
        result,
        zone: mark.shot_zone ?? null,
        review_required: result === "unknown",
      });
    await saveClip(event.id);
  }
  return (
    <div className="toolbar" data-slot="bench-evidence">
      {!alignment && !clip && (
        <small>{mark.clock_known === false
          ? t("حدد لحظة العلامة في الفيديو", "Locate the mark in the video")
          : t("تحتاج معايرة الفيديو", "Needs video alignment")}</small>
      )}
      {video && !clip && !existing && canWrite(w.role, "bench_marks") && (
        <details>
          <summary>{t("حدد اللحظة يدويًا", "Set video time manually")}</summary>
          {captureTime && (
            <button type="button" onClick={() => setReviewTime(captureTime())}>
              {t("استخدم موضع الفيديو الحالي", "Use current video position")}
            </button>
          )}
          <form onSubmit={(e) => {
            e.preventDefault();
            const seconds = Number(new FormData(e.currentTarget).get("seconds"));
            setReviewTime(Math.round(seconds * 1000));
          }}>
            <label>
              {t("الوقت من بداية الفيديو بالثواني", "Seconds from video start")}
              <input name="seconds" type="number" dir="ltr" min="0"
                max={(n(video.duration_ms) - 1) / 1000} step="0.001" required />
            </label>
            <button type="submit">{t("استخدم هذا الوقت", "Use this time")}</button>
          </form>
        </details>
      )}
      {alignment &&
        (onSeek ? (
          <button type="button" onClick={() => onSeek(alignment.at)}>
            {t("شاهد", "Watch")}
          </button>
        ) : (
          <Link
            href={`/matches/${match.id}?mode=analysis&session=${session!.id}&at=${alignment.at}`}
          >
            {t("شاهد", "Watch")}
          </Link>
        ))}
      {clip && (
        <>
          <Link href={`/matches/${match.id}?mode=analysis&at=${clip.start_ms}`}>
            {t("المقطع المحفوظ", "Saved clip")}
          </Link>
          <Link href={`/training?${new URLSearchParams({
            clip: clip.id,
            ...(ownTeam ? { team: ownTeam.id } : {}),
            ...(nextPractice ? { session: nextPractice.id } : {}),
          })}`}>
            {nextPractice ? t("أضف للحصة القادمة", "Add to next practice") : t("استخدم في التدريب", "Use in practice")}
          </Link>
          <Link href="/meetings">{t("الاجتماعات", "Meetings")}</Link>
          {session && video && canWrite(w.role,"presentation_items") && (
            <details>
              <summary>{t("أضف للاجتماع","Add to meeting")}</summary>
              <select aria-label={t("اختر الاجتماع","Choose meeting")} value={meetingId} onChange={e=>setMeetingId(e.target.value)}>
                <option value="">{t("اجتماع جديد للمباراة","New match meeting")}</option>
                {w.list("presentations").map(p=><option key={p.id} value={p.id}>{s(p.title)}</option>)}
              </select>
              <button disabled={a.busy} onClick={()=>void a.run(async()=>{
                const scope={organizationId:w.org,matchId:match.id,sessionId:session.id,videoId:video.id};
                const store={role:w.role,rows:w.rows,save:w.save};
                const meeting=meetingId?w.list("presentations").find(p=>p.id===meetingId):await saveCoachMeeting(scope,t("مراجعة المباراة","Match review"),store);
                if(!meeting) throw new Error("Meeting unavailable");
                setMeetingId(meeting.id);
                await addCoachClipToMeeting(scope,clip.id,meeting.id,"",{...store,rows:{...w.rows,presentations:[...w.list("presentations").filter(p=>p.id!==meeting.id),meeting]}});
              })}>{t("احفظ في الاجتماع","Save in meeting")}</button>
              {meetingId&&<Link href={`/meetings/${meetingId}`}>{t("افتح الاجتماع","Open meeting")}</Link>}
            </details>
          )}
        </>
      )}
      {existing && (
        <small>
          {t("مرتبط بحدث المباراة", "Linked to match event")} ·{" "}
          {formatTime(n(existing.timestamp_ms))}
        </small>
      )}
      {can && !clip && (
        <button disabled={a.busy} onClick={() => void a.run(() => saveClip())}>
          {t("احفظ مقطع الدليل", "Save evidence clip")}
        </button>
      )}
      {can && canCreate && !existing && (
        <details>
          <summary>
            {t("طابق مع حدث المباراة بعد المشاهدة", "Reconcile after watching")}
          </summary>
          <p>
            {t(
              "اختر الحدث الموجود إن كان نفس الموقف، أو أكد إنشاء حدث جديد بعد مراجعة الفيديو.",
              "Choose the existing event if it is the same situation, or confirm a new event after review.",
            )}
          </p>
          <select
            aria-label={t("حدث المباراة", "Match event")}
            value={selected}
            onChange={(e) => setSelected(e.target.value)}
          >
            <option value="">—</option>
            {candidates.map((e) => (
              <option key={e.id} value={e.id}>
                {s(e.event_type)} · {formatTime(n(e.timestamp_ms))} ·{" "}
                {s(shots.find((sh) => sh.event_id === e.id)?.result)}
              </option>
            ))}
            {mark.clock_known !== false && <option value="new">
              {t("حدث جديد بعد التحقق", "Verified new event")}
            </option>}
          </select>
          <button
            disabled={!selected || a.busy}
            onClick={() => void a.run(reconcile)}
          >
            {t("اعتمد الربط", "Confirm reconciliation")}
          </button>
        </details>
      )}
      {a.error && <p role="alert">{a.error}</p>}
    </div>
  );
}
