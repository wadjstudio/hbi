"use client";

import { useEffect, useRef, useState } from "react";
import dynamic from "next/dynamic";
import {
  Box,
  Copy,
  Download,
  Eraser,
  FlipHorizontal2,
  MousePointer2,
  MoveUpRight,
  Pause,
  PenTool,
  Play,
  Plus,
  RotateCcw,
  Save,
  Sparkles,
  Trash2,
} from "lucide-react";
import { useWorkspace } from "./provider";
import type { CaptainBoard2DHandle, CaptainTool } from "./captain-board-2d";
import {
  CAPTAIN_FORMATIONS,
  captainStorageKey,
  createStarterBoard,
  interpolateFrames,
  mirrorFrame,
  type CaptainBoardState,
  type CaptainFrame,
  type CaptainToken,
  type CourtTheme,
} from "@/features/tactics/captain-board-model";
import styles from "./captain-board.module.css";

const CaptainBoard2D = dynamic(
  () => import("./captain-board-2d").then((m) => m.CaptainBoard2D),
  { ssr: false, loading: () => <div className={styles.loading}>Loading 2D board…</div> },
);

const CaptainBoard3D = dynamic(
  () => import("./captain-board-3d").then((m) => m.CaptainBoard3D),
  { ssr: false, loading: () => <div className={styles.loading}>Loading 3D arena…</div> },
);

