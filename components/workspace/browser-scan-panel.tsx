"use client";

import { useRef, useState } from "react";
import { scanLocalVideoInBrowser, type BrowserScanCandidate, type BrowserScanReport } from "@/features/analysis/browser-video-scanner";
import { formatTime } from "@/lib/video/time";
import { useWorkspace } from "./provider";

export function BrowserScanPanel({
  videoUrl,
  durationMs,
  isAvailable,
  isCanClip,
  onSeek,
  onClip,
}: {
  videoUrl: string;
  durationMs: number;
  isAvailable: boolean;
  isCanClip: boolean;
  onSeek: (ms: number) => void;
  onClip: (candidate: BrowserScanCandidate) => Promise<unknown>;
}) {
  const w = useWorkspace();
  const abortRef = useRef<AbortController | null>(null);
  const [scanning, setScanning] = useState(false);
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState("");
  const [report, setReport] = useState<BrowserScanReport | null>(null);

  async function runScan() {
    if (!videoUrl || durationMs <= 0) return;
    const ctrl = new AbortController();
    abortRef.current = ctrl;
    setScanning(true);
    setProgress(0);
    setError("");
    try {
      const next = await scanLocalVideoInBrowser({
        url: videoUrl,
        durationMs,
        signal: ctrl.signal,
        onProgress: (pct) => setProgress(pct),
      });
      setReport(next);
    } catch (err) {
      if (!(err instanceof DOMException && err.name === "AbortError")) {
        setError(err instanceof Error ? err.message : String(err));
      }
    } finally {
      abortRef.current = null;
      setScanning(false);
    }
  }

  return (
    <section className="local-analysis-review" data-slot="browser-quick-scan">
      <header>
        <h3>{w.t("مسح سريع للفيديو داخل المتصفح (مجاني ومحلي)", "Quick in-browser video scan (free & local)")}</h3>
        <p>
          {w.t(
            "يكشف تغيرات المشاهد/الإعادات وذروات الحركة داخل جهازك دون رفع الفيديو ودون Python. اقتراحات للمراجعة فقط وليست أهدافًا مؤكدة.",
            "Detects possible scene/replay cuts and action spikes locally with zero upload and no Python. Review-only proposals, never confirmed goals.",
          )}
        </p>
      </header>
      <div className="toolbar">
        <button
          type="button"
          className="primary"
          disabled={!isAvailable || !videoUrl || durationMs <= 0 || scanning}
          onClick={() => void runScan()}
        >
          {scanning
            ? w.t(`جارٍ المسح… ${progress}%`, `Scanning… ${progress}%`)
            : w.t("ابدأ المسح السريع", "Start quick scan")}
        </button>
        {scanning && (
          <button type="button" onClick={() => abortRef.current?.abort()}>
            {w.t("إلغاء", "Cancel")}
          </button>
        )}
      </div>
      {scanning && <progress max={100} value={progress} style={{ width: "100%", accentColor: "#11d3d7" }} />}
      {error && <p className="notice" role="alert">{error}</p>}
      {report && (
        <div>
          <p role="status">
            {w.t(
              `تم مسح ${report.sampledFrames} إطارًا · ${report.candidates.length} لقطة مرشحة للمراجعة`,
              `Scanned ${report.sampledFrames} frames · ${report.candidates.length} candidate moments`,
            )}
          </p>
          {report.candidates.length === 0 ? (
            <p className="notice">{w.t("لم تُرصد تغيرات مشهد قوية في العينة.", "No strong scene/motion changes detected.")}</p>
          ) : (
            <div className="entity-list">
              {report.candidates.map((c) => (
                <article key={c.id}>
                  <strong>
                    {c.kind === "camera_cut_candidate"
                      ? w.t("قطع كاميرا / إعادة محتملة", "Possible cut / replay")
                      : w.t("ذروة حركة / انتقال سريع", "Motion / action spike")}
                  </strong>{" "}
                  <span dir="ltr">
                    {formatTime(c.startMs)} → {formatTime(c.endMs)}
                  </span>{" "}
                  <small>score {c.score}</small>
                  <div className="toolbar">
                    <button type="button" disabled={!isAvailable} onClick={() => onSeek(c.startMs)}>
                      {w.t("افتح اللقطة", "Seek")}
                    </button>
                    <button type="button" disabled={!isCanClip} onClick={() => void onClip(c)}>
                      {w.t("حفظ كمقطع مراجعة", "Save review clip")}
                    </button>
                  </div>
                </article>
              ))}
            </div>
          )}
        </div>
      )}
    </section>
  );
}
