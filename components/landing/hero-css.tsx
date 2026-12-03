/**
 * CSS-3D hero (concept A) for devices without WebGL or with little power, and a still version for reduced motion.
 * A neon grid floor, a film strip rolling past, a scanner line cutting it, and vertical clips flying out:
 * real Clipvella clip frames plus original stream-style cards.
 */

type Card =
  | { kind: "frame"; image: string; lead: string; em: string }
  | { kind: "game"; scene: "city" | "race"; lead: string; em: string };

const CARDS: Card[] = [
  { kind: "frame", image: "/showcase/clip-1.jpg", lead: "WAIT FOR", em: "IT" },
  { kind: "game", scene: "city", lead: "CLIP", em: "THAT!" },
  { kind: "frame", image: "/showcase/clip-2.jpg", lead: "BEST", em: "MOMENT" },
  { kind: "game", scene: "race", lead: "NO", em: "WAY" },
  { kind: "frame", image: "/showcase/clip-3.jpg", lead: "THE", em: "STORY" },
];

export function HeroCss({ still = false }: { still?: boolean }) {
  return (
    <div className={`hc-stage${still ? " hc-still" : ""}`} aria-hidden>
      {/* React 19 hoists this into <head> once, however many times the component renders */}
      <style href="clipvella-hero-css" precedence="default">
        {CSS}
      </style>
      <div className="hc-floor" />
      <div className="hc-orb" />
      <div className="hc-world">
        <div className="hc-strip">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} />
          ))}
        </div>
        <div className="hc-laser" />
        {CARDS.map((c, i) => (
          <div
            key={i}
            className={`hc-phone hc-p${i + 1} ${c.kind === "game" ? `hc-${c.scene}` : ""}`}
            style={c.kind === "frame" ? { backgroundImage: `url(${c.image})` } : undefined}
          >
            {c.kind === "game" && <span className="hc-live">LIVE</span>}
            <div className="hc-cap">
              {c.lead} <em>{c.em}</em>
            </div>
            <div className="hc-bar">
              <i />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

const CSS = `
.hc-stage {
  position: absolute;
  inset: 0;
  perspective: 900px;
  overflow: hidden;
  pointer-events: none;
}

/* neon perspective grid floor */
.hc-floor {
  position: absolute;
  left: -50%;
  right: -50%;
  bottom: -10%;
  height: 70%;
  transform: rotateX(72deg);
  transform-origin: bottom center;
  background-image:
    linear-gradient(rgb(139 92 246 / 0.35) 1px, transparent 1px),
    linear-gradient(90deg, rgb(56 189 248 / 0.25) 1px, transparent 1px);
  background-size: 64px 64px;
  mask-image: linear-gradient(to top, black 10%, transparent 85%);
  animation: hc-floor 3s linear infinite;
}
@keyframes hc-floor {
  to {
    background-position: 0 64px, 0 0;
  }
}
.hc-orb {
  position: absolute;
  top: 8%;
  right: 8%;
  width: 520px;
  height: 520px;
  border-radius: 50%;
  background: radial-gradient(circle at 40% 40%, rgb(139 92 246 / 0.45), rgb(56 189 248 / 0.12) 45%, transparent 70%);
  filter: blur(20px);
  animation: hc-breathe 6s ease-in-out infinite;
}
@keyframes hc-breathe {
  50% {
    transform: scale(1.08);
    opacity: 0.8;
  }
}

.hc-world {
  position: absolute;
  top: 16%;
  right: -4%;
  width: min(780px, 100%);
  height: 560px;
  transform-style: preserve-3d;
  transform: rotateX(16deg) rotateY(-22deg);
}
.hc-strip {
  position: absolute;
  top: 120px;
  left: -40%;
  width: 180%;
  height: 112px;
  display: flex;
  gap: 9px;
  transform: translateZ(-180px);
  animation: hc-slide 9s linear infinite;
}
.hc-strip > div {
  flex: 0 0 144px;
  height: 100%;
  border-radius: 10px;
  background:
    radial-gradient(60% 60% at 50% 45%, rgb(196 181 253 / 0.25), transparent 70%),
    linear-gradient(135deg, #1b2a48, #2a1d55);
  border: 1px solid rgb(255 255 255 / 0.12);
  box-shadow: 0 0 30px -10px rgb(139 92 246 / 0.6);
}
.hc-strip > div:nth-child(3n) {
  background:
    radial-gradient(60% 60% at 50% 45%, rgb(125 211 252 / 0.25), transparent 70%),
    linear-gradient(135deg, #2a1d55, #0b2a3d);
}
@keyframes hc-slide {
  to {
    transform: translateZ(-180px) translateX(-459px);
  }
}
.hc-laser {
  position: absolute;
  top: 60px;
  left: 50%;
  width: 3px;
  height: 240px;
  border-radius: 3px;
  background: linear-gradient(transparent, #e0f2fe 20%, #38bdf8 60%, transparent);
  box-shadow: 0 0 24px 5px #38bdf8, 0 0 60px 10px rgb(56 189 248 / 0.4);
  transform: translateZ(-150px);
  animation: hc-pulse 1.5s ease-in-out infinite;
}
@keyframes hc-pulse {
  50% {
    opacity: 0.45;
  }
}

.hc-phone {
  position: absolute;
  top: 130px;
  left: 46%;
  width: 150px;
  height: 267px;
  border-radius: 24px;
  border: 1px solid rgb(255 255 255 / 0.22);
  background: linear-gradient(160deg, #2a1d55, #0f1a33 60%, #0b2a3d) center / cover;
  box-shadow:
    0 30px 70px -15px rgb(0 0 0 / 0.75),
    0 0 40px -12px rgb(139 92 246 / 0.7),
    inset 0 1px 0 rgb(255 255 255 / 0.25);
  overflow: hidden;
  opacity: 0;
  animation: hc-popout 7.5s cubic-bezier(0.2, 0.7, 0.2, 1) infinite;
}
.hc-phone::after {
  content: "";
  position: absolute;
  inset: 0;
  background: linear-gradient(to bottom, transparent 55%, rgb(0 0 0 / 0.75));
}
.hc-city {
  background:
    linear-gradient(to top, #120a24 0 37%, transparent 37%),
    repeating-linear-gradient(90deg, #140b28 0 22px, transparent 22px 30px) bottom 37% left 0 / 100% 30% no-repeat,
    linear-gradient(180deg, #1e0b3d, #7c1d6f 50%, #f97316 63%, #120a24 63%);
}
.hc-race {
  background:
    conic-gradient(from 160deg at 50% 38%, transparent 0 20deg, #1f2937 20deg 40deg, transparent 40deg) ,
    linear-gradient(180deg, #0c1445, #2563eb 38%, #0b3b2e 38%, #052e16);
}
.hc-live {
  position: absolute;
  z-index: 1;
  top: 12px;
  left: 12px;
  padding: 2px 8px;
  border-radius: 6px;
  background: #ef4444;
  color: #fff;
  font: 700 10px/1.6 var(--font-space-grotesk), sans-serif;
  letter-spacing: 0.08em;
}
.hc-p1 { --dx: 200px; --dy: 40px; animation-delay: 0s; }
.hc-p2 { --dx: -230px; --dy: 70px; animation-delay: 1.5s; }
.hc-p3 { --dx: 30px; --dy: 110px; animation-delay: 3s; }
.hc-p4 { --dx: 300px; --dy: 120px; animation-delay: 4.5s; }
.hc-p5 { --dx: -120px; --dy: 20px; animation-delay: 6s; }
@keyframes hc-popout {
  0% {
    transform: translate3d(0, 0, -180px) rotateY(0) scale(0.45);
    opacity: 0;
  }
  10% {
    opacity: 1;
  }
  70% {
    opacity: 1;
  }
  100% {
    transform: translate3d(var(--dx), var(--dy), 260px) rotateY(-24deg) rotateZ(-3deg) scale(1);
    opacity: 0;
  }
}
.hc-cap {
  position: absolute;
  z-index: 1;
  left: 10px;
  right: 10px;
  bottom: 38px;
  font-family: var(--font-space-grotesk), sans-serif;
  font-weight: 700;
  font-size: 16px;
  text-align: center;
  color: #fff;
  text-shadow: 0 2px 6px #000;
}
.hc-cap em {
  color: #c4b5fd;
  font-style: normal;
}
.hc-bar {
  position: absolute;
  z-index: 1;
  left: 14px;
  right: 14px;
  bottom: 18px;
  height: 4px;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.2);
}
.hc-bar i {
  display: block;
  height: 100%;
  width: 40%;
  border-radius: 4px;
  background: linear-gradient(90deg, #8b5cf6, #38bdf8);
  animation: hc-play 3s linear infinite;
}
@keyframes hc-play {
  from { width: 0; }
  to { width: 100%; }
}

/* Still version (reduced motion): no animation, clips fanned out in front of the strip. */
.hc-still *,
.hc-still .hc-phone,
.hc-still .hc-floor,
.hc-still .hc-orb {
  animation: none !important;
}
.hc-still .hc-phone { opacity: 1; }
.hc-still .hc-p1 { transform: translate3d(170px, 30px, 120px) rotateY(-18deg); }
.hc-still .hc-p2 { transform: translate3d(-180px, 40px, 100px) rotateY(-18deg); }
.hc-still .hc-p3 { transform: translate3d(-5px, 60px, 200px) rotateY(-18deg); }
.hc-still .hc-p4,
.hc-still .hc-p5 { display: none; }

@media (max-width: 1023px) {
  .hc-world {
    top: auto;
    bottom: -150px;
    right: -25%;
    transform: rotateX(16deg) rotateY(-22deg) scale(0.6);
    transform-origin: bottom right;
  }
  .hc-orb {
    top: auto;
    bottom: 0;
    width: 360px;
    height: 360px;
  }
}
`;