export function CaptainBoard() {
  const w = useWorkspace();
  const storageKey = captainStorageKey(w.org, w.user);
  const board2dRef = useRef<CaptainBoard2DHandle>(null);
  const rafRef = useRef(0);

  const [board, setBoard] = useState<CaptainBoardState>(() => {
    try {
      const raw = typeof window !== "undefined" ? localStorage.getItem(storageKey) : null;
      if (raw) {
        const parsed = JSON.parse(raw) as CaptainBoardState;
        if (parsed?.frames?.length) return parsed;
      }
    } catch {
      // Fall back to starter board.
    }
    return createStarterBoard();
  });
  const [frameIdx, setFrameIdx] = useState(0);
  const [view, setView] = useState<"2d" | "3d">("2d");
  const [tool, setTool] = useState<CaptainTool>("select");
  const [selectedId, setSelectedId] = useState("");
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(1);
  const [animatedTokens, setAnimatedTokens] = useState<CaptainToken[] | null>(null);
  const [status, setStatus] = useState("");
  const [history, setHistory] = useState<CaptainFrame[][]>([]);

  const safeIdx = Math.min(frameIdx, Math.max(0, board.frames.length - 1));
  const currentFrame = board.frames[safeIdx] ?? board.frames[0]!;
  const displayTokens = animatedTokens ?? currentFrame.tokens;

  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(board));
    } catch {
      // Ignore quota errors.
    }
  }, [board, storageKey]);

  useEffect(() => () => cancelAnimationFrame(rafRef.current), []);

  function pushStatus(msg: string) {
    setStatus(msg);
    window.setTimeout(() => setStatus((cur) => (cur === msg ? "" : cur)), 2800);
  }

  function updateCurrentFrame(next: CaptainFrame) {
    setHistory((h) => [...h.slice(-19), board.frames]);
    setBoard((prev) => ({
      ...prev,
      frames: prev.frames.map((f, i) => (i === safeIdx ? next : f)),
    }));
  }

  function undo() {
    setHistory((h) => {
      if (!h.length) return h;
      const previous = h.at(-1)!;
      setBoard((prev) => ({ ...prev, frames: previous }));
      return h.slice(0, -1);
    });
  }

  function addFrame(copyCurrent: boolean) {
    const id = crypto.randomUUID();
    const nextFrame: CaptainFrame = copyCurrent
      ? {
          ...currentFrame,
          id,
          title: String(board.frames.length + 1),
          arrows: [],
          strokes: [],
          tokens: currentFrame.tokens.map((t) => ({ ...t })),
        }
      : {
          id,
          title: String(board.frames.length + 1),
          durationMs: 1000,
          tokens: [],
          arrows: [],
          strokes: [],
        };
    setHistory((h) => [...h.slice(-19), board.frames]);
    setBoard((prev) => ({ ...prev, frames: [...prev.frames, nextFrame] }));
    setFrameIdx(board.frames.length);
  }

  function deleteFrame() {
    if (board.frames.length <= 1) return;
    setHistory((h) => [...h.slice(-19), board.frames]);
    setBoard((prev) => ({
      ...prev,
      frames: prev.frames.filter((_, i) => i !== safeIdx),
    }));
    setFrameIdx(Math.max(0, safeIdx - 1));
  }

  function stopPlayback() {
    cancelAnimationFrame(rafRef.current);
    setPlaying(false);
    setAnimatedTokens(null);
  }

  function playAnimation() {
    if (board.frames.length < 2) return;
    const reduce =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (reduce) {
      const next = (safeIdx + 1) % board.frames.length;
      setFrameIdx(next);
      return;
    }

    setPlaying(true);
    const startIdx = safeIdx >= board.frames.length - 1 ? 0 : safeIdx;
    function step(idx: number) {
      const from = board.frames[idx]!;
      const to = board.frames[idx + 1];
      if (!to) {
        setPlaying(false);
        setAnimatedTokens(null);
        return;
      }
      setFrameIdx(idx);
      const dur = Math.max(250, (from.durationMs || 950) / speed);
      let start: number | null = null;
      const tick = (now: number) => {
        start ??= now;
        const p = Math.min(1, (now - start) / dur);
        setAnimatedTokens(interpolateFrames(from, to, p));
        if (p < 1) {
          rafRef.current = requestAnimationFrame(tick);
        } else {
          setFrameIdx(idx + 1);
          if (idx + 1 < board.frames.length - 1) step(idx + 1);
          else {
            setPlaying(false);
            setAnimatedTokens(null);
          }
        }
      };
      rafRef.current = requestAnimationFrame(tick);
    }
    step(startIdx);
  }

  function handleExportPng() {
    if (view !== "2d") {
      setView("2d");
      pushStatus(w.t("حوّلنا للعرض ثنائي الأبعاد — اضغط تصدير مجددًا.", "Switched to 2D — click Export again."));
      return;
    }
    const url = board2dRef.current?.exportPng();
    if (!url) return;
    const a = document.createElement("a");
    a.href = url;
    a.download = `${board.title.replace(/[^\w-]+/g, "_") || "sesen-play"}.png`;
    a.click();
    pushStatus(w.t("تم تصدير الصورة بنجاح ✓", "Play PNG exported ✓"));
  }

  const tools: Array<{ id: CaptainTool; ar: string; en: string; icon?: typeof MousePointer2 }> = [
    { id: "select", ar: "تحريك", en: "Move", icon: MousePointer2 },
    { id: "home", ar: "+ فريقنا", en: "+ Home" },
    { id: "away", ar: "+ الخصم", en: "+ Away" },
    { id: "gk", ar: "+ حارس", en: "+ GK" },
    { id: "ball", ar: "+ كرة", en: "+ Ball" },
    { id: "cone", ar: "+ قمع", en: "+ Cone" },
    { id: "zone", ar: "+ منطقة", en: "+ Zone" },
    { id: "run", ar: "جري", en: "Run", icon: MoveUpRight },
    { id: "pass", ar: "تمرير", en: "Pass" },
    { id: "shot", ar: "تصويب", en: "Shot" },
    { id: "screen", ar: "حجز", en: "Screen" },
    { id: "pen", ar: "قلم", en: "Marker", icon: PenTool },
    { id: "laser", ar: "ليزر", en: "Laser", icon: Sparkles },
    { id: "erase", ar: "مسح", en: "Erase", icon: Eraser },
  ];

  return (
    <section className={styles.shell} aria-label={w.t("لوحة الكابتن التفاعلية", "Interactive Captain Board")}>
      <header className={styles.header}>
        <div className={styles.titleGroup}>
          <span className={styles.kicker}>SESEN · CAPTAIN BOARD</span>
          <input
            className={styles.titleInput}
            aria-label={w.t("اسم الخطة", "Play title")}
            value={board.title}
            onChange={(e) => setBoard((prev) => ({ ...prev, title: e.target.value }))}
          />
        </div>

        <div className={styles.modeTabs} role="group" aria-label={w.t("وضع العرض", "Board view")}>
          <button
            type="button"
            className={styles.modeTab}
            aria-pressed={view === "2d"}
            onClick={() => setView("2d")}
          >
            2D Board
          </button>
          <button
            type="button"
            className={styles.modeTab}
            aria-pressed={view === "3d"}
            onClick={() => setView("3d")}
          >
            <Box size={15} aria-hidden="true" />
            3D Arena
          </button>
        </div>

        <div className={styles.presets}>
          <select
            aria-label={w.t("مظهر الملعب", "Court theme")}
            value={board.theme}
            onChange={(e) =>
              setBoard((prev) => ({ ...prev, theme: e.target.value as CourtTheme }))
            }
          >
            <option value="obsidian">{w.t("صالة داكنة", "Dark Arena")}</option>
            <option value="broadcast">{w.t("أزرق بث", "Broadcast Blue")}</option>
          </select>
          <button type="button" className={styles.toolChip} onClick={handleExportPng}>
            <Download size={15} aria-hidden="true" />
            PNG
          </button>
          <button
            type="button"
            className={`${styles.toolChip} ${styles.toolChipPrimary}`}
            onClick={() => pushStatus(w.t("تم حفظ اللوحة محليًا ✓", "Saved locally ✓"))}
          >
            <Save size={15} aria-hidden="true" />
            {w.t("حفظ", "Save")}
          </button>
        </div>
      </header>

      {view === "2d" && (
        <div className={styles.toolbar}>
          {tools.map(({ id, ar, en, icon: Icon }) => (
            <button
              key={id}
              type="button"
              className={styles.toolChip}
              aria-pressed={tool === id}
              onClick={() => setTool(id)}
            >
              {Icon && <Icon size={14} aria-hidden="true" />}
              {w.t(ar, en)}
            </button>
          ))}
          <span className={styles.divider} aria-hidden="true" />
          <button
            type="button"
            className={styles.toolChip}
            disabled={!history.length || playing}
            onClick={undo}
          >
            <RotateCcw size={14} aria-hidden="true" />
            {w.t("تراجع", "Undo")}
          </button>
          <button
            type="button"
            className={styles.toolChip}
            disabled={playing}
            onClick={() => updateCurrentFrame(mirrorFrame(currentFrame))}
          >
            <FlipHorizontal2 size={14} aria-hidden="true" />
            {w.t("عكس", "Mirror")}
          </button>
        </div>
      )}

      <div className={styles.toolbar}>
        <small style={{ color: "#d8b57b", fontWeight: 700 }}>
          {w.t("تشكيلات جاهزة:", "Presets:")}
        </small>
        {CAPTAIN_FORMATIONS.map((preset) => (
          <button
            key={preset.id}
            type="button"
            className={styles.toolChip}
            disabled={playing}
            onClick={() => {
              updateCurrentFrame({
                ...currentFrame,
                tokens: preset.tokens(),
                arrows: [],
                strokes: [],
              });
              pushStatus(w.t(`تم تحميل ${preset.ar}`, `Loaded ${preset.en}`));
            }}
          >
            {w.t(preset.ar, preset.en)}
          </button>
        ))}
      </div>

      <div className={styles.stageCard}>
        {view === "2d" ? (
          <div className={styles.canvasWrap}>
            <CaptainBoard2D
              ref={board2dRef}
              frame={currentFrame}
              displayTokens={displayTokens}
              theme={board.theme}
              tool={tool}
              editable={!playing}
              selectedId={selectedId}
              onSelect={setSelectedId}
              onChangeFrame={updateCurrentFrame}
            />
          </div>
        ) : (
          <CaptainBoard3D
            tokens={displayTokens}
            arrows={currentFrame.arrows}
            theme={board.theme}
          />
        )}
      </div>

      <div className={styles.playback}>
        <button
          type="button"
          className={`${styles.toolChip} ${styles.toolChipPrimary}`}
          disabled={board.frames.length < 2 && !playing}
          onClick={playing ? stopPlayback : playAnimation}
        >
          {playing ? <Pause size={15} aria-hidden="true" /> : <Play size={15} aria-hidden="true" />}
          {playing ? w.t("إيقاف", "Pause") : w.t("تشغيل الخطة", "Play")}
        </button>
        <select
          aria-label={w.t("السرعة", "Speed")}
          value={speed}
          onChange={(e) => setSpeed(Number(e.target.value))}
        >
          <option value={0.5}>0.5×</option>
          <option value={1}>1×</option>
          <option value={1.5}>1.5×</option>
          <option value={2}>2×</option>
        </select>

        <div className={styles.frameRail}>
          {board.frames.map((f, idx) => (
            <button
              key={f.id}
              type="button"
              className={styles.framePill}
              aria-current={idx === safeIdx ? "step" : undefined}
              disabled={playing}
              onClick={() => setFrameIdx(idx)}
            >
              {idx + 1}
            </button>
          ))}
          <button
            type="button"
            className={styles.toolChip}
            disabled={playing}
            onClick={() => addFrame(true)}
            title={w.t("إطار جديد بنسخ الحالي", "Duplicate frame")}
          >
            <Copy size={14} aria-hidden="true" />
            {w.t("نسخ إطار", "Duplicate")}
          </button>
          <button
            type="button"
            className={styles.toolChip}
            disabled={playing}
            onClick={() => addFrame(false)}
          >
            <Plus size={14} aria-hidden="true" />
            {w.t("فارغ", "Blank")}
          </button>
          <button
            type="button"
            className={styles.toolChip}
            disabled={playing || board.frames.length <= 1}
            onClick={deleteFrame}
            aria-label={w.t("حذف الإطار", "Delete frame")}
          >
            <Trash2 size={14} aria-hidden="true" />
          </button>
        </div>

        {status && (
          <span className={styles.status} role="status" aria-live="polite">
            {status}
          </span>
        )}
      </div>
    </section>
  );
}
