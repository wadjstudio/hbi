import type { Drawing } from "@/types/workspace";

export type CaptainTokenKind = "home" | "away" | "gk" | "ball" | "cone" | "zone";
export type CaptainArrowKind = "run" | "pass" | "shot" | "screen";
export type CourtTheme = "obsidian" | "broadcast";

export type CaptainToken = {
  id: string;
  kind: CaptainTokenKind;
  label: string;
  x: number; // 0..1 along 40m length
  y: number; // 0..1 along 20m width
  color: string;
};

export type CaptainArrow = {
  id: string;
  kind: CaptainArrowKind;
  x1: number;
  y1: number;
  x2: number;
  y2: number;
  color: string;
};

export type CaptainStroke = {
  id: string;
  color: string;
  width: number;
  points: number[]; // normalized [x0, y0, x1, y1, ...]
};

export type CaptainFrame = {
  id: string;
  title: string;
  durationMs: number;
  tokens: CaptainToken[];
  arrows: CaptainArrow[];
  strokes: CaptainStroke[];
};

export type CaptainBoardState = {
  title: string;
  theme: CourtTheme;
  frames: CaptainFrame[];
};

export const CAPTAIN_COLORS = {
  home: "#11d3d7",
  away: "#ff606b",
  gk: "#d8b57b",
  ball: "#f8fafc",
  cone: "#ff9b54",
  zone: "#11d3d7",
  run: "#11d3d7",
  pass: "#d8b57b",
  shot: "#77db4b",
  screen: "#e2e8f0",
  pen: "#f2cc44",
} as const;

const HOME_ATTACK_33: Array<[string, number, number]> = [
  ["LW", 0.14, 0.11],
  ["LB", 0.39, 0.25],
  ["CB", 0.45, 0.5],
  ["RB", 0.39, 0.75],
  ["RW", 0.14, 0.89],
  ["P", 0.22, 0.46],
];

const HOME_ATTACK_7V6: Array<[string, number, number]> = [
  ["LW", 0.12, 0.1],
  ["LB", 0.39, 0.24],
  ["CB", 0.46, 0.5],
  ["RB", 0.39, 0.76],
  ["RW", 0.12, 0.9],
  ["P1", 0.22, 0.36],
  ["P2", 0.22, 0.64],
];

const DEF_6_0: Array<[string, number, number]> = [
  ["1", 0.16, 0.18],
  ["2", 0.22, 0.31],
  ["3", 0.25, 0.43],
  ["4", 0.25, 0.57],
  ["5", 0.22, 0.69],
  ["6", 0.16, 0.82],
];

const DEF_5_1: Array<[string, number, number]> = [
  ["1", 0.16, 0.18],
  ["2", 0.22, 0.34],
  ["3", 0.24, 0.5],
  ["4", 0.22, 0.66],
  ["5", 0.16, 0.82],
  ["A", 0.35, 0.5],
];

const DEF_3_2_1: Array<[string, number, number]> = [
  ["1", 0.16, 0.23],
  ["2", 0.23, 0.5],
  ["3", 0.16, 0.77],
  ["4", 0.32, 0.31],
  ["5", 0.32, 0.69],
  ["A", 0.4, 0.5],
];

function buildTokens(
  home: Array<[string, number, number]>,
  away: Array<[string, number, number]>,
  ballPos: [number, number] = [0.45, 0.5],
): CaptainToken[] {
  const out: CaptainToken[] = [
    { id: "gk-def", kind: "gk", label: "GK", x: 0.055, y: 0.5, color: CAPTAIN_COLORS.gk },
    ...home.map(([label, x, y], i) => ({
      id: `h-${i + 1}`,
      kind: "home" as const,
      label,
      x,
      y,
      color: CAPTAIN_COLORS.home,
    })),
    ...away.map(([label, x, y], i) => ({
      id: `a-${i + 1}`,
      kind: "away" as const,
      label,
      x,
      y,
      color: CAPTAIN_COLORS.away,
    })),
    { id: "ball-1", kind: "ball", label: "", x: ballPos[0], y: ballPos[1], color: CAPTAIN_COLORS.ball },
  ];
  return out;
}

export type FormationPresetId = "6:0" | "5:1" | "3:2:1" | "7v6" | "fast_break" | "empty";

export const CAPTAIN_FORMATIONS: Array<{
  id: FormationPresetId;
  ar: string;
  en: string;
  tokens: () => CaptainToken[];
}> = [
  {
    id: "6:0",
    ar: "6:0 ضد 3:3",
    en: "6:0 vs 3:3",
    tokens: () => buildTokens(HOME_ATTACK_33, DEF_6_0, [0.45, 0.5]),
  },
  {
    id: "5:1",
    ar: "5:1 ضد 3:3",
    en: "5:1 vs 3:3",
    tokens: () => buildTokens(HOME_ATTACK_33, DEF_5_1, [0.45, 0.5]),
  },
  {
    id: "3:2:1",
    ar: "3:2:1 ضد 3:3",
    en: "3:2:1 vs 3:3",
    tokens: () => buildTokens(HOME_ATTACK_33, DEF_3_2_1, [0.45, 0.5]),
  },
  {
    id: "7v6",
    ar: "هجوم 7 ضد 6",
    en: "7v6 empty goal",
    tokens: () => buildTokens(HOME_ATTACK_7V6, DEF_6_0, [0.46, 0.5]),
  },
  {
    id: "fast_break",
    ar: "هجوم سريع",
    en: "Fast break",
    tokens: () =>
      buildTokens(
        [
          ["LW", 0.34, 0.16],
          ["CB", 0.52, 0.5],
          ["RW", 0.36, 0.84],
        ],
        [
          ["1", 0.25, 0.38],
          ["2", 0.3, 0.62],
          ["3", 0.62, 0.45],
        ],
        [0.52, 0.5],
      ),
  },
  {
    id: "empty",
    ar: "ملعب فارغ",
    en: "Clear court",
    tokens: () => [],
  },
];

