"use client";
import { useState, type CSSProperties, type ReactNode } from "react";
import {
  Play,
  Pause,
  RotateCcw,
  RotateCw,
  Maximize,
  Volume2,
  VolumeX,
} from "lucide-react";
import { formatTime } from "@/lib/video/time";
import { useWorkspace } from "./provider";
import { Notice, useAction } from "./controls";

export function VideoTransport({
  onToggle,
  onFullscreen,
  rates = [0.25, 0.5, 1, 1.5, 2],
  playing,
  available,
  timeMs,
  durationMs,
  onSeek,
  onMute,
  onVolume,
  onRate,
  settings,
}: {
  onToggle: () => void | Promise<void>;
  onFullscreen: () => void | Promise<void>;
  rates?: number[];
  playing: boolean;
  available: boolean;
  timeMs: number;
  durationMs: number;
  onSeek: (ms: number) => void;
  onMute: (muted: boolean) => void;
  onVolume: (volume: number) => void;
  onRate: (rate: number) => void;
  settings?: ReactNode;
}) {
  const w = useWorkspace(),
    a = useAction();
  const [muted, setMuted] = useState(false);
  const [volume, setVolume] = useState(1);
  const [rate, setRate] = useState(1);
  const duration = Math.max(0, durationMs);
  const seek = (ms: number) => onSeek(Math.max(0, Math.min(duration, ms)));
  return (
    <>
      <div className="video-transport" dir="ltr">
        <button
          disabled={!available}
          aria-label={w.t(
            playing ? "إيقاف الفيديو" : "تشغيل الفيديو",
            playing ? "Pause video" : "Play video",
          )}
          onClick={() =>
            void a.run(async () => {
              await onToggle();
            })
          }
        >
          {playing ? <Pause size={17} /> : <Play size={17} />}
        </button>
        <button
          disabled={!available}
          aria-label={w.t("رجوع 5 ثوان", "Back 5 seconds")}
          onClick={() => seek(timeMs - 5000)}
        >
          <RotateCcw size={15} />
          <small>5</small>
        </button>
        <button
          disabled={!available}
          aria-label={w.t("تقديم 5 ثوان", "Forward 5 seconds")}
          onClick={() => seek(timeMs + 5000)}
        >
          <RotateCw size={15} />
          <small>5</small>
        </button>
        <span className="transport-time">
          {formatTime(timeMs)} / {formatTime(duration)}
        </span>
        <input
          className="transport-seek"
          style={
            {
              "--seek-progress": `${duration ? (Math.min(timeMs, duration) / duration) * 100 : 0}%`,
            } as CSSProperties
          }
          type="range"
          min="0"
          max={duration || 1}
          value={Math.min(timeMs, duration)}
          step="100"
          disabled={!available || !duration}
          aria-label={w.t("وقت الفيديو", "Video time")}
          onChange={(e) => seek(Number(e.target.value))}
        />
        <button
          disabled={!available}
          aria-label={w.t(
            muted ? "تشغيل الصوت" : "كتم الصوت",
            muted ? "Unmute" : "Mute",
          )}
          onClick={() => {
            const next = !muted;
            onMute(next);
            setMuted(next);
          }}
        >
          {muted ? <VolumeX size={16} /> : <Volume2 size={16} />}
        </button>
        <label className="transport-volume">
          <input
            type="range"
            min="0"
            max="1"
            step=".05"
            value={muted ? 0 : volume}
            disabled={!available}
            aria-label={w.t("الصوت", "Volume")}
            onChange={(e) => {
              const next = Number(e.target.value);
              setVolume(next);
              if (muted && next > 0) {
                setMuted(false);
                onMute(false);
              }
              onVolume(next);
            }}
          />
        </label>
        <select
          disabled={!available}
          value={rate}
          aria-label={w.t("سرعة التشغيل", "Playback speed")}
          onChange={(e) => {
            const next = Number(e.target.value);
            setRate(next);
            onRate(next);
          }}
        >
          {rates.map((rate) => (
            <option key={rate} value={rate}>
              {rate}×
            </option>
          ))}
        </select>
        {settings}
        <button
          disabled={!available}
          aria-label={w.t("ملء شاشة الفيديو", "Video fullscreen")}
          onClick={() =>
            void a.run(async () => {
              await onFullscreen();
            })
          }
        >
          <Maximize size={16} />
        </button>
      </div>
      {a.error && <Notice>{a.error}</Notice>}
    </>
  );
}
