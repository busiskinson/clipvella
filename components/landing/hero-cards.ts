import * as THREE from "three";

/*
 * Phone-card pictures for the 3D hero. Two kinds:
 *  - "frame": a real frame from a clip Clipvella made (public/showcase, NASA public-domain source).
 *  - "game": an original, code-drawn gaming-stream look (no game footage, logos or real people).
 */

export type HeroCard =
  | { kind: "frame"; image: string }
  | { kind: "game"; scene: "city" | "race" | "hud"; caption: [string, string] };

export const HERO_CARDS: HeroCard[] = [
  { kind: "frame", image: "/showcase/clip-1.jpg" },
  { kind: "game", scene: "city", caption: ["CLIP", "THAT!"] },
  { kind: "frame", image: "/showcase/clip-2.jpg" },
  { kind: "game", scene: "race", caption: ["NO", "WAY"] },
  { kind: "frame", image: "/showcase/clip-3.jpg" },
  { kind: "game", scene: "hud", caption: ["CLUTCH", "!"] },
];

const W = 360;
const H = 640;
const R = 48;

function rr(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.roundRect(x, y, w, h, r);
}

/** Rounded phone frame, shared overlays (bottom shade, progress bar, border) around a painted picture. */
function phone(ctx: CanvasRenderingContext2D, paint: () => void) {
  ctx.clearRect(0, 0, W, H);
  rr(ctx, 3, 3, W - 6, H - 6, R);
  ctx.save();
  ctx.clip();
  ctx.fillStyle = "#0f1a33";
  ctx.fillRect(0, 0, W, H);
  paint();
  const shade = ctx.createLinearGradient(0, H * 0.6, 0, H);
  shade.addColorStop(0, "rgba(0,0,0,0)");
  shade.addColorStop(1, "rgba(0,0,0,0.7)");
  ctx.fillStyle = shade;
  ctx.fillRect(0, 0, W, H);
  ctx.restore();
  rr(ctx, 30, 600, 300, 8, 4);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fill();
  const pg = ctx.createLinearGradient(30, 0, 330, 0);
  pg.addColorStop(0, "#8b5cf6");
  pg.addColorStop(1, "#38bdf8");
  rr(ctx, 30, 600, 160, 8, 4);
  ctx.fillStyle = pg;
  ctx.fill();
  rr(ctx, 3, 3, W - 6, H - 6, R);
  ctx.strokeStyle = "rgba(255,255,255,0.28)";
  ctx.lineWidth = 4;
  ctx.stroke();
}

function caption(ctx: CanvasRenderingContext2D, [lead, em]: [string, string], font: string) {
  ctx.font = `700 54px ${font}`;
  ctx.textBaseline = "alphabetic";
  ctx.shadowColor = "rgba(0,0,0,0.9)";
  ctx.shadowBlur = 10;
  const text = `${lead} `;
  const wl = ctx.measureText(text).width;
  const x0 = (W - wl - ctx.measureText(em).width) / 2;
  ctx.lineWidth = 8;
  ctx.strokeStyle = "rgba(0,0,0,0.85)";
  ctx.strokeText(text, x0, 555);
  ctx.strokeText(em, x0 + wl, 555);
  ctx.fillStyle = "#ffffff";
  ctx.fillText(text, x0, 555);
  ctx.fillStyle = "#c4b5fd";
  ctx.fillText(em, x0 + wl, 555);
  ctx.shadowBlur = 0;
}

function liveBadge(ctx: CanvasRenderingContext2D, font: string) {
  rr(ctx, 26, 30, 84, 34, 8);
  ctx.fillStyle = "#ef4444";
  ctx.fill();
  ctx.fillStyle = "#fff";
  ctx.font = `700 20px ${font}`;
  ctx.fillText("LIVE", 44, 54);
}

function chat(ctx: CanvasRenderingContext2D, lines: string[], font: string) {
  ctx.font = `600 18px ${font}`;
  lines.forEach((line, i) => {
    const y = 380 + i * 40;
    const w = ctx.measureText(line).width + 24;
    rr(ctx, 22, y, w, 30, 15);
    ctx.fillStyle = "rgba(10,10,20,0.6)";
    ctx.fill();
    ctx.fillStyle = i % 2 ? "#7dd3fc" : "#e9d5ff";
    ctx.fillText(line, 34, y + 21);
  });
}

function paintCity(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, "#1e0b3d");
  sky.addColorStop(0.45, "#7c1d6f");
  sky.addColorStop(0.62, "#f97316");
  sky.addColorStop(0.63, "#120a24");
  sky.addColorStop(1, "#0a0614");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);
  ctx.fillStyle = "rgba(253,186,116,0.9)";
  ctx.beginPath();
  ctx.arc(W / 2, 395, 70, Math.PI, 0);
  ctx.fill();
  // skyline with lit windows (deterministic pattern)
  const towers = [
    [0, 250, 60], [55, 300, 50], [100, 220, 55], [150, 280, 45], [190, 190, 60], [245, 260, 50], [290, 230, 70],
  ];
  for (const [x, top, w] of towers) {
    ctx.fillStyle = "#140b28";
    ctx.fillRect(x, top, w, 405 - top);
    for (let y = top + 12; y < 395; y += 18)
      for (let wx = x + 8; wx < x + w - 8; wx += 14)
        if ((wx * 7 + y * 3) % 5 < 2) {
          ctx.fillStyle = (wx + y) % 3 ? "#f0abfc" : "#67e8f9";
          ctx.fillRect(wx, y, 6, 8);
        }
  }
  // road
  ctx.strokeStyle = "rgba(244,114,182,0.7)";
  ctx.lineWidth = 3;
  for (let i = -6; i <= 6; i++) {
    ctx.beginPath();
    ctx.moveTo(W / 2, 405);
    ctx.lineTo(W / 2 + i * 90, H);
    ctx.stroke();
  }
}

