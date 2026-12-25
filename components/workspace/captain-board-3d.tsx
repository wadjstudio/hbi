"use client";

import { Component, useEffect, useMemo, useRef, useState, type ReactNode } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import { OrbitControls } from "@react-three/drei";
import * as THREE from "three";
import type {
  CaptainArrow,
  CaptainToken,
  CourtTheme,
} from "@/features/tactics/captain-board-model";
import styles from "./captain-board.module.css";

export type CameraPreset = "broadcast" | "overhead" | "goal";

const COURT_L = 20; // 40m -> 20 units
const COURT_W = 10; // 20m -> 10 units

function toWorld(x: number, y: number): [number, number] {
  return [(x - 0.5) * COURT_L, (y - 0.5) * COURT_W];
}

function makeLabelTexture(text: string, bg: string, fg: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 128;
  canvas.height = 128;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    ctx.fillStyle = bg;
    ctx.beginPath();
    ctx.arc(64, 64, 58, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#041016";
    ctx.lineWidth = 8;
    ctx.stroke();
    ctx.fillStyle = fg;
    ctx.font = "bold 46px system-ui, sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillText(text.slice(0, 3), 64, 66);
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.needsUpdate = true;
  return tex;
}

function makeCourtTexture(theme: CourtTheme): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const ctx = canvas.getContext("2d");
  if (ctx) {
    const isBroadcast = theme === "broadcast";
    ctx.fillStyle = isBroadcast ? "#0e3049" : "#0a1b22";
    ctx.fillRect(0, 0, 1024, 512);
    const padX = 32;
    const padY = 26;
    const cw = 1024 - padX * 2;
    const ch = 512 - padY * 2;
    const u = cw / 40;
    const cy = padY + ch / 2;
    const gh = 1.5 * u;

    // Subtle court grain bands
    for (let i = 0; i < 16; i++) {
      ctx.fillStyle = i % 2 === 0 ? "rgba(255,255,255,0.015)" : "rgba(0,0,0,0.02)";
      ctx.fillRect(padX, padY + (ch / 16) * i, cw, ch / 16);
    }

    // 6m zones
    ctx.fillStyle = isBroadcast ? "rgba(216,181,123,0.28)" : "rgba(17,211,215,0.18)";
    ctx.strokeStyle = "#e6f5fe";
    ctx.lineWidth = 4;

    ctx.beginPath();
    ctx.arc(padX, cy - gh, 6 * u, -Math.PI / 2, 0);
    ctx.lineTo(padX + 6 * u, cy + gh);
    ctx.arc(padX, cy + gh, 6 * u, 0, Math.PI / 2);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(padX + cw, cy - gh, 6 * u, Math.PI, -Math.PI / 2, false);
    ctx.lineTo(padX + cw, padY);
    ctx.lineTo(padX + cw, padY + ch);
    ctx.arc(padX + cw, cy + gh, 6 * u, Math.PI / 2, Math.PI, false);
    ctx.closePath();
    ctx.fill();
    ctx.stroke();

    // 9m dashed lines
    ctx.save();
    ctx.setLineDash([14, 12]);
    ctx.strokeStyle = isBroadcast ? "#99cce0" : "#568391";
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.arc(padX, cy - gh, 9 * u, -Math.PI / 2, 0);
    ctx.lineTo(padX + 9 * u, cy + gh);
    ctx.arc(padX, cy + gh, 9 * u, 0, Math.PI / 2);
    ctx.stroke();

    ctx.beginPath();
    ctx.arc(padX + cw, cy - gh, 9 * u, Math.PI, -Math.PI / 2, false);
    ctx.moveTo(padX + cw - 9 * u, cy - gh);
    ctx.lineTo(padX + cw - 9 * u, cy + gh);
    ctx.arc(padX + cw, cy + gh, 9 * u, Math.PI / 2, Math.PI, false);
    ctx.stroke();
    ctx.restore();

    // Outer border & center line
    ctx.strokeStyle = "#e6f5fe";
    ctx.lineWidth = 5;
    ctx.strokeRect(padX, padY, cw, ch);
    ctx.beginPath();
    ctx.moveTo(padX + cw / 2, padY);
    ctx.lineTo(padX + cw / 2, padY + ch);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.needsUpdate = true;
  return tex;
}

function GoalFrame({ x }: { x: number }) {
  const postR = 0.06;
  const gH = 1.0;
  const gW = 1.5;
  return (
    <group position={[x, 0, 0]}>
      <mesh position={[0, gH / 2, -gW / 2]} castShadow>
        <cylinderGeometry args={[postR, postR, gH, 12]} />
        <meshStandardMaterial color="#d8b57b" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[0, gH / 2, gW / 2]} castShadow>
        <cylinderGeometry args={[postR, postR, gH, 12]} />
        <meshStandardMaterial color="#d8b57b" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[0, gH, 0]} rotation={[Math.PI / 2, 0, 0]} castShadow>
        <cylinderGeometry args={[postR, postR, gW + postR, 12]} />
        <meshStandardMaterial color="#d8b57b" metalness={0.5} roughness={0.3} />
      </mesh>
      <mesh position={[x < 0 ? -0.35 : 0.35, gH / 2, 0]}>
        <boxGeometry args={[0.7, gH, gW]} />
        <meshStandardMaterial color="#d8b57b" transparent opacity={0.14} wireframe />
      </mesh>
    </group>
  );
}

