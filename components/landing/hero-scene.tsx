"use client";

import { useMemo, useRef } from "react";
import { Canvas, useFrame, useThree } from "@react-three/fiber";
import * as THREE from "three";

/*
 * Concept A in real 3D: a curved film strip of video frames scrolls sideways, a glowing scanner line "cuts" it,
 * and vertical captioned clips pop out of the strip and fly toward the viewer.
 */

const FRAME_COUNT = 14;
const FRAME_W = 1.05;
const FRAME_GAP = 0.12;
const STRIP_SPEED = 0.35; // world units per second
const CLIP_CYCLE = 4.5; // seconds per clip flight
const CAPTIONS: [string, string][] = [
  ["WAIT FOR", "IT"],
  ["BEST", "MOMENT"],
  ["NO", "WAY"],
];
const CLIP_TARGET_X = [1.35, -1.25, 0.15];

function headingFont() {
  const fam = getComputedStyle(document.body).getPropertyValue("--font-space-grotesk").trim();
  return fam || "system-ui, sans-serif";
}

function canvasTexture(w: number, h: number, draw: (ctx: CanvasRenderingContext2D) => void) {
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  draw(canvas.getContext("2d")!);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function roundRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

function frameTexture(variant: number) {
  const stops = [
    ["#1b2a48", "#2a1d55"],
    ["#2a1d55", "#0b2a3d"],
    ["#22224f", "#123048"],
  ][variant];
  return canvasTexture(256, 192, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 256, 192);
    g.addColorStop(0, stops[0]);
    g.addColorStop(1, stops[1]);
    roundRect(ctx, 2, 2, 252, 188, 16);
    ctx.fillStyle = g;
    ctx.fill();
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 3;
    ctx.stroke();
    // a soft "subject" blob so frames read as video, not boxes
    const r = ctx.createRadialGradient(128, 90, 4, 128, 90, 80);
    r.addColorStop(0, "rgba(196,181,253,0.35)");
    r.addColorStop(1, "rgba(196,181,253,0)");
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, 256, 192);
  });
}

function clipTexture(lead: string, em: string, font: string) {
  return canvasTexture(360, 640, (ctx) => {
    roundRect(ctx, 3, 3, 354, 634, 48);
    ctx.save();
    ctx.clip();
    const g = ctx.createLinearGradient(0, 0, 360, 640);
    g.addColorStop(0, "#2a1d55");
    g.addColorStop(0.6, "#0f1a33");
    g.addColorStop(1, "#0b2a3d");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 360, 640);
    const r = ctx.createRadialGradient(180, 220, 10, 180, 220, 230);
    r.addColorStop(0, "rgba(139,92,246,0.55)");
    r.addColorStop(1, "rgba(139,92,246,0)");
    ctx.fillStyle = r;
    ctx.fillRect(0, 0, 360, 640);
    ctx.restore();
    roundRect(ctx, 3, 3, 354, 634, 48);
    ctx.strokeStyle = "rgba(255,255,255,0.28)";
    ctx.lineWidth = 4;
    ctx.stroke();
    // caption: white lead word(s) + lavender highlight, like Clipvella's karaoke captions
    ctx.font = `700 50px ${font}`;
    ctx.textAlign = "left";
    ctx.textBaseline = "alphabetic";
    ctx.shadowColor = "rgba(0,0,0,0.8)";
    ctx.shadowBlur = 8;
    const text = `${lead} `;
    const wLead = ctx.measureText(text).width;
    const wEm = ctx.measureText(em).width;
    const x0 = (360 - wLead - wEm) / 2;
    ctx.fillStyle = "#ffffff";
    ctx.fillText(text, x0, 540);
    ctx.fillStyle = "#c4b5fd";
    ctx.fillText(em, x0 + wLead, 540);
    ctx.shadowBlur = 0;
    // progress bar
    roundRect(ctx, 30, 590, 300, 8, 4);
    ctx.fillStyle = "rgba(255,255,255,0.15)";
    ctx.fill();
    const pg = ctx.createLinearGradient(30, 0, 330, 0);
    pg.addColorStop(0, "#8b5cf6");
    pg.addColorStop(1, "#38bdf8");
    roundRect(ctx, 30, 590, 160, 8, 4);
    ctx.fillStyle = pg;
    ctx.fill();
  });
}

function glowTexture() {
  return canvasTexture(64, 256, (ctx) => {
    const g = ctx.createLinearGradient(0, 0, 64, 0);
    g.addColorStop(0, "rgba(56,189,248,0)");
    g.addColorStop(0.5, "rgba(56,189,248,1)");
    g.addColorStop(1, "rgba(56,189,248,0)");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, 64, 256);
    const fade = ctx.createLinearGradient(0, 0, 0, 256);
    fade.addColorStop(0, "rgba(0,0,0,0)");
    fade.addColorStop(0.2, "rgba(0,0,0,1)");
    fade.addColorStop(0.8, "rgba(0,0,0,1)");
    fade.addColorStop(1, "rgba(0,0,0,0)");
    ctx.globalCompositeOperation = "destination-in";
    ctx.fillStyle = fade;
    ctx.fillRect(0, 0, 64, 256);
  });
}

/** Where on the curved strip a frame at horizontal position x sits. */
function stripZ(x: number) {
  return -0.06 * x * x - 0.4;
}

