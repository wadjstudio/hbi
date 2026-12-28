"use client";
import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useWorkspace } from "./provider";
import { Panel, Notice, SelectRow, useAction, rowLabel } from "./controls";
import { AnnotationLibrary } from "./annotation-library";
import { ReviewQueue } from "./review-queue";
import { LocalAnalysisReview } from "./local-analysis-review";
import { CoachClips } from "./coach-clips";
import { proposalClipId, reviewKey } from "@/features/analysis/local-results";
import { useTrackingReview } from "@/features/analysis/use-tracking-review";
import { useEventHistory } from "@/features/analysis/use-event-history";
import {
  taggingShortcut,
  type TagButton,
} from "@/features/analysis/tagging-shortcuts";
import { useEventForm } from "@/features/analysis/use-event-form";
import { useAnnotationDraft } from "@/features/analysis/use-annotation-draft";
import { usePlayback } from "@/features/video/use-playback";
import { TrackingReview, type TrackingSelection } from "./tracking-review";
import { BrowserScanPanel } from "./browser-scan-panel";
import { EventParticipants } from "./event-participants";
import { parseEventCourtPosition } from "@/features/analysis/contracts";
import { matchLabel } from "./entities";
import { getLocalSource, registerLocalSource } from "@/lib/video/local-sources";
import { inspectVideo } from "@/lib/video/fingerprint";
import { matchClock, formatTime } from "@/lib/video/time";
import { positionAt } from "@/lib/analytics/metrics";
import { s, n, type Row, type Drawing } from "@/types/workspace";
import { canWrite } from "@/lib/permissions/roles";
import {
  filterWorkbenchEvents,
  workbenchFilters,
} from "@/features/analysis/workbench";
import { isReferenceMatch } from "@/features/matches/reference-match";
import { MatchHub } from "./match-hub";
import { MatchContext } from "./match-context";
import { VideoTransport } from "./video-transport";
import { VideoSourceSettings } from "./video-source-settings";
import { AnalysisTimeline } from "./analysis-timeline";
import { QuickTagDock } from "./quick-tag-dock";
import { SessionAnalysisRail } from "./session-analysis-rail";
import { EvidenceDrawer } from "./evidence-drawer";
import { attachYouTubeSource } from "@/features/video/source";
import { analysisLabel } from "@/features/analysis/labels";
import * as Tabs from "@radix-ui/react-tabs";
import { AnalysisSplit } from "./analysis-split";
import { MatchDashboard } from "./match-dashboard";
import { SessionStatistics } from "./session-statistics";
import { LineupOverview } from "./lineup-overview";
import { LineupEditors } from "./lineup-editors";
import { ClockCalibration } from "./clock-calibration";
import { SessionSettings } from "./session-settings";
import { ShotDetailPanel } from "./shot-detail-panel";
import { EventEditor } from "./event-editor";
import { VideoAdvancedTools } from "./video-advanced-tools";
import { VideoSurface } from "./video-surface";
import { EventFeed } from "./event-feed";
import { lineupSnapshot } from "@/features/players/lineup-snapshot";
import {
  historicalIntelligence,
  evidenceSource,
  type IntelligenceScope,
} from "@/features/analysis/intelligence-scope";
export function VideoWorkspace({
  matchId: initialMatch,
  initialSession = "",
  initialTimeMs = 0,
  initialTab = "analytics",
}: {
  matchId?: string;
  initialSession?: string;
  initialTimeMs?: number;
  initialTab?: string;
}) {
  const w = useWorkspace(),
    a = useAction();
  const [matchId, setMatch] = useState(initialMatch ?? ""),
    [sessionId, setSession] = useState(initialSession),
    [videoId, setVideo] = useState(""),
    [url, setUrl] = useState(""),
    [tab, setTab] = useState(initialTab);
  const [sourceFile, setSourceFile] = useState<File | null>(null);
  const [showTracking, setShowTracking] = useState(false);
  const [trackingSelection, setTrackingSelection] = useState<TrackingSelection>(null);
  const [intelligenceScope, setIntelligenceScope] =
    useState<IntelligenceScope>("session");
  const [requestedEvent, setRequestedEvent] = useState("");
  useEffect(() => {
    queueMicrotask(() =>
      setRequestedEvent(
        new URLSearchParams(window.location.search).get("event") ?? "",
      ),
    );
  }, []);
  const [editorOpen, setEditorOpen] = useState(false),
    [focusTeam, setFocusTeam] = useState(""),
    [selectedId, setSelectedId] = useState(""),
    [evidence, setEvidence] = useState<{ title: string; events: Row[] } | null>(
      null,
    );
  const source = useRef(""),
    surface = useRef<HTMLDivElement>(null);
  const eventHistory = useEventHistory(w.save);
  const draft = useAnnotationDraft();
  const {
    setAnnotate, setAnnotation, setAnnotationId, setAnnotationSnapshot,
    setAnnotationStart, setAnnotationEnd,
  } = draft;
  const [goalPoint, setGoalPoint] = useState<{ x: number; y: number } | null>(
    null,
  );
  const form = useEventForm();
  const {
    templateId, team, setTeam, actor, setActor, keeper, setKeeper,
    eventType, setEventType, phase, setPhase, eventX, setEventX, eventY,
    setEventY, result, setResult, empty, setEmpty, shotType, setShotType,
    distance, setDistance, rebound, setRebound, fastBreak, setFastBreak, zone,
    setZone, outcome, setOutcome, scoreFor, setScoreFor, scoreAgainst,
    setScoreAgainst, numericalFor, setNumericalFor, numericalAgainst,
    setNumericalAgainst, note, setNote, terms, pre, setPre, post,
    setPost,
  } = form;
  const [editId, setEdit] = useState(""),
    [editSnapshot, setEditSnapshot] = useState<{
      event: Row;
      shot: Row | undefined;
    } | null>(null);
  const [court, setCourt] = useState<{ x: number; y: number } | null>(null),
    [period, setPeriod] = useState(1),
    [segEnd, setSegEnd] = useState(0);
  const [starting, setStarting] = useState(true),
    [position, setPosition] = useState("CB"),
    [filter, setFilter] = useState("all"),
    [participantFilter, setParticipantFilter] = useState("");
  const match = w.list("matches").find((r) => r.id === matchId),
    sessions = w
      .list("analysis_sessions")
      .filter((r) => r.match_id === matchId && r.organization_id === w.org),
    session =
      sessions.find((r) => r.id === sessionId) ??
      (!sessionId
        ? (sessions.find((r) =>
            w
              .list("events")
              .some(
                (event) =>
                  event.id === requestedEvent &&
                  event.organization_id === w.org &&
                  event.match_id === matchId &&
                  event.analysis_session_id === r.id,
              ),
          ) ?? sessions.find((r) => r.is_primary))
        : undefined),
    sid = session?.id ?? "",
    video = w
      .list("videos")
      .find((r) => r.id === (videoId || session?.video_id));
  const trackingScope = reviewKey(w.user, w.org, sid, video?.id ?? "");
  const tracking = useTrackingReview(trackingScope, video);
  function selectTrack(frame: number, track: number) {
    const sample = tracking.draft?.report.frames[frame];
    if (!sample || !sample.persons.some((p) => p.track_id === track)) return;
    pause(); seek(sample.video_ms);
    setTrackingSelection({ scope: trackingScope, frame, track });
    setTab("automatic");
  }
  const playback = usePlayback({
    video,
    url,
    online: w.online,
    initialTimeMs,
    t: w.t,
  });
  const {
    time, setTime, playing, setPlaying, playbackError, setPlaybackError,
    player, onlinePlayer, setOnlineReady, setOnlineDuration, onlineRates,
    isOnlineSource, duration,
    available, seek, pause, togglePlayback, captureTime,
  } = playback;
  const events = w
      .list("events")
      .filter((r) => r.analysis_session_id === sid)
      .sort((a, b) => n(a.timestamp_ms) - n(b.timestamp_ms)),
    eventIds = new Set(events.map((e) => e.id)),
    shots = w.list("shot_attempts").filter((r) => eventIds.has(s(r.event_id))),
    possessions = w
      .list("possessions")
      .filter((r) => r.analysis_session_id === sid),
    open = possessions.find((r) => r.end_ms == null),
    segments = w
      .list("video_clock_segments")
      .filter((r) => r.analysis_session_id === sid),
    clock = matchClock(segments, time),
    intervals = w
      .list("on_court_intervals")
      .filter((r) => r.analysis_session_id === sid),
    annotations = w
      .list("video_annotations")
      .filter(
        (r) =>
          r.organization_id === w.org &&
          r.video_id === video?.id &&
          r.analysis_session_id === sid &&
          n(r.start_ms) <= time &&
          time < n(r.end_ms),
      );
  const roster = w.list("match_roster").filter((r) => r.match_id === matchId),
    players = w
      .list("players")
      .filter((p) =>
        roster.some((r) => r.player_id === p.id && r.team_id === team),
      ),
    keepers = w
      .list("players")
      .filter((p) =>
        roster.some((r) => r.player_id === p.id && r.team_id !== team),
      ),
    teams = w
      .list("teams")
      .filter(
        (r) => r.id === match?.home_team_id || r.id === match?.away_team_id,
      ),
    filtered = filterWorkbenchEvents(events, shots, filter, participantFilter, {
      possessions,
      assignments: w.list("possession_tactics"),
      terms: w.list("tactical_terms"),
    });
  const [tagToast, setTagToast] = useState("");
  const tagToastTimer = useRef<number | null>(null);
  const intelligenceTeam = teams.some((t) => t.id === focusTeam)
    ? focusTeam
    : teams.some((t) => t.id === team)
      ? team
      : teams[0]?.id || teams[1]?.id || "";
  const lineupTeamId = teams.some((row) => row.id === team)
    ? team
    : s(match?.home_team_id);
  const lineupState = lineupSnapshot(
    { organizationId: w.org, matchId, sessionId: sid },
    lineupTeamId,
    clock,
    { roster, intervals },
  );
  const lineupPlayers = w
    .list("players")
    .filter(
      (row) =>
        row.organization_id === w.org &&
        lineupState.roster.some((entry) => entry.player_id === row.id),
    );
  const lineupWritable = Boolean(
    available && sid && !a.busy && canWrite(w.role, "on_court_intervals"),
  );
  const canSave = Boolean(
    sid && team && (available || editId) && canWrite(w.role, "events"),
  );
  const historicalSample =
    intelligenceScope === "session"
      ? null
      : historicalIntelligence(
          w.org,
          intelligenceTeam,
          matchId,
          intelligenceScope,
          {
            matches: w.list("matches"),
            sessions: w.list("analysis_sessions"),
            events: w.list("events"),
            possessions: w.list("possessions"),
            shots: w.list("shot_attempts"),
          },
        );
  const railEvents = historicalSample
    ? filterWorkbenchEvents(
        historicalSample.events,
        historicalSample.shots,
        filter,
        participantFilter,
        {
          possessions: historicalSample.possessions,
          assignments: w.list("possession_tactics"),
          terms: w.list("tactical_terms"),
        },
      )
    : filtered;
  useEffect(() => {
    const linked = getLocalSource(`${w.user}:${w.org}`, video?.id ?? "");
    queueMicrotask(() => setUrl(linked || ""));
  }, [video?.id, w.user, w.org]);
  function clearEditing() {
    setEventX("");
    setEventY("");
    setEdit("");
    setEditSnapshot(null);
    setAnnotate(false);
    setAnnotationSnapshot(null);
    setAnnotationId("");
    setAnnotation([]);
    eventHistory.reset();
  }
  async function attachOnline(url: string) {
    if (!match || !w.online) throw new Error("Select a match while online");
    const attached = await attachYouTubeSource({
      org: w.org,
      role: w.role,
      match,
      url,
      videos: w.list("videos"),
      sessions,
      save: w.save,
    });
    if (attached.video.id === video?.id && attached.session.id === sid) return;
    clearEditing();
    setSession(attached.session.id);
    setVideo(attached.video.id);
    setSourceFile(null);
    setTime(0);
    setPlaying(false);
    setOnlineDuration(0);
    setOnlineReady(false);
    setPlaybackError("");
    setTeam(s(match.home_team_id));
  }
  function base(): Partial<Row> {
    if (!sid) throw new Error(w.t("اربط فيديو أولًا", "Attach video first"));
    return {
      analysis_session_id: sid,
      match_id: matchId,
      team_id: team || match?.home_team_id,
      period: clock?.period ?? period,
    };
  }
  async function attach(file: File, asNew = false) {
    if (!match) throw new Error("Select match");
    const meta = await inspectVideo(file);
    if (
      !asNew &&
      video?.local_fingerprint &&
      (video.local_fingerprint !== meta.fingerprint ||
        Math.abs(n(video.duration_ms) - meta.duration) > 1000)
    ) {
      URL.revokeObjectURL(meta.url);
      throw new Error(
        w.t("الملف مختلف عن المصدر المسجل", "File differs from saved source"),
      );
    }
    let v = asNew || isOnlineSource ? undefined : video;
    if (!v)
      v = await w.save("videos", {
        match_id: matchId,
        storage_mode: "local",
        status: "ready",
        original_filename: file.name,
        mime_type: file.type,
        file_size_bytes: file.size,
        duration_ms: meta.duration,
        width: meta.width,
        height: meta.height,
        local_fingerprint: meta.fingerprint,
      });
    if (asNew || !session || isOnlineSource) {
      const created = await w.save("analysis_sessions", {
        match_id: matchId,
        video_id: v.id,
        title: asNew ? file.name : matchLabel(match, w.list("teams")),
        is_primary: !sessions.some((r) => r.is_primary),
      });
      setSession(created.id);
    } else if (!session.video_id) {
      await w.save("analysis_sessions", { ...session, video_id: v.id });
    }
    clearEditing();
    setPlaybackError("");
    setTime(!asNew && video && !isOnlineSource ? time : 0);
    setVideo(v.id);
    setSegEnd(meta.duration / 1000);
    registerLocalSource(`${w.user}:${w.org}`, v.id, meta.url);
    setSourceFile(file);
    source.current = meta.url;
    setUrl(meta.url);
    setTeam(s(match.home_team_id));
  }
  async function record(
    selectedType = eventType,
    selectedResult = result,
    selectedOutcome = outcome,
  ) {
    if (!team) throw new Error("Select team");
    const eventLocation =
      selectedType === "shot" ? {} : parseEventCourtPosition(eventX, eventY);
    const existing =
      editSnapshot?.event.id === editId
        ? editSnapshot.event
        : events.find((r) => r.id === editId);
    const oldShot =
      editSnapshot?.event.id === editId
        ? editSnapshot.shot
        : shots.find((r) => r.event_id === editId);
    const timestamp = existing ? n(existing.timestamp_ms) : captureTime();
    const capturedClock = matchClock(segments, timestamp);
    const e = await w.save("events", {
      ...existing,
      ...base(),
      timestamp_ms: timestamp,
      period: capturedClock?.period ?? period,
      match_clock_ms: capturedClock?.clockMs ?? null,
      event_type: selectedType,
      outcome:
        selectedType === "shot"
          ? selectedResult === "goal"
            ? "success"
            : selectedResult === "unknown"
              ? "unknown"
              : "failure"
          : selectedOutcome,
      score_for: scoreFor === "" ? null : Number(scoreFor),
      score_against: scoreAgainst === "" ? null : Number(scoreAgainst),
      actor_player_id: actor || null,
      ...eventLocation,
      actor_position:
        actor && capturedClock
          ? positionAt(
              intervals,
              actor,
              capturedClock.period,
              capturedClock.clockMs,
            )
          : null,
      possession_id: existing?.possession_id ?? open?.id ?? null,
      phase,
      note,
      numerical_for: numericalFor,
      numerical_against: numericalAgainst,
    });
    const isShotEvent = [
      "shot",
      "goal",
      "save",
      "miss",
      "blocked_shot",
      "seven_meter_shot",
    ].includes(selectedType);
    const derivedResult =
      selectedType === "goal"
        ? "goal"
        : selectedType === "save"
          ? "save"
          : selectedType === "miss"
            ? "miss"
            : selectedType === "blocked_shot"
              ? "blocked"
              : selectedResult;
    let sh: Row | undefined;
    if (isShotEvent)
      sh = await w.save("shot_attempts", {
        ...oldShot,
        event_id: e.id,
        shooter_id: actor || null,
        goalkeeper_id: empty ? null : keeper || null,
        shooter_position: e.actor_position,
        result: derivedResult,
        empty_goal: empty,
        zone: selectedType === "seven_meter_shot" ? "seven_meter" : zone,
        court_x: court?.x ?? null,
        court_y: court?.y ?? null,
        goal_x: goalPoint?.x ?? null,
        goal_y: goalPoint?.y ?? null,
        distance_m: distance ? Number(distance) : null,
        shot_type_id: shotType || null,
        rebound,
        starts_fast_break: fastBreak,
        review_required: derivedResult === "unknown",
      });
    else if (oldShot) await w.save("shot_attempts", oldShot, true);
    eventHistory.push({
      event: e,
      shot: sh,
      previousEvent: existing,
      previousShot: oldShot,
    });
    if (tagToastTimer.current != null) window.clearTimeout(tagToastTimer.current);
    const savedLabel = isShotEvent
      ? analysisLabel(derivedResult === "unknown" ? "shot" : derivedResult, w.lang)
      : analysisLabel(selectedType, w.lang);
    setTagToast(
      w.t(
        `تم حفظ: ${savedLabel} (${formatTime(timestamp)}) ✓`,
        `Saved: ${savedLabel} (${formatTime(timestamp)}) ✓`,
      ),
    );
    tagToastTimer.current = window.setTimeout(() => setTagToast(""), 3200);
    setEdit("");
    setNote("");
    setEventX("");
    setEventY("");
  }
  const keydownRef = useRef<(e: KeyboardEvent) => void>(null);
  useEffect(() => {
    keydownRef.current = (e: KeyboardEvent) => {
      if (e.defaultPrevented) return;
      if (
        e.target instanceof Element &&
        e.target.closest(
          "input,textarea,select,button,a,summary,[role=button],[role=separator],[role=tab],[role=region][tabindex],[contenteditable=true]",
        )
      )
        return;
      if (e.code === "Space") e.preventDefault();
      const shortcut = taggingShortcut(e, {
        canSave,
        editing: Boolean(editId),
        busy: a.busy,
        buttons: (w.list("tagging_templates").find((r) => r.id === templateId)
          ?.buttons ?? []) as TagButton[],
      });
      if (!shortcut) return;
      if (shortcut.action === "play") void a.run(togglePlayback);
      else if (shortcut.action === "back") seek(Math.max(0, time - 5000));
      else if (shortcut.action === "forward")
        seek(Math.min(duration, time + 5000));
      else if (shortcut.action === "tag") {
        const { button } = shortcut;
        if (button) {
          setPre(button.pre_seconds);
          setPost(button.post_seconds);
        }
        void a.run(() => record(button?.event_type));
      } else {
        const { action } = shortcut;
        e.preventDefault();
        void a.run(() => eventHistory.step(action));
      }
    };
  });
  useEffect(() => {
    const handler = (e: KeyboardEvent) => keydownRef.current?.(e);
    window.addEventListener("keydown", handler);
    return () => window.removeEventListener("keydown", handler);
  }, []);
  async function clip(e?: Row) {
    const resolved = e
      ? evidenceSource(
          w.org,
          e,
          w.list("matches"),
          w.list("analysis_sessions"),
          w.list("videos"),
        )
      : null;
    const clipVideo = e ? resolved?.video : video;
    const clipMatch = e ? resolved?.match.id : matchId;
    if (!clipVideo || !clipMatch)
      throw new Error("Evidence video missing or incompatible");
    const ms = e ? n(e.timestamp_ms) : captureTime();
    const start = Math.max(0, Math.round(ms - pre * 1000));
    const clipDuration =
      n(clipVideo.duration_ms) || (clipVideo.id === video?.id ? duration : 0);
    const end = Math.min(clipDuration, Math.round(ms + post * 1000));
    if (end <= start)
      throw new Error(
        w.t(
          "وقت المقطع خارج مدة الفيديو",
          "Clip time falls outside video duration",
        ),
      );
    const existing =
      e &&
      w
        .list("clips")
        .find(
          (row) =>
            row.video_id === clipVideo.id &&
            n(row.start_ms) === start &&
            n(row.end_ms) === end &&
            w
              .list("evidence_links")
              .some(
                (link) => link.event_id === e.id && link.clip_id === row.id,
              ),
        );
    if (existing) return existing;
    const c = await w.save("clips", {
      video_id: clipVideo.id,
      match_id: clipMatch,
      title: e ? `${s(e.event_type)} ${formatTime(ms)}` : formatTime(ms),
      start_ms: start,
      end_ms: end,
    });
    if (e) await w.save("evidence_links", { clip_id: c.id, event_id: e.id });
    return c;
  }
  function edit(e: Row) {
    const sh = shots.find((r) => r.event_id === e.id);
    setEventX(s(e.shot_x));
    setEventY(s(e.shot_y));
    setEditorOpen(true);
    setSelectedId(e.id);
    setEditSnapshot({ event: e, shot: shots.find((r) => r.event_id === e.id) });
    seek(n(e.timestamp_ms));
    setEdit(e.id);
    setActor(sh ? s(sh.shooter_id) : s(e.actor_player_id));
    setTeam(s(e.team_id));
    setEventType(s(e.event_type));
    setNote(s(e.note));
    setScoreFor(s(e.score_for));
    setScoreAgainst(s(e.score_against));
    setOutcome(s(e.outcome) || "unknown");
    setPhase(s(e.phase) || "positional_attack");
    setNumericalFor(n(e.numerical_for ?? 6));
    setNumericalAgainst(n(e.numerical_against ?? 6));
    setResult(s(sh?.result) || "unknown");
    setKeeper(s(sh?.goalkeeper_id));
    setEmpty(Boolean(sh?.empty_goal));
    setZone(s(sh?.zone) || "unknown");
    setCourt(
      sh?.court_x != null ? { x: n(sh.court_x), y: n(sh.court_y) } : null,
    );
    setGoalPoint(
      sh?.goal_x != null ? { x: n(sh.goal_x), y: n(sh.goal_y) } : null,
    );
    setShotType(s(sh?.shot_type_id));
    setDistance(s(sh?.distance_m));
    setRebound(s(sh?.rebound) || "unknown");
    setFastBreak(Boolean(sh?.starts_fast_break));
  }
  useEffect(() => {
    const query = new URLSearchParams(window.location.search);
    const id = requestedEvent;
    if (id) {
      const e = events.find((r) => r.id === id);
      if (e) {
        queueMicrotask(() => {
          if (query.get("edit") === "1") {
            edit(e);
            return;
          }
          setTime(n(e.timestamp_ms));
          setSelectedId(e.id);
          if (player.current)
            player.current.currentTime = n(e.timestamp_ms) / 1000;
        });
      }
    }
    // Enter an explicit source event once; background refreshes preserve editing snapshots.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [sid, requestedEvent]);
  const missingAttempts = events.filter(
    (e) =>
      [
        "shot",
        "goal",
        "save",
        "miss",
        "blocked_shot",
        "seven_meter_shot",
      ].includes(s(e.event_type)) && !shots.some((sh) => sh.event_id === e.id),
  ).length;
  const pausedLayers = useRef(new Set<string>());
  useEffect(() => {
    const active = (w.rows.video_annotations ?? []).filter(
      (r) =>
        r.organization_id === w.org &&
        r.video_id === video?.id &&
        r.analysis_session_id === sid &&
        n(r.start_ms) <= time &&
        time < n(r.end_ms),
    );
    for (const layer of active)
      if (layer.pause_on_entry && !pausedLayers.current.has(layer.id)) {
        if (isOnlineSource) onlinePlayer.current?.pause();
        else player.current?.pause();
        pausedLayers.current.add(layer.id);
      }
    for (const id of pausedLayers.current)
      if (!active.some((r) => r.id === id)) pausedLayers.current.delete(id);
  }, [time, sid, w.rows, w.org, video?.id, player, onlinePlayer, isOnlineSource]);
  async function startPossession() {
    if (open) throw new Error("Close current possession");
    const timestamp = captureTime();
    const p = await w.save("possessions", {
      ...base(),
      sequence_no: Math.max(0, ...possessions.map((p) => n(p.sequence_no))) + 1,
      start_ms: timestamp,
      period: matchClock(segments, timestamp)?.period ?? period,
      phase,
      score_for: scoreFor === "" ? null : Number(scoreFor),
      score_against: scoreAgainst === "" ? null : Number(scoreAgainst),
      numerical_for: numericalFor,
      numerical_against: numericalAgainst,
    });
    for (const id of terms)
      await w.save("possession_tactics", { possession_id: p.id, term_id: id });
  }
  async function endPossession() {
    if (!open) return;
    await w.save("possessions", {
      ...open,
      end_ms: captureTime(),
      review_status: "reviewed",
    });
  }
  const showEvidence = (title: string, rows: Row[]) =>
    setEvidence({ title, events: rows });
  if (!match)
    return (
      <>
        <SelectRow
          label={w.t("المباراة", "Match")}
          rows={w
            .list("matches")
            .map((r) => ({ ...r, title: matchLabel(r, w.list("teams")) }))}
          value={matchId}
          onChange={setMatch}
        />
        <MatchHub />
      </>
    );
  return (
    <Tabs.Root
      className="video-workspace"
      value={tab}
      onValueChange={setTab}
      dir={w.lang === "ar" ? "rtl" : "ltr"}
    >
      <MatchContext
        match={match}
        session={session}
        clock={clock}
        timeMs={time}
        selector={
          <SelectRow
            label={w.t("المباراة", "Match")}
            rows={w
              .list("matches")
              .map((r) => ({ ...r, title: matchLabel(r, w.list("teams")) }))}
            value={matchId}
            onChange={(id) => {
              clearEditing();
              setRequestedEvent("");
              setFocusTeam("");
              setEvidence(null);
              setSelectedId("");
              setPlaybackError("");
              setMatch(id);
              setTeam("");
              setActor("");
              setKeeper("");
              setSession("");
              setVideo("");
              setUrl("");
              setSourceFile(null);
              source.current = "";
              setTime(0);
            }}
          />
        }
      />
      {a.error && <Notice>{a.error}</Notice>}
      {sessionId && !session && w.ready && (
        <Notice>
          {w.t(
            "الجلسة المطلوبة غير متاحة لهذه المباراة داخل المؤسسة. اختر جلسة من إعدادات التحليل.",
            "The requested session is unavailable for this match and organization. Choose a session in analysis settings.",
          )}
        </Notice>
      )}
      {playbackError && <Notice>{playbackError}</Notice>}
      {missingAttempts > 0 && (
        <Notice>
          {w.t(
            "أحداث تصويب تحتاج استكمال نتيجة المحاولة",
            "Shot events need an attempt result",
          )}{" "}
          · {missingAttempts}
        </Notice>
      )}
      <AnalysisSplit
        controls={
          <SessionSettings
            matchId={matchId}
            sessions={sessions}
            sessionId={sid}
            videoId={video?.id}
            onSelect={(id) => {
              clearEditing();
              setRequestedEvent("");
              setSession(id);
              setVideo("");
              setUrl("");
              setSourceFile(null);
            }}
            onCreated={(id) => {
              clearEditing();
              setSession(id);
            }}
            action={a}
          />
        }
        video={(layoutControls) => (
          <div className="workbench-video-column">
            <Panel
              className="video-player-panel"
              title={w.t("الفيديو والتحليل", "Video analysis")}
            >
              <VideoSurface
                playback={playback}
                draft={draft}
                video={video}
                url={url}
                sid={sid}
                match={match}
                surface={surface}
                setSegEnd={setSegEnd}
                annotations={annotations}
                showTracking={showTracking}
                tracking={tracking}
                trackingScope={trackingScope}
                selectTrack={selectTrack}
                action={a}
              />
              <VideoTransport
                settings={
                  <VideoSourceSettings
                    layoutControls={layoutControls}
                    isLinked={Boolean(url)}
                    isReference={isReferenceMatch(match)}
                    isBusy={a.busy}
                    onFile={(file) => void a.run(() => attach(file))}
                    onNewFile={(file) => void a.run(() => attach(file, true))}
                    onOnline={(sourceUrl) =>
                      void a.run(() => attachOnline(sourceUrl))
                    }
                  />
                }
                onToggle={togglePlayback}
                onFullscreen={async () => {
                  if (document.fullscreenElement)
                    await document.exitFullscreen();
                  else await surface.current?.requestFullscreen();
                }}
                rates={isOnlineSource ? onlineRates : undefined}
                playing={playing}
                available={available}
                timeMs={time}
                durationMs={duration}
                onSeek={seek}
                onMute={(muted) => {
                  if (isOnlineSource) onlinePlayer.current?.muted(muted);
                  else if (player.current) player.current.muted = muted;
                }}
                onVolume={(volume) => {
                  if (isOnlineSource) onlinePlayer.current?.volume(volume);
                  else if (player.current) player.current.volume = volume;
                }}
                onRate={(rate) => {
                  if (isOnlineSource) onlinePlayer.current?.rate(rate);
                  else if (player.current) player.current.playbackRate = rate;
                }}
              />
              <VideoAdvancedTools
                draft={draft}
                form={form}
                video={video}
                sourceFile={sourceFile}
                sid={sid}
                time={time}
                duration={duration}
                clock={clock}
                isOnlineSource={isOnlineSource}
                available={available}
                pause={pause}
                setUrl={setUrl}
                action={a}
                eventHistory={eventHistory}
                clip={() => clip()}
                onNewFile={(file) => void a.run(() => attach(file, true))}
              />
              <AnalysisTimeline
                events={filtered}
                shots={shots}
                possessions={possessions}
                clips={w
                  .list("clips")
                  .filter((clip) => clip.video_id === video?.id)}
                durationMs={duration}
                timeMs={time}
                selectedId={selectedId}
                onEvent={(event) => {
                  seek(n(event.timestamp_ms));
                  setSelectedId(event.id);
                  showEvidence(w.t("دليل الحدث", "Event evidence"), [event]);
                }}
                onSeek={seek}
              />
              <div
                className="workbench-filters"
                aria-label={w.t("فلاتر التحليل", "Analysis filters")}
              >
                {workbenchFilters.map(({ value, ar, en, color }) => (
                  <button
                    key={value}
                    className={filter === value ? "active" : ""}
                    aria-pressed={filter === value}
                    onClick={() => setFilter(value)}
                  >
                    {color && (
                      <i
                        className="filter-dot"
                        style={{ background: color }}
                        aria-hidden="true"
                      />
                    )}
                    {w.t(ar, en)}
                  </button>
                ))}
                <small>n={filtered.length}</small>
              </div>
              <ClockCalibration
                sessionId={sid}
                segments={segments}
                period={period}
                onPeriod={setPeriod}
                segEnd={segEnd}
                onSegEnd={setSegEnd}
                isAvailable={available}
                captureTime={captureTime}
                action={a}
              />
            </Panel>
            {video && available && events.length === 0 && (
              <div className="video-onboarding-banner" role="status">
                <span>
                  {w.t(
                    "الفيديو جاهز! لا يوجد تحليل تلقائي للأهداف في هذه النسخة — ابدأ بالوسم السريع بالأسفل أو جرّب المسح السريع في تبويب «التحليل التلقائي».",
                    "Video ready! Automatic goal AI is not enabled — tag events below or run the free local quick-scan in the Automatic analysis tab.",
                  )}
                </span>
              </div>
            )}
            {tagToast && (
              <div className="sesen-tag-toast" role="status" aria-live="polite">
                {tagToast}
              </div>
            )}
            {editId && (
              <div className="sesen-editing-banner" role="status">
                <span>{w.t("أنت تحرّر حدثًا حاليًا — الوسم السريع متوقف مؤقتًا.", "Editing an event — Quick Tag is paused.")}</span>
                <button
                  type="button"
                  onClick={() => {
                    setEdit("");
                    setEditSnapshot(null);
                    setEditorOpen(false);
                  }}
                >
                  {w.t("إنهاء التحرير", "Finish editing")}
                </button>
              </div>
            )}
            {available && sid && segments.length === 0 && (
              <small className="sesen-clock-hint">
                {w.t(
                  "ساعة المباراة غير معايرة — ستُحفظ الأحداث بزمن الفيديو فقط حتى تضبط المعايرة.",
                  "Match clock not calibrated — tags save with video time only until calibrated.",
                )}
              </small>
            )}
            <QuickTagDock
              context={
                <details className="quick-context-details">
                  <summary>
                    {w.t("فريق التسجيل", "Recording team")}:{" "}
                    {teams.find((r) => r.id === team)
                      ? rowLabel(teams.find((r) => r.id === team)!)
                      : "—"}
                    {" · "}
                    {w.t("اللاعب", "Player")}:{" "}
                    {players.find((r) => r.id === actor)
                      ? rowLabel(players.find((r) => r.id === actor)!)
                      : w.t("غير محدد", "Not selected")}
                    {" · "}
                    {analysisLabel(phase, w.lang)}
                  </summary>
                  <div className="quick-context">
                    <SelectRow
                      label={w.t("فريق التسجيل", "Recording team")}
                      rows={teams}
                      value={team}
                      onChange={(id) => {
                        setTeam(id);
                        setActor("");
                        setKeeper("");
                      }}
                    />
                    <SelectRow
                      label={w.t("المصوّب / المنفذ", "Shooter / actor")}
                      rows={players}
                      value={actor}
                      onChange={setActor}
                    />
                    <label>
                      {w.t("مرحلة التسجيل", "Recording phase")}
                      <select
                        value={phase}
                        onChange={(e) => setPhase(e.target.value)}
                      >
                        {[
                          "other",
                          "positional_attack",
                          "fast_break",
                          "second_wave",
                          "transition_defense",
                          "set_defense",
                          "seven_vs_six",
                          "power_play",
                          "short_handed",
                          "empty_goal",
                        ].map((code) => (
                          <option key={code} value={code}>
                            {analysisLabel(code, w.lang)}
                          </option>
                        ))}
                      </select>
                    </label>
                  </div>
                </details>
              }
              phase={phase}
              onPhase={setPhase}
              available={canSave && !editId}
              busy={a.busy}
              openPossession={Boolean(open)}
              undoAvailable={eventHistory.counts.undo > 0}
              redoAvailable={eventHistory.counts.redo > 0}
              onPossession={() =>
                void a.run(open ? endPossession : startPossession)
              }
              onShot={(next) => {
                setResult(next);
                setEventType("shot");
                void a.run(() => record("shot", next));
              }}
              onEvent={(type) => {
                setEventType(type);
                setOutcome("unknown");
                void a.run(() => record(type, result, "unknown"));
              }}
              onEditor={() => setEditorOpen(!editorOpen)}
              onUndo={() => void a.run(() => eventHistory.step("undo"))}
              onRedo={() => void a.run(() => eventHistory.step("redo"))}
            />
          </div>
        )}
        intelligence={
          <SessionAnalysisRail
            teams={teams}
            events={railEvents}
            shots={historicalSample?.shots ?? shots}
            possessions={historicalSample?.possessions ?? possessions}
            filtered={filter !== "all" || Boolean(participantFilter)}
            focusTeam={intelligenceTeam}
            onTeam={setFocusTeam}
            onEvidence={showEvidence}
            scope={intelligenceScope}
            onScope={(scope) => {
              setIntelligenceScope(scope);
              setEvidence(null);
            }}
            coverage={
              historicalSample
                ? {
                    matches: historicalSample.matches.length,
                    sessions: historicalSample.sessions,
                    missing: historicalSample.missing,
                    ambiguous: historicalSample.ambiguous,
                    needsDate: historicalSample.needsDate,
                  }
                : undefined
            }
          />
        }
      />
      <Tabs.List
        className="tabs"
        aria-label={w.t("تفاصيل تحليل المباراة", "Match analysis details")}
      >
        {[
          "analytics",
          "lineups",
          "events",
          "players",
          "teams",
          "comparison",
          "reports",
          "annotations",
          "clips",
          "automatic",
          "review",
        ].map((v) => (
          <Tabs.Trigger className={tab === v ? "active" : ""} key={v} value={v}>
            {w.t(
              {
                events: "الأحداث",
                analytics: "الإحصاءات",
                lineups: "التشكيلات",
                players: "إحصاءات اللاعبين",
                teams: "إحصاءات الفريق",
                comparison: "المقارنة",
                reports: "التقارير",
                annotations: "الرسومات",
                clips: "المقاطع والاجتماع",
                review: "المراجعة",
                automatic: "التحليل التلقائي",
              }[v] ?? v,
              {
                analytics: "Analytics",
                lineups: "Lineups",
                events: "Events",
                players: "Player stats",
                teams: "Team stats",
                comparison: "Comparison",
                reports: "Reports",
                annotations: "Annotations",
                clips: "Clips & meeting",
                review: "Review",
                automatic: "Automatic analysis",
              }[v] ?? v,
            )}
          </Tabs.Trigger>
        ))}
      </Tabs.List>
      {tab === "analytics" && (
        <MatchDashboard
          teamId={
            teams.some((t) => t.id === focusTeam)
              ? focusTeam
              : teams[1]?.id || teams[0]?.id || ""
          }
          events={filtered}
          shots={shots}
          possessions={
            filter !== "all" || participantFilter
              ? possessions.filter((p) =>
                  filtered.some((e) => e.possession_id === p.id),
                )
              : possessions
          }
          onEvidence={showEvidence}
        />
      )}
      <EventEditor
        form={form}
        editId={editId}
        editorOpen={editorOpen}
        onToggle={() => setEditorOpen(!editorOpen)}
        onFinishEdit={() => {
          setEdit("");
          setEditSnapshot(null);
          setEditorOpen(false);
        }}
        teams={teams}
        players={players}
        keepers={keepers}
        sid={sid}
        possessionOpen={Boolean(open)}
        action={a}
        record={record}
        startPossession={startPossession}
        endPossession={endPossession}
      />
      <Tabs.Content value="clips" forceMount hidden={tab !== "clips"}>
        {video && sid ? <CoachClips key={trackingScope}
          scope={{ organizationId: w.org, matchId, sessionId: sid, videoId: video.id }}
          timeMs={time} isAvailable={available} captureTime={captureTime}
          onSeek={(ms) => { pause(); seek(ms); }} /> :
          <Notice>{w.t("اختر جلسة وفيديو أولًا لحفظ اللقطات.", "Select a session and video before saving clips.")}</Notice>}
      </Tabs.Content>
      {tab !== "clips" && <Tabs.Content value={tab} key={tab}>
        {(["players", "teams", "comparison", "reports"] as const).map(
          (view) =>
            tab === view && (
              <SessionStatistics
                key={`${sid}:${view}`}
                view={view}
                scope={{ organizationId: w.org, matchId, sessionId: sid }}
                focusTeam={intelligenceTeam}
                events={filtered}
                shots={shots}
                possessions={
                  filter !== "all" || participantFilter
                    ? possessions.filter((p) =>
                        filtered.some((e) => e.possession_id === p.id),
                      )
                    : possessions
                }
                intervals={intervals}
                onEvidence={showEvidence}
              />
            ),
        )}
        {tab === "events" && (
          <Panel title={w.t("الأحداث والأدلة", "Events & evidence")}>
            <div className="toolbar">
              <select
                aria-label={w.t("فلتر سجل الأحداث", "Event feed filter")}
                value={filter}
                onChange={(e) => setFilter(e.target.value)}
              >
                {[
                  ...new Set([
                    ...workbenchFilters.map((f) => f.value),
                    "result:miss",
                    ...events.map((e) => s(e.event_type)),
                  ]),
                ].map((v) => (
                  <option key={v} value={v}>
                    {workbenchFilters.find((f) => f.value === v)?.[w.lang] ??
                      analysisLabel(v, w.lang)}
                  </option>
                ))}
              </select>
              <SelectRow
                label={w.t("لاعب", "Player")}
                rows={w.list("players")}
                value={participantFilter}
                onChange={setParticipantFilter}
              />
            </div>
            <EventFeed
              scope={{ organizationId: w.org, matchId, sessionId: sid }}
              events={filtered}
              shots={shots}
              isCanEdit={!a.busy && canWrite(w.role, "events")}
              isCanClip={
                !a.busy &&
                canWrite(w.role, "clips") &&
                Boolean(video?.id && duration > 0)
              }
              onEdit={edit}
              onClip={(event) => void a.run(() => clip(event))}
              onEvidence={showEvidence}
            />
            <details className="event-participant-tools">
              <summary>
                {w.t("إدارة المشاركين في الأحداث", "Manage event participants")}
              </summary>
              <EventParticipants events={events} matchId={matchId} />
            </details>
          </Panel>
        )}
        {tab === "analytics" && (
          <ShotDetailPanel
            events={events}
            filtered={filtered}
            shots={shots}
            keepers={keepers}
            goalPoint={goalPoint}
            onGoalPoint={setGoalPoint}
            court={court}
            onCourt={setCourt}
            onEvidence={showEvidence}
            onEdit={edit}
            onKeeper={() => {
              setParticipantFilter("");
              setFilter("shot");
              setTab("events");
            }}
          />
        )}
        {tab === "lineups" && (
          <Panel title={w.t("القائمة والتبديلات", "Roster & substitutions")}>
            <LineupOverview
              scope={{ organizationId: w.org, matchId, sessionId: sid }}
              teamId={lineupTeamId}
              teams={teams}
              roster={roster}
              intervals={intervals}
              clock={clock}
              onTeamChange={(id) => {
                setTeam(id);
                setActor("");
                setKeeper("");
              }}
            />
            <LineupEditors
              key={lineupTeamId}
              isStarting={starting}
              onStartingChange={setStarting}
              matchId={matchId}
              homeTeamId={s(match?.home_team_id)}
              teamId={lineupTeamId}
              roster={roster}
              lineup={lineupState}
              players={lineupPlayers}
              clock={clock}
              timeMs={time}
              position={position}
              onPosition={setPosition}
              isWritable={lineupWritable}
              base={base}
              action={a}
            />
          </Panel>
        )}
        {tab === "annotations" && (
          <Panel title={w.t("رسومات الفيديو", "Video annotations")}>
            <AnnotationLibrary
              rows={w.list("video_annotations")}
              organizationId={w.org}
              sessionId={sid}
              videoId={video?.id ?? ""}
              isCanSeek={available && !isOnlineSource}
              isCanEdit={canWrite(w.role, "video_annotations") && !a.busy}
              onSeek={(r) => {
                pause();
                seek(n(r.start_ms));
              }}
              onEdit={(r) => {
                seek(n(r.start_ms));
                setAnnotationSnapshot(r);
                setAnnotationStart(n(r.start_ms) / 1000);
                setAnnotationEnd(n(r.end_ms) / 1000);
                setAnnotationId(r.id);
                setAnnotation(r.objects as unknown as Drawing[]);
                setAnnotate(true);
                player.current?.pause();
              }}
              onRemove={(r) =>
                void a.run(() => w.save("video_annotations", r, true))
              }
            />
          </Panel>
        )}
        {tab === "automatic" && (
          <Panel title={w.t("مراجعة نتائج التحليل التلقائي", "Review automatic analysis results")}>
            {video && sid ? <><LocalAnalysisReview
              key={`${w.user}:${w.org}:${sid}:${video.id}`}
              sessionId={sid} video={video}
              isAvailable={available && !isOnlineSource}
              isCanClip={canWrite(w.role, "clips") && !a.busy && !isOnlineSource}
              onOpen={(candidate) => { pause(); seek(candidate.video_start_ms); }}
              onClip={async (candidate) => {
                if (!canWrite(w.role, "clips") || !session || !match || video.organization_id !== w.org || session.video_id !== video.id)
                  throw new Error("Clip scope or permission unavailable");
                const id = await proposalClipId(w.org, sid, video.id, candidate.id);
                const existing = w.list("clips").find((row) => row.id === id);
                if (existing) return existing;
                const end = Math.min(n(video.duration_ms), candidate.video_end_ms);
                if (end <= candidate.video_start_ms) throw new Error("Proposal falls outside video");
                return w.save("clips", { id, video_id: video.id, match_id: matchId,
                  title: `${w.t("اقتراح للمراجعة", "Review proposal")} ${formatTime(candidate.video_start_ms)}`,
                  start_ms: candidate.video_start_ms, end_ms: end });
              }}
            />
              <BrowserScanPanel
                videoUrl={isOnlineSource ? "" : url}
                durationMs={duration}
                isAvailable={available && !isOnlineSource}
                isCanClip={canWrite(w.role, "clips") && !a.busy && !isOnlineSource}
                onSeek={(ms) => { pause(); seek(ms); }}
                onClip={async (candidate) => {
                  if (!canWrite(w.role, "clips") || !session || !match || session.video_id !== video.id)
                    throw new Error("Clip scope or permission unavailable");
                  const id = await proposalClipId(w.org, sid, video.id, candidate.id);
                  const existing = w.list("clips").find((row) => row.id === id);
                  if (existing) return existing;
                  const end = Math.min(n(video.duration_ms), candidate.endMs);
                  if (end <= candidate.startMs) throw new Error("Proposal falls outside video");
                  return w.save("clips", {
                    id,
                    video_id: video.id,
                    match_id: matchId,
                    title: `${candidate.kind === "camera_cut_candidate" ? w.t("قطع / إعادة", "Cut / replay") : w.t("ذروة حركة", "Motion spike")} ${formatTime(candidate.startMs)}`,
                    start_ms: candidate.startMs,
                    end_ms: end,
                  });
                }}
              />
              <TrackingReview key={trackingScope} scope={trackingScope} video={video}
                draft={tracking.draft} loading={tracking.loading} error={tracking.error}
                timeMs={time} selection={trackingSelection} isAvailable={available && !isOnlineSource}
                isVisible={showTracking} onVisibility={setShowTracking} onSeek={(ms) => { pause(); seek(ms); }}
                onSelect={selectTrack} />
            </> : <Notice>{w.t("اختر جلسة وفيديو محلي أولًا", "Select a session and local video first")}</Notice>}
          </Panel>
        )}
        {tab === "review" && (
          <Panel title={w.t("مراجعة التحليل", "Analysis review")}>
            <ReviewQueue
              scope={{ organizationId: w.org, matchId, sessionId: sid }}
              events={filtered}
              shots={shots}
              legacy={w.list("legacy_shot_reviews")}
              isCanEdit={
                !a.busy &&
                canWrite(w.role, "events") &&
                canWrite(w.role, "shot_attempts")
              }
              isCanResolve={!a.busy && canWrite(w.role, "legacy_shot_reviews")}
              onEvidence={(event) =>
                showEvidence(w.t("دليل المراجعة", "Review evidence"), [event])
              }
              onCorrect={({ event }) => {
                pause();
                edit(event);
                setEventType("shot");
                setTab("events");
              }}
              onResolve={(row) =>
                void a.run(() =>
                  w.save("legacy_shot_reviews", { ...row, resolved: true }),
                )
              }
            />
          </Panel>
        )}
      </Tabs.Content>}
      <Link href="/playlists">
        {w.t("قوائم المقاطع والاجتماعات", "Clips, playlists & meetings")} →
      </Link>
      <EvidenceDrawer
        selection={evidence}
        sessionId={sid}
        onClose={() => setEvidence(null)}
        onReview={(event) => {
          pause();
          seek(n(event.timestamp_ms));
          setSelectedId(event.id);
        }}
        onEdit={edit}
        onClip={(event) => clip(event)}
        canClip={(event) =>
          Boolean(
            evidenceSource(
              w.org,
              event,
              w.list("matches"),
              w.list("analysis_sessions"),
              w.list("videos"),
            )?.video,
          )
        }
      />
    </Tabs.Root>
  );
}
