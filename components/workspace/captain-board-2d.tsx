"use client";

import { useEffect, useImperativeHandle, useRef, useState, type Ref } from "react";
import {
  Arrow,
  Circle,
  Group,
  Layer,
  Line,
  Rect,
  Ring,
  Shape,
  Stage,
  Text,
} from "react-konva";
import type Konva from "konva";
import {
  CAPTAIN_COLORS,
  type CaptainArrow,
  type CaptainArrowKind,
  type CaptainFrame,
  type CaptainStroke,
  type CaptainToken,
  type CaptainTokenKind,
  type CourtTheme,
} from "@/features/tactics/captain-board-model";

export type CaptainTool =
  | "select"
  | "home"
  | "away"
  | "gk"
  | "ball"
  | "cone"
  | "zone"
  | "run"
  | "pass"
  | "shot"
  | "screen"
  | "pen"
  | "laser"
  | "erase";

export type CaptainBoard2DHandle = {
  exportPng: () => string | null;
};

type LaserPoint = { x: number; y: number; at: number };

const ARROW_TOOLS = new Set<CaptainTool>(["run", "pass", "shot", "screen"]);
const TOKEN_TOOLS = new Set<CaptainTool>(["home", "away", "gk", "ball", "cone", "zone"]);

function courtPalette(theme: CourtTheme) {
  if (theme === "broadcast") {
    return {
      bg: "#0b2538",
      outer: "#10344e",
      sixMeter: "rgba(216, 181, 123, 0.24)",
      line: "#e6f5fe",
      dash: "#99cce0",
      goal: "#ff606b",
      accent: "#11d3d7",
    };
  }
  return {
    bg: "#071217",
    outer: "#0b1e26",
    sixMeter: "rgba(17, 211, 215, 0.14)",
    line: "#69909d",
    dash: "#3f6a77",
    goal: "#d8b57b",
    accent: "#11d3d7",
  };
}