function TokenPawn({ token }: { token: CaptainToken }) {
  const [wx, wz] = toWorld(token.x, token.y);
  const texture = useMemo(
    () =>
      token.label
        ? makeLabelTexture(
            token.label,
            token.color,
            token.kind === "away" ? "#ffffff" : "#041016",
          )
        : null,
    [token.label, token.color, token.kind],
  );
  useEffect(() => () => texture?.dispose(), [texture]);

  if (token.kind === "ball") {
    return (
      <group position={[wx, 0.28, wz]}>
        <mesh castShadow>
          <sphereGeometry args={[0.2, 20, 20]} />
          <meshStandardMaterial
            color="#f8fafc"
            emissive="#f2cc44"
            emissiveIntensity={0.45}
            roughness={0.25}
          />
        </mesh>
      </group>
    );
  }
  if (token.kind === "zone") {
    return (
      <mesh position={[wx, 0.02, wz]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[1.6, 1.0]} />
        <meshStandardMaterial color={token.color} transparent opacity={0.28} />
      </mesh>
    );
  }
  if (token.kind === "cone") {
    return (
      <mesh position={[wx, 0.22, wz]} castShadow>
        <coneGeometry args={[0.2, 0.44, 16]} />
        <meshStandardMaterial color={token.color} roughness={0.4} />
      </mesh>
    );
  }
  return (
    <group position={[wx, 0, wz]}>
      <mesh position={[0, 0.05, 0]} castShadow receiveShadow>
        <cylinderGeometry args={[0.42, 0.46, 0.1, 24]} />
        <meshStandardMaterial color={token.color} metalness={0.25} roughness={0.35} />
      </mesh>
      <mesh position={[0, 0.45, 0]} castShadow>
        <cylinderGeometry args={[0.22, 0.34, 0.72, 20]} />
        <meshStandardMaterial color={token.color} metalness={0.2} roughness={0.35} />
      </mesh>
      {texture && (
        <mesh position={[0, 0.86, 0]} rotation={[-Math.PI / 2, 0, 0]}>
          <circleGeometry args={[0.38, 24]} />
          <meshBasicMaterial map={texture} />
        </mesh>
      )}
    </group>
  );
}

function ArrowArc({ arrow }: { arrow: CaptainArrow }) {
  const geometry = useMemo(() => {
    const [x1, z1] = toWorld(arrow.x1, arrow.y1);
    const [x2, z2] = toWorld(arrow.x2, arrow.y2);
    const isArc = arrow.kind === "pass" || arrow.kind === "shot";
    const midY = arrow.kind === "shot" ? 1.4 : arrow.kind === "pass" ? 0.95 : 0.08;
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(x1, 0.12, z1),
      new THREE.Vector3((x1 + x2) / 2, isArc ? midY : 0.12, (z1 + z2) / 2),
      new THREE.Vector3(x2, arrow.kind === "shot" ? 0.55 : 0.12, z2),
    );
    return new THREE.TubeGeometry(curve, 24, arrow.kind === "shot" ? 0.07 : 0.05, 8, false);
  }, [arrow]);
  useEffect(() => () => geometry.dispose(), [geometry]);

  return (
    <mesh geometry={geometry}>
      <meshStandardMaterial
        color={arrow.color}
        emissive={arrow.color}
        emissiveIntensity={arrow.kind === "shot" ? 0.55 : 0.2}
        roughness={0.3}
      />
    </mesh>
  );
}