export function createStarterBoard(): CaptainBoardState {
  const f1Tokens = CAPTAIN_FORMATIONS[0]!.tokens();
  const f2Tokens = f1Tokens.map((t) => {
    if (t.id === "h-3") return { ...t, x: 0.34, y: 0.36 };
    if (t.id === "h-2") return { ...t, x: 0.36, y: 0.62 };
    if (t.id === "h-6") return { ...t, x: 0.21, y: 0.3 };
    if (t.id === "a-3") return { ...t, x: 0.24, y: 0.37 };
    if (t.id === "ball-1") return { ...t, x: 0.34, y: 0.36 };
    return { ...t };
  });
  const f3Tokens = f2Tokens.map((t) => {
    if (t.id === "h-6") return { ...t, x: 0.18, y: 0.28 };
    if (t.id === "ball-1") return { ...t, x: 0.18, y: 0.28 };
    return { ...t };
  });
  return {
    title: "Cross to Pivot vs 6:0",
    theme: "obsidian",
    frames: [
      {
        id: "frame-1",
        title: "1",
        durationMs: 1100,
        tokens: f1Tokens,
        arrows: [
          { id: "arr-1", kind: "run", x1: 0.45, y1: 0.5, x2: 0.34, y2: 0.36, color: CAPTAIN_COLORS.run },
          { id: "arr-2", kind: "run", x1: 0.39, y1: 0.25, x2: 0.36, y2: 0.62, color: CAPTAIN_COLORS.run },
        ],
        strokes: [],
      },
      {
        id: "frame-2",
        title: "2",
        durationMs: 950,
        tokens: f2Tokens,
        arrows: [
          { id: "arr-3", kind: "pass", x1: 0.34, y1: 0.36, x2: 0.19, y2: 0.28, color: CAPTAIN_COLORS.pass },
        ],
        strokes: [],
      },
      {
        id: "frame-3",
        title: "3",
        durationMs: 850,
        tokens: f3Tokens,
        arrows: [
          { id: "arr-4", kind: "shot", x1: 0.18, y1: 0.28, x2: 0.055, y2: 0.42, color: CAPTAIN_COLORS.shot },
        ],
        strokes: [],
      },
    ],
  };
}

export function easeInOutCubic(t: number): number {
  const c = Math.max(0, Math.min(1, t));
  return c < 0.5 ? 4 * c * c * c : 1 - Math.pow(-2 * c + 2, 3) / 2;
}

export function interpolateFrames(
  from: CaptainFrame,
  to: CaptainFrame,
  progress: number,
): CaptainToken[] {
  const t = easeInOutCubic(progress);
  const destMap = new Map(to.tokens.map((item) => [item.id, item]));
  return from.tokens.map((item) => {
    const next = destMap.get(item.id);
    if (!next) return item;
    return {
      ...item,
      x: item.x + (next.x - item.x) * t,
      y: item.y + (next.y - item.y) * t,
    };
  });
}

export function mirrorFrame(frame: CaptainFrame): CaptainFrame {
  return {
    ...frame,
    tokens: frame.tokens.map((t) => ({ ...t, x: 1 - t.x })),
    arrows: frame.arrows.map((a) => ({ ...a, x1: 1 - a.x1, x2: 1 - a.x2 })),
    strokes: frame.strokes.map((st) => ({
      ...st,
      points: st.points.map((v, idx) => (idx % 2 === 0 ? 1 - v : v)),
    })),
  };
}

export function frameToDrawings(frame: CaptainFrame): Drawing[] {
  const out: Drawing[] = [];
  for (const t of frame.tokens) {
    out.push({
      id: t.id,
      kind: t.kind === "ball" ? "ball" : t.kind === "zone" ? "zone" : "player",
      label: t.label,
      color: t.color,
      x: t.x,
      y: t.y,
    });
  }
  for (const a of frame.arrows) {
    out.push({
      id: a.id,
      kind: a.kind === "pass" ? "path" : "arrow",
      label: "",
      color: a.color,
      x: a.x1,
      y: a.y1,
      x2: a.x2,
      y2: a.y2,
    });
  }
  return out;
}

export function drawingsToFrame(
  id: string,
  title: string,
  drawings: Drawing[],
): CaptainFrame {
  const tokens: CaptainToken[] = [];
  const arrows: CaptainArrow[] = [];
  for (const d of drawings) {
    if (d.kind === "arrow" || d.kind === "path") {
      arrows.push({
        id: d.id,
        kind: d.kind === "path" ? "pass" : "run",
        x1: d.x,
        y1: d.y,
        x2: d.x2 ?? Math.min(1, d.x + 0.1),
        y2: d.y2 ?? d.y,
        color: d.color,
      });
    } else {
      const kind: CaptainTokenKind =
        d.kind === "ball"
          ? "ball"
          : d.kind === "zone"
            ? "zone"
            : d.color.toLowerCase().includes("ff6") || d.color.toLowerCase().includes("e5b")
              ? "away"
              : "home";
      tokens.push({
        id: d.id,
        kind,
        label: d.label,
        x: d.x,
        y: d.y,
        color: d.color,
      });
    }
  }
  return { id, title, durationMs: 1000, tokens, arrows, strokes: [] };
}

export function captainStorageKey(org: string, user: string): string {
  return `sesen:captain-board:${org || "local"}:${user || "anon"}`;
}