export function CaptainBoard2D({
  ref,
  frame,
  displayTokens,
  theme,
  tool,
  editable,
  selectedId,
  onSelect,
  onChangeFrame,
}: {
  ref?: Ref<CaptainBoard2DHandle>;
  frame: CaptainFrame;
  displayTokens: CaptainToken[];
  theme: CourtTheme;
  tool: CaptainTool;
  editable: boolean;
  selectedId: string;
  onSelect: (id: string) => void;
  onChangeFrame: (next: CaptainFrame) => void;
}) {
  const wrapRef = useRef<HTMLDivElement>(null);
  const stageRef = useRef<Konva.Stage>(null);
  const [size, setSize] = useState({ width: 920, height: 460 });
  const [draftArrow, setDraftArrow] = useState<CaptainArrow | null>(null);
  const [draftStroke, setDraftStroke] = useState<CaptainStroke | null>(null);
  const [laser, setLaser] = useState<LaserPoint[]>([]);
  const palette = courtPalette(theme);

  useEffect(() => {
    const el = wrapRef.current;
    if (!el) return;
    const update = () => {
      const w = Math.max(300, Math.round(el.clientWidth));
      setSize({ width: w, height: Math.round(w / 2) });
    };
    update();
    const ro = new ResizeObserver(update);
    ro.observe(el);
    return () => ro.disconnect();
  }, []);

  useEffect(() => {
    if (!laser.length) return;
    const timer = window.setInterval(() => {
      const cutoff = Date.now() - 1500;
      setLaser((prev) => prev.filter((p) => p.at > cutoff));
    }, 80);
    return () => window.clearInterval(timer);
  }, [laser.length]);

  useImperativeHandle(ref, () => ({
    exportPng: () =>
      stageRef.current?.toDataURL({ mimeType: "image/png", pixelRatio: 2 }) ?? null,
  }));

  const W = size.width;
  const H = size.height;
  const px = (x: number) => x * W;
  const py = (y: number) => y * H;
  const norm = (x: number, y: number) => ({
    x: Math.max(0.015, Math.min(0.985, x / W)),
    y: Math.max(0.03, Math.min(0.97, y / H)),
  });

  // Official handball court geometry (40m x 20m -> normalized).
  const padX = W * 0.03;
  const padY = H * 0.05;
  const cw = W - padX * 2;
  const ch = H - padY * 2;
  const unit = cw / 40; // pixels per meter
  const goalHalf = 1.5 * unit;
  const sixM = 6 * unit;
  const nineM = 9 * unit;
  const sevenM = 7 * unit;
  const fourM = 4 * unit;
  const centerY = padY + ch / 2;

  function drawGoalArc(
    ctx: Konva.Context,
    leftSide: boolean,
    radius: number,
  ) {
    const goalX = leftSide ? padX : padX + cw;
    const topPost = centerY - goalHalf;
    const botPost = centerY + goalHalf;
    ctx.beginPath();
    if (leftSide) {
      ctx.arc(goalX, topPost, radius, -Math.PI / 2, 0);
      ctx.lineTo(goalX + radius, botPost);
      ctx.arc(goalX, botPost, radius, 0, Math.PI / 2);
      ctx.lineTo(goalX, padY + ch);
      ctx.lineTo(goalX, padY);
    } else {
      ctx.arc(goalX, topPost, radius, Math.PI, -Math.PI / 2, false);
      ctx.lineTo(goalX, padY);
      ctx.lineTo(goalX, padY + ch);
      ctx.arc(goalX, botPost, radius, Math.PI / 2, Math.PI, false);
    }
    ctx.closePath();
  }

  function pointerNorm() {
    const pos = stageRef.current?.getPointerPosition();
    if (!pos) return null;
    return norm(pos.x, pos.y);
  }

  function handlePointerDown(e: Konva.KonvaEventObject<MouseEvent | TouchEvent>) {
    if (!editable) return;
    const pt = pointerNorm();
    if (!pt) return;

    if (tool === "laser") {
      setLaser((prev) => [...prev.slice(-28), { ...pt, at: Date.now() }]);
      return;
    }

    if (e.target !== e.target.getStage() && tool === "select") return;

    if (TOKEN_TOOLS.has(tool)) {
      const kind = tool as CaptainTokenKind;
      const count = frame.tokens.filter((t) => t.kind === kind).length + 1;
      const label =
        kind === "ball" || kind === "cone" || kind === "zone"
          ? ""
          : kind === "gk"
            ? "GK"
            : String(count);
      const created: CaptainToken = {
        id: crypto.randomUUID(),
        kind,
        label,
        x: pt.x,
        y: pt.y,
        color: CAPTAIN_COLORS[kind],
      };
      onChangeFrame({ ...frame, tokens: [...frame.tokens, created] });
      onSelect(created.id);
      return;
    }

    if (ARROW_TOOLS.has(tool)) {
      const kind = tool as CaptainArrowKind;
      setDraftArrow({
        id: crypto.randomUUID(),
        kind,
        x1: pt.x,
        y1: pt.y,
        x2: pt.x,
        y2: pt.y,
        color: CAPTAIN_COLORS[kind],
      });
      return;
    }

    if (tool === "pen") {
      setDraftStroke({
        id: crypto.randomUUID(),
        color: CAPTAIN_COLORS.pen,
        width: 3,
        points: [pt.x, pt.y],
      });
    }
  }

  function handlePointerMove() {
    const pt = pointerNorm();
    if (!pt) return;
    if (tool === "laser") {
      setLaser((prev) => [...prev.slice(-28), { ...pt, at: Date.now() }]);
      return;
    }
    if (draftArrow) {
      setDraftArrow({ ...draftArrow, x2: pt.x, y2: pt.y });
      return;
    }
    if (draftStroke) {
      setDraftStroke({
        ...draftStroke,
        points: [...draftStroke.points, pt.x, pt.y],
      });
    }
  }

  function handlePointerUp() {
    if (draftArrow) {
      const dist = Math.hypot(draftArrow.x2 - draftArrow.x1, draftArrow.y2 - draftArrow.y1);
      if (dist > 0.025) {
        onChangeFrame({ ...frame, arrows: [...frame.arrows, draftArrow] });
      }
      setDraftArrow(null);
    }
    if (draftStroke) {
      if (draftStroke.points.length >= 4) {
        onChangeFrame({ ...frame, strokes: [...frame.strokes, draftStroke] });
      }
      setDraftStroke(null);
    }
  }

  function renderArrow(a: CaptainArrow, preview = false) {
    const x1 = px(a.x1);
    const y1 = py(a.y1);
    const x2 = px(a.x2);
    const y2 = py(a.y2);
    const isSelected = selectedId === a.id;

    if (a.kind === "screen") {
      const dx = x2 - x1;
      const dy = y2 - y1;
      const len = Math.max(1, Math.hypot(dx, dy));
      const nx = -dy / len;
      const ny = dx / len;
      const bar = Math.max(10, unit * 0.7);
      return (
        <Group
          key={a.id}
          opacity={preview ? 0.7 : 1}
          onClick={() => {
            if (tool === "erase") {
              onChangeFrame({
                ...frame,
                arrows: frame.arrows.filter((item) => item.id !== a.id),
              });
            } else {
              onSelect(a.id);
            }
          }}
        >
          <Line
            points={[x1, y1, x2, y2]}
            stroke={a.color}
            strokeWidth={isSelected ? 5 : 3.5}
            lineCap="round"
          />
          <Line
            points={[x2 - nx * bar, y2 - ny * bar, x2 + nx * bar, y2 + ny * bar]}
            stroke={a.color}
            strokeWidth={isSelected ? 6 : 4.5}
            lineCap="round"
          />
        </Group>
      );
    }

    return (
      <Arrow
        key={a.id}
        points={[x1, y1, x2, y2]}
        stroke={a.color}
        fill={a.color}
        strokeWidth={a.kind === "shot" ? 4.2 : isSelected ? 4.2 : 3}
        dash={a.kind === "run" ? [9, 6] : undefined}
        pointerLength={11}
        pointerWidth={9}
        lineCap="round"
        opacity={preview ? 0.75 : 0.95}
        shadowColor={a.color}
        shadowBlur={a.kind === "shot" ? 10 : 0}
        onClick={() => {
          if (tool === "erase") {
            onChangeFrame({
              ...frame,
              arrows: frame.arrows.filter((item) => item.id !== a.id),
            });
          } else {
            onSelect(a.id);
          }
        }}
      />
    );
  }

  return (
    <div ref={wrapRef} style={{ width: "100%", height: "100%" }}>
      <Stage
        ref={stageRef}
        width={W}
        height={H}
        onMouseDown={handlePointerDown}
        onTouchStart={handlePointerDown}
        onMouseMove={handlePointerMove}
        onTouchMove={handlePointerMove}
        onMouseUp={handlePointerUp}
        onTouchEnd={handlePointerUp}
        style={{ cursor: tool === "select" ? "default" : "crosshair" }}
      >
        <Layer listening={false}>
          <Rect x={0} y={0} width={W} height={H} fill={palette.bg} />
          <Rect
            x={padX}
            y={padY}
            width={cw}
            height={ch}
            fill={palette.outer}
            stroke={palette.line}
            strokeWidth={2}
            cornerRadius={4}
          />
          {/* 6m goal areas */}
          <Shape
            fill={palette.sixMeter}
            stroke={palette.line}
            strokeWidth={1.8}
            sceneFunc={(ctx, shape) => {
              drawGoalArc(ctx, true, sixM);
              ctx.fillStrokeShape(shape);
            }}
          />
          <Shape
            fill={palette.sixMeter}
            stroke={palette.line}
            strokeWidth={1.8}
            sceneFunc={(ctx, shape) => {
              drawGoalArc(ctx, false, sixM);
              ctx.fillStrokeShape(shape);
            }}
          />
          {/* 9m dashed free-throw arcs */}
          <Shape
            stroke={palette.dash}
            strokeWidth={1.5}
            dash={[8, 7]}
            sceneFunc={(ctx, shape) => {
              ctx.beginPath();
              ctx.arc(padX, centerY - goalHalf, nineM, -Math.PI / 2, 0);
              ctx.lineTo(padX + nineM, centerY + goalHalf);
              ctx.arc(padX, centerY + goalHalf, nineM, 0, Math.PI / 2);
              ctx.strokeShape(shape);
            }}
          />
          <Shape
            stroke={palette.dash}
            strokeWidth={1.5}
            dash={[8, 7]}
            sceneFunc={(ctx, shape) => {
              ctx.beginPath();
              ctx.arc(padX + cw, centerY - goalHalf, nineM, Math.PI, -Math.PI / 2, false);
              ctx.moveTo(padX + cw - nineM, centerY - goalHalf);
              ctx.lineTo(padX + cw - nineM, centerY + goalHalf);
              ctx.arc(padX + cw, centerY + goalHalf, nineM, Math.PI / 2, Math.PI, false);
              ctx.strokeShape(shape);
            }}
          />
          {/* Center line + 7m penalty marks + 4m GK marks */}
          <Line
            points={[padX + cw / 2, padY, padX + cw / 2, padY + ch]}
            stroke={palette.line}
            strokeWidth={1.6}
          />
          <Circle
            x={padX + cw / 2}
            y={centerY}
            radius={Math.max(4, unit * 0.25)}
            fill={palette.accent}
            opacity={0.7}
          />
          <Line
            points={[padX + sevenM, centerY - unit * 0.5, padX + sevenM, centerY + unit * 0.5]}
            stroke={palette.line}
            strokeWidth={2}
          />
          <Line
            points={[padX + cw - sevenM, centerY - unit * 0.5, padX + cw - sevenM, centerY + unit * 0.5]}
            stroke={palette.line}
            strokeWidth={2}
          />
          <Line
            points={[padX + fourM, centerY - unit * 0.2, padX + fourM, centerY + unit * 0.2]}
            stroke={palette.dash}
            strokeWidth={1.6}
          />
          <Line
            points={[padX + cw - fourM, centerY - unit * 0.2, padX + cw - fourM, centerY + unit * 0.2]}
            stroke={palette.dash}
            strokeWidth={1.6}
          />
          {/* Goals */}
          <Rect
            x={padX - unit * 1.1}
            y={centerY - goalHalf}
            width={unit * 1.1}
            height={goalHalf * 2}
            stroke={palette.goal}
            strokeWidth={2.5}
            fill="rgba(216, 181, 123, 0.14)"
          />
          <Rect
            x={padX + cw}
            y={centerY - goalHalf}
            width={unit * 1.1}
            height={goalHalf * 2}
            stroke={palette.goal}
            strokeWidth={2.5}
            fill="rgba(216, 181, 123, 0.14)"
          />
        </Layer>

        <Layer>
          {frame.strokes.map((st) => (
            <Line
              key={st.id}
              points={st.points.map((v, i) => (i % 2 === 0 ? px(v) : py(v)))}
              stroke={st.color}
              strokeWidth={st.width}
              tension={0.4}
              lineCap="round"
              lineJoin="round"
              onClick={() => {
                if (tool === "erase") {
                  onChangeFrame({
                    ...frame,
                    strokes: frame.strokes.filter((s) => s.id !== st.id),
                  });
                }
              }}
            />
          ))}
          {draftStroke && (
            <Line
              points={draftStroke.points.map((v, i) => (i % 2 === 0 ? px(v) : py(v)))}
              stroke={draftStroke.color}
              strokeWidth={draftStroke.width}
              tension={0.4}
              lineCap="round"
              lineJoin="round"
              opacity={0.85}
            />
          )}
          {frame.arrows.map((a) => renderArrow(a))}
          {draftArrow && renderArrow(draftArrow, true)}
        </Layer>

        <Layer>
          {displayTokens.map((t) => {
            const x = px(t.x);
            const y = py(t.y);
            const isSelected = selectedId === t.id;
            const r = Math.max(
              11,
              Math.min(
                22,
                t.kind === "ball"
                  ? unit * 0.42
                  : t.kind === "cone"
                    ? unit * 0.45
                    : unit * 0.8,
              ),
            );
            return (
              <Group
                key={t.id}
                x={x}
                y={y}
                draggable={editable && tool === "select"}
                onClick={(ev) => {
                  ev.cancelBubble = true;
                  if (tool === "erase") {
                    onChangeFrame({
                      ...frame,
                      tokens: frame.tokens.filter((item) => item.id !== t.id),
                    });
                  } else {
                    onSelect(t.id);
                  }
                }}
                onDragEnd={(ev) => {
                  const nextPos = norm(ev.target.x(), ev.target.y());
                  onChangeFrame({
                    ...frame,
                    tokens: frame.tokens.map((item) =>
                      item.id === t.id ? { ...item, ...nextPos } : item,
                    ),
                  });
                }}
              >
                {t.kind === "zone" ? (
                  <Rect
                    x={-r * 1.9}
                    y={-r * 1.2}
                    width={r * 3.8}
                    height={r * 2.4}
                    cornerRadius={8}
                    fill={t.color}
                    opacity={0.22}
                    stroke={isSelected ? "#ffffff" : t.color}
                    strokeWidth={2}
                    dash={[6, 4]}
                  />
                ) : t.kind === "cone" ? (
                  <Circle
                    radius={r * 0.72}
                    fill={t.color}
                    stroke={isSelected ? "#ffffff" : "#1f1308"}
                    strokeWidth={2.5}
                    shadowColor="#000"
                    shadowBlur={6}
                  />
                ) : (
                  <>
                    {isSelected && (
                      <Ring
                        innerRadius={r + 2}
                        outerRadius={r + 5}
                        fill="#ffffff"
                        opacity={0.85}
                      />
                    )}
                    {t.kind === "ball" && (
                      <Circle
                        radius={r + 5}
                        fill="rgba(242, 204, 68, 0.25)"
                        listening={false}
                      />
                    )}
                    <Circle
                      radius={r}
                      fill={t.color}
                      stroke="#041016"
                      strokeWidth={2.5}
                      shadowColor={t.kind === "home" ? "#11d3d7" : "#000000"}
                      shadowBlur={t.kind === "ball" ? 10 : 8}
                      shadowOpacity={0.55}
                    />
                    {t.label && (
                      <Text
                        text={t.label}
                        x={-r}
                        y={-r * 0.42}
                        width={r * 2}
                        align="center"
                        fontSize={Math.max(10, Math.round(r * 0.78))}
                        fontStyle="bold"
                        fill={t.kind === "away" ? "#ffffff" : "#041016"}
                        listening={false}
                      />
                    )}
                  </>
                )}
              </Group>
            );
          })}
        </Layer>

        {laser.length > 0 && (
          <Layer listening={false}>
            <Line
              points={laser.flatMap((p) => [px(p.x), py(p.y)])}
              stroke="#1fe6df"
              strokeWidth={4}
              lineCap="round"
              lineJoin="round"
              opacity={0.7}
              shadowColor="#1fe6df"
              shadowBlur={14}
            />
            <Circle
              x={px(laser.at(-1)!.x)}
              y={py(laser.at(-1)!.y)}
              radius={6}
              fill="#ffffff"
              shadowColor="#1fe6df"
              shadowBlur={16}
            />
          </Layer>
        )}
      </Stage>
    </div>
  );
}