function CameraRig({ preset }: { preset: CameraPreset }) {
  const { camera } = useThree();
  const target = useRef(new THREE.Vector3(0, 12, 16));
  useEffect(() => {
    if (preset === "overhead") target.current.set(0, 19, 0.01);
    else if (preset === "goal") target.current.set(-14.5, 4.5, 0);
    else target.current.set(0, 11.5, 16);
  }, [preset]);
  useFrame(() => {
    camera.position.lerp(target.current, 0.08);
  });
  return null;
}

class WebGLErrorBoundary extends Component<
  { fallback: ReactNode; children: ReactNode },
  { hasError: boolean }
> {
  override state = { hasError: false };
  static getDerivedStateFromError() {
    return { hasError: true };
  }
  override render() {
    return this.state.hasError ? this.props.fallback : this.props.children;
  }
}

function ArenaScene({
  tokens,
  arrows,
  theme,
  preset,
}: {
  tokens: CaptainToken[];
  arrows: CaptainArrow[];
  theme: CourtTheme;
  preset: CameraPreset;
}) {
  const courtTex = useMemo(() => makeCourtTexture(theme), [theme]);
  useEffect(() => () => courtTex.dispose(), [courtTex]);

  return (
    <>
      <color attach="background" args={["#040a0e"]} />
      <ambientLight intensity={0.75} />
      <directionalLight position={[12, 20, 14]} intensity={1.3} castShadow />
      <directionalLight position={[-12, 10, -10]} intensity={0.45} color="#11d3d7" />

      <mesh rotation={[-Math.PI / 2, 0, 0]} receiveShadow>
        <planeGeometry args={[COURT_L, COURT_W]} />
        <meshStandardMaterial map={courtTex} roughness={0.62} metalness={0.08} />
      </mesh>
      {/* Subtle cyan arena rim */}
      <mesh position={[0, -0.08, 0]}>
        <boxGeometry args={[COURT_L + 0.6, 0.14, COURT_W + 0.6]} />
        <meshStandardMaterial color="#0b232d" emissive="#11d3d7" emissiveIntensity={0.08} />
      </mesh>

      <GoalFrame x={-COURT_L / 2 + 0.65} />
      <GoalFrame x={COURT_L / 2 - 0.65} />

      {arrows.map((a) => (
        <ArrowArc key={a.id} arrow={a} />
      ))}
      {tokens.map((t) => (
        <TokenPawn key={t.id} token={t} />
      ))}

      <CameraRig preset={preset} />
      <OrbitControls
        enableDamping
        maxPolarAngle={Math.PI / 2 - 0.08}
        minDistance={6}
        maxDistance={32}
      />
    </>
  );
}

export function CaptainBoard3D({
  tokens,
  arrows,
  theme,
}: {
  tokens: CaptainToken[];
  arrows: CaptainArrow[];
  theme: CourtTheme;
}) {
  const [preset, setPreset] = useState<CameraPreset>("broadcast");
  return (
    <div className={styles.canvas3dWrap}>
      <div className={styles.cameraBar}>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={preset === "broadcast"}
          onClick={() => setPreset("broadcast")}
        >
          Broadcast
        </button>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={preset === "overhead"}
          onClick={() => setPreset("overhead")}
        >
          Top
        </button>
        <button
          type="button"
          className={styles.toolChip}
          aria-pressed={preset === "goal"}
          onClick={() => setPreset("goal")}
        >
          Goal
        </button>
      </div>
      <WebGLErrorBoundary
        fallback={
          <div className={styles.fallback}>
            WebGL 3D is unavailable on this device. Switch back to 2D Board.
          </div>
        }
      >
        <Canvas
          shadows
          dpr={[1, 2]}
          camera={{ position: [0, 11.5, 16], fov: 42 }}
        >
          <ArenaScene
            tokens={tokens}
            arrows={arrows}
            theme={theme}
            preset={preset}
          />
        </Canvas>
      </WebGLErrorBoundary>
    </div>
  );
}
