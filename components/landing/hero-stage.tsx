"use client";

import { Component, type ReactNode, useEffect, useRef, useState, useSyncExternalStore } from "react";
import dynamic from "next/dynamic";
import { detectHeroEnv, heroMode, type HeroMode } from "@/lib/landing/hero-mode";
import { HeroCss } from "./hero-css";

const HeroScene = dynamic(() => import("./hero-scene"), { ssr: false, loading: () => null });

const MODES: HeroMode[] = ["webgl", "css", "static"];
let cached: HeroMode | null = null;

/** The device's hero, decided once in the browser. `?hero=css|static|webgl` forces one (for testing). */
function clientMode(): HeroMode {
  if (cached) return cached;
  const forced = new URLSearchParams(window.location.search).get("hero") as HeroMode | null;
  cached = forced && MODES.includes(forced) ? forced : heroMode(detectHeroEnv());
  return cached;
}

const noSubscribe = () => () => undefined;

class SceneBoundary extends Component<{ children: ReactNode; fallback: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? this.props.fallback : this.props.children;
  }
}

/** Full-bleed animated background for the hero: WebGL scene, CSS-3D version, or a still one. */
export function HeroStage() {
  const mode = useSyncExternalStore(noSubscribe, clientMode, () => null);
  const box = useRef<HTMLDivElement>(null);
  const [onScreen, setOnScreen] = useState(true);
  const [visible, setVisible] = useState(true);

  useEffect(() => {
    const el = box.current;
    if (!el) return;
    const io = new IntersectionObserver(([e]) => setOnScreen(e.isIntersecting));
    io.observe(el);
    const onVis = () => setVisible(!document.hidden);
    document.addEventListener("visibilitychange", onVis);
    return () => {
      io.disconnect();
      document.removeEventListener("visibilitychange", onVis);
    };
  }, []);

  return (
    <div ref={box} className="pointer-events-none absolute inset-0 -z-10" aria-hidden>
      {/* soft brand glow behind everything (also the server-rendered look) */}
      <div className="absolute inset-0 bg-[radial-gradient(60%_50%_at_75%_35%,rgb(124_58_237/0.22),transparent_70%),radial-gradient(40%_40%_at_60%_70%,rgb(56_189_248/0.12),transparent_70%)]" />
      {mode === "webgl" && (
        <SceneBoundary fallback={<HeroCss />}>
          <HeroScene active={onScreen && visible} />
        </SceneBoundary>
      )}
      {mode === "css" && <HeroCss />}
      {mode === "static" && <HeroCss still />}
      {/* keeps the copy readable over the scene */}
      {/* phones: copy on top, scene below it; wide screens: copy on the left, scene on the right */}
      <div className="absolute inset-0 bg-[linear-gradient(to_bottom,color-mix(in_oklab,var(--background)_60%,transparent)_0%,color-mix(in_oklab,var(--background)_60%,transparent)_45%,transparent_62%,transparent_88%,var(--background))] lg:bg-[linear-gradient(to_right,var(--background)_0%,color-mix(in_oklab,var(--background)_70%,transparent)_38%,transparent_65%),linear-gradient(to_bottom,transparent_70%,var(--background))]" />
    </div>
  );
}
