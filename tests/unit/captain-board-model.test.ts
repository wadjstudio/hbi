import { describe, expect, it } from "vitest";
import {
  CAPTAIN_FORMATIONS,
  createStarterBoard,
  drawingsToFrame,
  easeInOutCubic,
  frameToDrawings,
  interpolateFrames,
  mirrorFrame,
} from "@/features/tactics/captain-board-model";

describe("captain-board-model", () => {
  it("builds starter board with 3 animated frames and official formations", () => {
    const board = createStarterBoard();
    expect(board.frames).toHaveLength(3);
    expect(board.frames[0]!.tokens.some((t) => t.kind === "ball")).toBe(true);
    expect(CAPTAIN_FORMATIONS.length).toBeGreaterThanOrEqual(5);
  });

  it("interpolates token positions smoothly with ease-in-out", () => {
    const board = createStarterBoard();
    const mid = interpolateFrames(board.frames[0]!, board.frames[1]!, 0.5);
    const startH3 = board.frames[0]!.tokens.find((t) => t.id === "h-3")!;
    const endH3 = board.frames[1]!.tokens.find((t) => t.id === "h-3")!;
    const midH3 = mid.find((t) => t.id === "h-3")!;
    expect(easeInOutCubic(0)).toBe(0);
    expect(easeInOutCubic(0.5)).toBeCloseTo(0.5);
    expect(easeInOutCubic(1)).toBe(1);
    expect(midH3.x).toBeCloseTo((startH3.x + endH3.x) / 2);
  });

  it("mirrors tokens, arrows, and freehand strokes cleanly across court length", () => {
    const frame = createStarterBoard().frames[0]!;
    const mirrored = mirrorFrame(frame);
    expect(mirrored.tokens[0]!.x).toBeCloseTo(1 - frame.tokens[0]!.x);
    expect(mirrored.arrows[0]!.x1).toBeCloseTo(1 - frame.arrows[0]!.x1);
  });

  it("round-trips frames to Drawing[] compatible with tactic_frames", () => {
    const frame = createStarterBoard().frames[0]!;
    const drawings = frameToDrawings(frame);
    const back = drawingsToFrame(frame.id, frame.title, drawings);
    expect(back.tokens.length).toBe(frame.tokens.length);
    expect(back.arrows.length).toBe(frame.arrows.length);
  });
});
