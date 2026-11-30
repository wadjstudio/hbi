"use client";
import { useWorkspace } from "./provider";
import type { useAction } from "./controls";
import { formatTime, type matchClock } from "@/lib/video/time";
import { canWrite } from "@/lib/permissions/roles";
import type { AnnotationDraft } from "@/features/analysis/use-annotation-draft";
import type { EventForm } from "@/features/analysis/use-event-form";
import type { useEventHistory } from "@/features/analysis/use-event-history";
import type { Row } from "@/types/workspace";

// Telestration, clip creation, undo/redo and R2 source sharing under the video.
export function VideoAdvancedTools({
  draft,
  form,
  video,
  sourceFile,
  sid,
  time,
  duration,
  clock,
  isOnlineSource,
  available,
  pause,
  setUrl,
  action,
  eventHistory,
  clip,
}: {
  draft: AnnotationDraft;
  form: EventForm;
  video: Row | undefined;
  sourceFile: File | null;
  sid: string;
  time: number;
  duration: number;
  clock: ReturnType<typeof matchClock>;
  isOnlineSource: boolean;
  available: boolean;
  pause: () => void;
  setUrl: (url: string) => void;
  action: ReturnType<typeof useAction>;
  eventHistory: ReturnType<typeof useEventHistory>;
  clip: () => Promise<unknown>;
}) {
  const w = useWorkspace();
  const {
    annotate, setAnnotate, annotation, annotationId, setAnnotationId, annotationSnapshot, setAnnotationSnapshot, annotationStart, setAnnotationStart, annotationEnd, setAnnotationEnd, setAnnotation,
  } = draft;
  const { pre, setPre, post, setPost } = form;
  return (
    <details
      className="video-advanced-tools"
      open={annotate || undefined}
    >
      <summary>
        {w.t(
          "الرسم والمقاطع ومشاركة المصدر",
          "Drawing, clips & source sharing",
        )}
      </summary>
      <div className="toolbar">
        {video?.r2_object_key && (
          <button
            onClick={() =>
              void action.run(async () => {
                const response = await fetch("/api/r2/sign-read", {
                  method: "POST",
                  headers: { "Content-Type": "application/json" },
                  body: JSON.stringify({ video_id: video.id }),
                });
                const data = await response.json();
                if (!response.ok) throw new Error(data.error);
                setUrl(data.url);
              })
            }
          >
            {w.t("تشغيل المصدر المشترك", "Play shared source")}
          </button>
        )}
        <button
          disabled={!sourceFile || !video || !w.online}
          onClick={() =>
            void action.run(async () => {
              if (!video || !sourceFile)
                throw new Error("Relink source");
              await w.flush();
              const response = await fetch("/api/r2/sign-upload", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ video_id: video.id }),
              });
              const signed = await response.json();
              if (!response.ok) throw new Error(signed.error);
              const uploaded = await fetch(signed.url, {
                method: "PUT",
                headers: {
                  "Content-Type": sourceFile.type || "video/mp4",
                },
                body: sourceFile,
              });
              if (!uploaded.ok) throw new Error("Upload failed");
              const completed = await fetch("/api/r2/complete", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ video_id: video.id }),
              });
              if (!completed.ok)
                throw new Error((await completed.json()).error);
              await w.reload();
            })
          }
        >
          {w.t("مشاركة الفيديو عبر R2", "Share video through R2")}
        </button>
        <b>
          {formatTime(time)} / {formatTime(duration)}
        </b>
        <span>
          {clock
            ? `${w.t("الشوط", "Period")} ${clock.period} · ${formatTime(clock.clockMs)}`
            : w.t(
                "ساعة المباراة غير معايرة",
                "Match clock not calibrated",
              )}
        </span>
        <button
          disabled={
            isOnlineSource ||
            !available ||
            !canWrite(w.role, "video_annotations") ||
            action.busy
          }
          onClick={() => {
            pause();
            setAnnotate(!annotate);
            setAnnotationSnapshot(null);
            setAnnotationId("");
            setAnnotationStart(time / 1000);
            setAnnotationEnd(Math.min(duration, time + 5000) / 1000);
          }}
        >
          {w.t("رسم على الفيديو", "Telestration")}
        </button>
        {annotate && (
          <>
            <label>
              {w.t("يظهر من / ثانية", "Visible from / sec")}
              <input
                type="number"
                min="0"
                step=".1"
                value={annotationStart}
                onChange={(e) =>
                  setAnnotationStart(Number(e.target.value))
                }
              />
            </label>
            <label>
              {w.t("يظهر حتى / ثانية", "Visible until / sec")}
              <input
                type="number"
                min="0"
                step=".1"
                max={duration / 1000}
                value={annotationEnd}
                onChange={(e) =>
                  setAnnotationEnd(Number(e.target.value))
                }
              />
            </label>
            <button
              disabled={
                action.busy ||
                !available ||
                !canWrite(w.role, "video_annotations") ||
                !Number.isFinite(annotationStart) ||
                !Number.isFinite(annotationEnd) ||
                annotationStart < 0 ||
                annotationEnd <= annotationStart ||
                annotationEnd * 1000 > duration
              }
              onClick={() =>
                void action.run(async () => {
                  if (!video || !sid)
                    throw new Error("Attach source");
                  await w.save("video_annotations", {
                    ...annotationSnapshot,
                    id: annotationId || undefined,
                    video_id: video.id,
                    analysis_session_id: sid,
                    start_ms: Math.round(annotationStart * 1000),
                    end_ms: Math.round(annotationEnd * 1000),
                    pause_on_entry: annotationSnapshot
                      ? Boolean(annotationSnapshot.pause_on_entry)
                      : true,
                    objects: annotation,
                  });
                  setAnnotate(false);
                  setAnnotationId("");
                  setAnnotation([]);
                })
              }
            >
              {w.t("حفظ الرسم", "Save drawing")}
            </button>
          </>
        )}
      </div>
      <div className="toolbar">
        <button onClick={() => void action.run(() => eventHistory.step("undo"))}>
          {w.t("تراجع", "Undo")}
        </button>
        <button onClick={() => void action.run(() => eventHistory.step("redo"))}>
          {w.t("إعادة", "Redo")}
        </button>
        <button onClick={() => void action.run(() => clip())}>
          {w.t("إنشاء مقطع", "Create clip")}
        </button>
        <label>
          {w.t("قبل / ثانية", "Pre / seconds")}
          <input
            type="number"
            min="0"
            max="60"
            value={pre}
            onChange={(e) => setPre(Number(e.target.value))}
          />
        </label>
        <label>
          {w.t("بعد / ثانية", "Post / seconds")}
          <input
            type="number"
            min="1"
            max="60"
            value={post}
            onChange={(e) => setPost(Number(e.target.value))}
          />
        </label>
      </div>
    </details>
  );
}
