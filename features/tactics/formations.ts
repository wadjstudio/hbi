import type { Drawing } from "@/types/workspace";

// Coaching templates, in normalized full-court coordinates. The defending
// goal is on the left; the coach can mirror the entire drawing.
export const formations = [
  {
    id: "6:0",
    ar: "دفاع ٦:٠",
    en: "6:0 defense",
    points: [
      [0.18, 0.19],
      [0.25, 0.3],
      [0.28, 0.43],
      [0.28, 0.57],
      [0.25, 0.7],
      [0.18, 0.81],
    ],
  },
  {
    id: "5:1",
    ar: "دفاع ٥:١",
    en: "5:1 defense",
    points: [
      [0.18, 0.19],
      [0.25, 0.34],
      [0.27, 0.5],
      [0.25, 0.66],
      [0.18, 0.81],
      [0.4, 0.5],
    ],
  },
  {
    id: "3:2:1",
    ar: "دفاع ٣:٢:١",
    en: "3:2:1 defense",
    points: [
      [0.18, 0.25],
      [0.25, 0.5],
      [0.18, 0.75],
      [0.36, 0.32],
      [0.36, 0.68],
      [0.46, 0.5],
    ],
  },
  {
    id: "3:3",
    ar: "هجوم ٣:٣",
    en: "3:3 attack",
    points: [
      [0.15, 0.12],
      [0.44, 0.28],
      [0.56, 0.5],
      [0.44, 0.72],
      [0.15, 0.88],
      [0.23, 0.5],
    ],
  },
] as const;

export function formationDrawings(
  formation: (typeof formations)[number],
): Drawing[] {
  const color = formation.id === "3:3" ? "#35ddd2" : "#e5b86f";
  return formation.points.map(([x, y], index) => ({
    id: crypto.randomUUID(),
    kind: "player",
    label: String(index + 1),
    color,
    x,
    y,
  }));
}

export function mirrorDrawing(objects: Drawing[]): Drawing[] {
  return objects.map((o) => ({
    ...o,
    x: 1 - o.x,
    ...(o.x2 === undefined ? {} : { x2: 1 - o.x2 }),
  }));
}