function FilmStrip() {
  const textures = useMemo(() => [0, 1, 2].map(frameTexture), []);
  const refs = useRef<(THREE.Mesh | null)[]>([]);
  const offset = useRef(0);

  useFrame((_, dt) => {
    offset.current = (offset.current + Math.min(dt, 0.05) * STRIP_SPEED) % (FRAME_W + FRAME_GAP);
    refs.current.forEach((m, i) => {
      if (!m) return;
      const x = (i - FRAME_COUNT / 2) * (FRAME_W + FRAME_GAP) - offset.current + (FRAME_W + FRAME_GAP) / 2;
      m.position.set(x, 0.55, stripZ(x));
      m.rotation.y = Math.atan(0.12 * x);
    });
  });

  return (
    <group>
      {Array.from({ length: FRAME_COUNT }, (_, i) => (
        <mesh key={i} ref={(m) => void (refs.current[i] = m)}>
          <planeGeometry args={[FRAME_W, FRAME_W * 0.75]} />
          <meshStandardMaterial
            map={textures[i % 3]}
            emissive="#ffffff"
            emissiveMap={textures[i % 3]}
            emissiveIntensity={0.3}
            transparent
            roughness={0.4}
            metalness={0.2}
          />
        </mesh>
      ))}
    </group>
  );
}

function Scanner() {
  const glow = useMemo(() => glowTexture(), []);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    if (mat.current) mat.current.opacity = 0.65 + 0.35 * Math.sin(clock.elapsedTime * 4.2);
  });
  return (
    <group position={[0, 0.55, stripZ(0) + 0.15]}>
      <mesh>
        <planeGeometry args={[0.035, 2.1]} />
        <meshBasicMaterial color="#e0f2fe" toneMapped={false} />
      </mesh>
      <mesh>
        <planeGeometry args={[0.5, 2.6]} />
        <meshBasicMaterial ref={mat} map={glow} transparent blending={THREE.AdditiveBlending} depthWrite={false} toneMapped={false} />
      </mesh>
    </group>
  );
}

function Clip({ index, texture }: { index: number; texture: THREE.Texture }) {
  const mesh = useRef<THREE.Mesh>(null);
  const mat = useRef<THREE.MeshBasicMaterial>(null);
  useFrame(({ clock }) => {
    const m = mesh.current;
    if (!m || !mat.current) return;
    const t = ((clock.elapsedTime + index * (CLIP_CYCLE / 3)) % CLIP_CYCLE) / CLIP_CYCLE;
    const e = 1 - Math.pow(1 - t, 3);
    m.position.set(CLIP_TARGET_X[index] * e, 0.55 - 0.75 * e, stripZ(0) + 0.05 + 1.7 * e);
    m.scale.setScalar(0.45 + 0.55 * e);
    m.rotation.y = -0.45 * e;
    m.rotation.x = 0.08 * e;
    mat.current.opacity = t < 0.12 ? t / 0.12 : t > 0.78 ? Math.max(0, (1 - t) / 0.22) : 1;
  });
  return (
    <mesh ref={mesh}>
      <planeGeometry args={[0.9, 1.6]} />
      <meshBasicMaterial ref={mat} map={texture} transparent depthWrite={false} toneMapped={false} />
    </mesh>
  );
}

function World() {
  const group = useRef<THREE.Group>(null);
  const { viewport } = useThree();
  const clipTextures = useMemo(() => {
    const font = headingFont();
    return CAPTIONS.map(([lead, em]) => clipTexture(lead, em, font));
  }, []);
  // Wide screens: scene sits to the right of the copy. Phones: centred lower, behind the copy.
  const wide = viewport.aspect > 1.1;
  const baseX = wide ? viewport.width * 0.2 : 0;
  const baseY = wide ? 0.1 : -viewport.height * 0.25;
  const scale = wide ? 0.78 : Math.min(0.8, viewport.width / 4);

  useFrame(({ pointer }, dt) => {
    const g = group.current;
    if (!g) return;
    const k = Math.min(1, dt * 3);
    g.rotation.y += (-0.38 + pointer.x * 0.12 - g.rotation.y) * k;
    g.rotation.x += (0.2 - pointer.y * 0.08 - g.rotation.x) * k;
  });

  return (
    <group ref={group} position={[baseX, baseY, 0]} scale={scale} rotation={[0.2, -0.38, 0]}>
      <FilmStrip />
      <Scanner />
      {clipTextures.map((tex, i) => (
        <Clip key={i} index={i} texture={tex} />
      ))}
    </group>
  );
}

export default function HeroScene({ active }: { active: boolean }) {
  return (
    <Canvas
      aria-hidden
      dpr={[1, 1.5]}
      frameloop={active ? "always" : "never"}
      camera={{ position: [0, 0, 6], fov: 40 }}
      gl={{ antialias: true, alpha: true, powerPreference: "high-performance" }}
      style={{ position: "absolute", inset: 0, opacity: 0, transition: "opacity 900ms ease-out" }}
      onCreated={({ gl }) => {
        // fade in once WebGL is ready instead of popping in
        requestAnimationFrame(() => (gl.domElement.parentElement!.parentElement!.style.opacity = "1"));
      }}
    >
      <ambientLight intensity={0.5} />
      <pointLight position={[-3, 2, 3]} color="#8b5cf6" intensity={18} />
      <pointLight position={[3, -1, 3]} color="#38bdf8" intensity={10} />
      <World />
    </Canvas>
  );
}
