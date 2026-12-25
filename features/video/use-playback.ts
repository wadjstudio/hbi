"use client";
import { useRef, useState } from "react";
import type { OnlineController } from "@/lib/video/youtube";
import { n, type Row } from "@/types/workspace";

// Playback state for the analysis video: a local <video> element or an online
// (YouTube) controller. Seeking, pausing and time capture work the same for both.
export function usePlayback({
  video,
  url,
  online,
  initialTimeMs,
  t,
}: {
  video: Row | undefined;
  url: string;
  online: boolean;
  initialTimeMs: number;
  t: (ar: string, en: string) => string;
}) {
  const [time, setTime] = useState(initialTimeMs),
    [playing, setPlaying] = useState(false),
    [playbackError, setPlaybackError] = useState("");
  const player = useRef<HTMLVideoElement>(null),
    onlinePlayer = useRef<OnlineController | null>(null);
  const [onlineReady, setOnlineReady] = useState(false),
    [onlineDuration, setOnlineDuration] = useState(0),
    [onlineRates, setOnlineRates] = useState<number[]>([1]);
  const isOnlineSource = video?.storage_mode === "youtube";
  const duration =
    n(video?.duration_ms) || (isOnlineSource ? onlineDuration : 0);
  const available = isOnlineSource
    ? Boolean(onlineReady && online && duration > 0 && !playbackError)
    : Boolean(url && !playbackError);
  function setOnlineController(controller: OnlineController | null) {
    onlinePlayer.current = controller;
    setOnlineReady(Boolean(controller));
  }
  function seek(ms: number) {
    const target = Math.max(0, Math.min(duration || ms, ms));
    setTime(target);
    if (isOnlineSource) onlinePlayer.current?.seek(target);
    else if (player.current) player.current.currentTime = target / 1000;
  }
  function pause() {
    if (isOnlineSource) onlinePlayer.current?.pause();
    else player.current?.pause();
  }
  async function togglePlayback() {
    if (!available) return;
    if (isOnlineSource) {
      if (playing) onlinePlayer.current?.pause();
      else onlinePlayer.current?.play();
    } else if (player.current?.paused) await player.current.play();
    else player.current?.pause();
  }
  function captureTime() {
    if (!available)
      throw new Error(t("شغّل مصدر الفيديو أولًا", "Load the video source first"));
    const ms = isOnlineSource
      ? onlinePlayer.current?.time()
      : (player.current?.currentTime ?? NaN) * 1000;
    if (ms == null || !Number.isFinite(ms) || ms < 0 || ms > duration)
      throw new Error("Video time is unavailable or outside the source");
    return Math.round(ms);
  }
  return {
    time, setTime, playing, setPlaying, playbackError, setPlaybackError,
    player, onlinePlayer, setOnlineController, onlineReady, setOnlineReady,
    onlineDuration,
    setOnlineDuration, onlineRates, setOnlineRates, isOnlineSource, duration,
    available, seek, pause, togglePlayback, captureTime,
  };
}
