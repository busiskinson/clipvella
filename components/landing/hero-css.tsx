/** CSS-3D hero for devices without WebGL or with little power. `still` = no motion (reduced-motion users). */

const CLIPS = [
  { cls: "hc-p1", lead: "WAIT FOR", em: "IT" },
  { cls: "hc-p2", lead: "BEST", em: "MOMENT" },
  { cls: "hc-p3", lead: "NO", em: "WAY" },
];

export function HeroCss({ still = false }: { still?: boolean }) {
  return (
    <div className={`hc-stage${still ? " hc-still" : ""}`} aria-hidden>
      {/* React 19 hoists this into <head> once, however many times the component renders */}
      <style href="clipvella-hero-css" precedence="default">
        {CSS}
      </style>
      <div className="hc-world">
        <div className="hc-strip">
          {Array.from({ length: 12 }, (_, i) => (
            <div key={i} />
          ))}
        </div>
        <div className="hc-laser" />
        {CLIPS.map((c) => (
          <div key={c.em} className={`hc-phone ${c.cls}`}>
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

/* Concept A from the approved mockup: a film strip rolls past, a scanner line cuts it, captioned clips fly out. */
const CSS = `
.hc-stage {
  position: absolute;
  inset: 0;
  perspective: 900px;
  overflow: hidden;
  pointer-events: none;
}
.hc-world {
  position: absolute;
  top: 18%;
  right: -6%;
  width: min(760px, 100%);
  height: 520px;
  transform-style: preserve-3d;
  transform: rotateX(18deg) rotateY(-22deg);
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
  border-radius: 9px;
  background: linear-gradient(135deg, #1b2a48, #2a1d55);
  border: 1px solid rgb(255 255 255 / 0.1);
}
.hc-strip > div:nth-child(3n) {
  background: linear-gradient(135deg, #2a1d55, #0b2a3d);
}
@keyframes slide {
  to {
    transform: translateZ(-180px) translateX(-459px);
  }
}
.hc-laser {
  position: absolute;
  top: 70px;
  left: 50%;
  width: 3px;
  height: 220px;
  background: linear-gradient(#38bdf8, transparent);
  box-shadow: 0 0 24px 4px #38bdf8;
  transform: translateZ(-150px);
  animation: hc-pulse 1.5s ease-in-out infinite;
}
@keyframes pulse {
  50% {
    opacity: 0.35;
  }
}
.hc-phone {
  position: absolute;
  top: 130px;
  left: 46%;
  width: 138px;
  height: 246px;
  border-radius: 22px;
  border: 1px solid rgb(255 255 255 / 0.18);
  background: linear-gradient(160deg, #2a1d55, #0f1a33 60%, #0b2a3d);
  box-shadow:
    0 30px 60px -15px rgb(0 0 0 / 0.7),
    inset 0 1px 0 rgb(255 255 255 / 0.18);
  overflow: hidden;
  opacity: 0;
  animation: hc-popout 4.5s cubic-bezier(0.2, 0.7, 0.2, 1) infinite;
}
.hc-phone::before {
  content: "";
  position: absolute;
  inset: 0;
  background: radial-gradient(70% 45% at 50% 35%, rgb(139 92 246 / 0.45), transparent 70%);
}
.hc-p1 {
  background: url(/showcase/clip-1.jpg) center / cover;
}
.hc-p3 {
  background: url(/showcase/clip-2.jpg) center / cover;
}
.hc-p2 {
  background: linear-gradient(180deg, #1e0b3d, #7c1d6f 45%, #f97316 62%, #120a24 63%, #0a0614);
  --dx: -220px;
  animation-delay: 1.5s;
}
.hc-p3 {
  --dx: 20px;
  animation-delay: 3s;
}
@keyframes popout {
  0% {
    transform: translate3d(0, 0, -180px) rotateY(0) scale(0.5);
    opacity: 0;
  }
  15% {
    opacity: 1;
  }
  100% {
    transform: translate3d(var(--dx, 180px), 45px, 240px) rotateY(-25deg) scale(1);
    opacity: 0;
  }
}
.hc-cap {
  position: absolute;
  left: 10px;
  right: 10px;
  bottom: 38px;
  font-family: var(--font-space-grotesk), sans-serif;
  font-weight: 700;
  font-size: 15px;
  text-align: center;
  color: #fff;
  text-shadow: 0 1px 4px #000;
}
.hc-cap em {
  color: #c4b5fd;
  font-style: normal;
}
.hc-bar {
  position: absolute;
  left: 14px;
  right: 14px;
  bottom: 18px;
  height: 4px;
  border-radius: 4px;
  background: rgb(255 255 255 / 0.15);
}
.hc-bar i {
  display: block;
  height: 100%;
  width: 40%;
  border-radius: 4px;
  background: linear-gradient(90deg, #8b5cf6, #38bdf8);
  animation: hc-play 3s linear infinite;
}
@keyframes play {
  from {
    width: 0;
  }
  to {
    width: 100%;
  }
}

/* Still version (reduced motion): no animation, clips fanned out in front of the strip. */
.hc-still * ,
.hc-still .hc-phone {
  animation: none !important;
}
.hc-still .hc-phone {
  opacity: 1;
}
.hc-still .hc-p1 {
  transform: translate3d(150px, 30px, 120px) rotateY(-18deg);
}
.hc-still .hc-p2 {
  transform: translate3d(-170px, 30px, 120px) rotateY(-18deg);
}
.hc-still .hc-p3 {
  transform: translate3d(-10px, 50px, 200px) rotateY(-18deg);
}

@media (max-width: 767px) {
  .hc-world {
    top: auto;
    bottom: 40px;
    right: -30%;
    transform: rotateX(18deg) rotateY(-22deg) scale(0.62);
    transform-origin: bottom right;
  }
}
`;