function paintRace(ctx: CanvasRenderingContext2D) {
  const sky = ctx.createLinearGradient(0, 0, 0, 300);
  sky.addColorStop(0, "#0c1445");
  sky.addColorStop(1, "#2563eb");
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, 300);
  ctx.fillStyle = "#1f2937";
  ctx.beginPath();
  ctx.moveTo(W / 2 - 20, 280);
  ctx.lineTo(W / 2 + 20, 280);
  ctx.lineTo(W + 120, H);
  ctx.lineTo(-120, H);
  ctx.fill();
  ctx.fillStyle = "#0b3b2e";
  ctx.fillRect(0, 280, W, 2);
  ctx.fillStyle = "#facc15";
  for (let i = 0; i < 6; i++) {
    const t = i / 6;
    const y = 290 + t * t * 360;
    ctx.fillRect(W / 2 - 2 - t * 6, y, 4 + t * 12, 8 + t * 30);
  }
  // speed lines
  ctx.strokeStyle = "rgba(255,255,255,0.35)";
  ctx.lineWidth = 2;
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    ctx.beginPath();
    ctx.moveTo(W / 2 + Math.cos(a) * 120, 300 + Math.sin(a) * 120);
    ctx.lineTo(W / 2 + Math.cos(a) * 260, 300 + Math.sin(a) * 260);
    ctx.stroke();
  }
  // a simple sports car from behind
  ctx.fillStyle = "#a855f7";
  rr(ctx, 110, 430, 140, 60, 18);
  ctx.fill();
  ctx.fillStyle = "#1e1b4b";
  rr(ctx, 130, 405, 100, 40, 14);
  ctx.fill();
  ctx.fillStyle = "#f43f5e";
  ctx.fillRect(118, 450, 30, 10);
  ctx.fillRect(212, 450, 30, 10);
  ctx.fillStyle = "#0a0a0a";
  ctx.fillRect(112, 488, 34, 18);
  ctx.fillRect(214, 488, 34, 18);
}

function paintHud(ctx: CanvasRenderingContext2D) {
  const bg = ctx.createRadialGradient(W / 2, 260, 20, W / 2, 260, 420);
  bg.addColorStop(0, "#164e63");
  bg.addColorStop(1, "#020617");
  ctx.fillStyle = bg;
  ctx.fillRect(0, 0, W, H);
  ctx.strokeStyle = "rgba(56,189,248,0.25)";
  ctx.lineWidth = 1;
  for (let x = 0; x < W; x += 30) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.lineTo(x, H);
    ctx.stroke();
  }
  // crosshair
  ctx.strokeStyle = "#a3e635";
  ctx.lineWidth = 4;
  ctx.beginPath();
  ctx.arc(W / 2, 260, 36, 0, Math.PI * 2);
  ctx.stroke();
  for (const [dx, dy] of [[0, -1], [0, 1], [-1, 0], [1, 0]]) {
    ctx.beginPath();
    ctx.moveTo(W / 2 + dx * 46, 260 + dy * 46);
    ctx.lineTo(W / 2 + dx * 70, 260 + dy * 70);
    ctx.stroke();
  }
  // minimap
  ctx.fillStyle = "rgba(2,6,23,0.7)";
  ctx.beginPath();
  ctx.arc(W - 70, 100, 44, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = "#38bdf8";
  ctx.lineWidth = 3;
  ctx.stroke();
  ctx.fillStyle = "#f472b6";
  ctx.beginPath();
  ctx.arc(W - 60, 92, 6, 0, Math.PI * 2);
  ctx.fill();
  // health / shield bars
  rr(ctx, 24, 330, 150, 12, 6);
  ctx.fillStyle = "rgba(255,255,255,0.2)";
  ctx.fill();
  rr(ctx, 24, 330, 120, 12, 6);
  ctx.fillStyle = "#22c55e";
  ctx.fill();
  rr(ctx, 24, 350, 90, 12, 6);
  ctx.fillStyle = "#38bdf8";
  ctx.fill();
}

const SCENES = { city: paintCity, race: paintRace, hud: paintHud };
const CHAT = {
  city: ["clip that", "W stream"],
  race: ["NO WAY", "how?? lol"],
  hud: ["insane aim", "clip it!"],
};

/** Builds a texture for one card. Frame cards draw a placeholder first and update when the image loads. */
export function cardTexture(card: HeroCard, font: string): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext("2d")!;
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;

  if (card.kind === "game") {
    phone(ctx, () => {
      SCENES[card.scene](ctx);
      liveBadge(ctx, font);
      chat(ctx, CHAT[card.scene], font);
      caption(ctx, card.caption, font);
    });
    return tex;
  }

  phone(ctx, () => undefined);
  const img = new Image();
  img.onload = () => {
    phone(ctx, () => {
      const s = Math.max(W / img.width, H / img.height);
      ctx.drawImage(img, (W - img.width * s) / 2, (H - img.height * s) / 2, img.width * s, img.height * s);
    });
    tex.needsUpdate = true;
  };
  img.src = card.image;
  return tex;
}
