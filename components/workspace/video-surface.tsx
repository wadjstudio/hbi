"use client";
import type { CSSProperties, RefObject } from "react";
import { useWorkspace } from "./provider";
import type { useAction } from "./controls";
import { DrawingEditor } from "./drawing";
import { TrackingOverlay } from "./tracking-overlay";
import { ReferenceBroadcast } from "./reference-match";
import { YouTubePlayerView } from "./youtube-player";
import { BrandLockup } from "@/components/brand/brand-lockup";
import { isReferenceMatch } from "@/features/matches/reference-match";
import { canWrite } from "@/lib/permissions/roles";
import type { usePlayback } from "@/features/video/use-playback";
import type { AnnotationDraft } from "@/features/analysis/use-annotation-draft";
import type { useTrackingReview } from "@/features/analysis/use-tracking-review";
import { s, n, type Row, type Drawing } from "@/types/workspace";

// The video area: online or local player, empty state, tracking overlay and
// saved/edited telestration layers.
export function VideoSurface({
  playback,
  draft,
  video,
  url,
  sid,
  match,
  surface,
  setSegEnd,
  annotations,
  showTracking,
  tracking,
  trackingScope,
  selectTrack,
  action,
}: {
  playback: ReturnType<typeof usePlayback>;
  draft: AnnotationDraft;
  video: Row | undefined;
  url: string;
  sid: string;
  match: Row;
  surface: RefObject<HTMLDivElement | null>;
  setSegEnd: (seconds: number) => void;
  annotations: Row[];
  showTracking: boolean;
  tracking: ReturnType<typeof useTrackingReview>;
  trackingScope: string;
  selectTrack: (frame: number, track: number) => void;
  action: ReturnType<typeof useAction>;
}) {
  const w = useWorkspace();
  const { time, setTime, setPlaying, setPlaybackError, player, setOnlineController, setOnlineDuration, setOnlineRates, isOnlineSource, available, seek } = playback;
  const { annotate, annotation, setAnnotation, annotationId } = draft;
  return (
    <div className="video-matte">
      <div
        ref={surface}
        className="video-surface"
        style={
          {
            "--video-aspect":
              video?.width && video?.height
                ? n(video.width) / n(video.height)
                : 16 / 9,
            aspectRatio:
              video?.width && video?.height
                ? `${video.width}/${video.height}`
                : "16/9",
          } as CSSProperties
        }
      >
        {isOnlineSource && video ? (
          <YouTubePlayerView
            key={`${sid}:${video.id}`}
            videoId={s(video.youtube_video_id)}
            onController={setOnlineController}
            onTime={(ms, active) => {
              setTime(ms);
              setPlaying(active);
            }}
            onMetadata={(ms, rates) => {
              setOnlineRates(rates.length ? rates : [1]);
              if (
                video.duration_ms != null &&
                Math.abs(n(video.duration_ms) - ms) > 1000
              ) {
                setPlaybackError(
                  w.t(
                    "مدة المصدر تغيرت؛ راجع النسخة قبل تسجيل أحداث جديدة.",
                    "Source duration changed; review this version before recording new events.",
                  ),
                );
                return;
              }
              setPlaybackError("");
              setOnlineDuration(ms);
              setSegEnd(ms / 1000);
              if (
                video.duration_ms == null &&
                canWrite(w.role, "videos")
              )
                void action.run(() =>
                  w.save("videos", {
                    ...video,
                    duration_ms: ms,
                    status: "ready",
                  }),
                );
            }}
            onPlaybackError={setPlaybackError}
          />
        ) : url ? (
          <video
            ref={player}
            src={url}
            playsInline
            onPlay={() => setPlaying(true)}
            onPause={() => setPlaying(false)}
            onLoadedMetadata={() => {
              setPlaybackError("");
              if (time > 0) seek(time);
            }}
            onError={() =>
              setPlaybackError(
                w.t(
                  "تعذر تشغيل الفيديو. تحقق من الملف والترميز أو أعد ربط المصدر.",
                  "Cannot play video. Check the file/codec or relink the source.",
                ),
              )
            }
            onTimeUpdate={(e) =>
              setTime(Math.round(e.currentTarget.currentTime * 1000))
            }
          />
        ) : isReferenceMatch(match) ? (
          <ReferenceBroadcast />
        ) : (
          <div className="video-empty">
            <BrandLockup />
            <p>
              {w.t(
                "الفيديو يبقى على جهازك. اختر المصدر أو أعد ربطه.",
                "Video stays on your device. Select or relink the source.",
              )}
            </p>
            <button
              onClick={(event) => {
                const settings = event.currentTarget
                  .closest(".panel")
                  ?.querySelector<HTMLDetailsElement>(
                    ".video-settings",
                  );
                if (settings) {
                  settings.open = true;
                  settings.querySelector("summary")?.focus();
                }
              }}
            >
              {w.t("اختيار مصدر الفيديو", "Choose video source")}
            </button>
          </div>
        )}
        {!isOnlineSource && available && !annotate && showTracking && tracking.draft && (
          <TrackingOverlay key={`${trackingScope}:${url}`}
            report={tracking.draft.report} corrections={tracking.draft.corrections}
            videoRef={player} timeMs={time} onSelect={selectTrack} />
        )}
        {!isOnlineSource &&
          annotations
            .filter((layer) => !annotate || layer.id !== annotationId)
            .map((layer) => (
              <DrawingEditor
                key={layer.id}
                objects={layer.objects as unknown as Drawing[]}
                onChange={() => {}}
                overlay
                editable={false}
                aspectRatio={video?.width && video?.height ? n(video.width) / n(video.height) : 16 / 9}
              />
            ))}
        {!isOnlineSource && annotate && (
          <DrawingEditor
            objects={annotation}
            onChange={setAnnotation}
            overlay
            aspectRatio={video?.width && video?.height ? n(video.width) / n(video.height) : 16 / 9}
          />
        )}
      </div>
    </div>
  );
}
