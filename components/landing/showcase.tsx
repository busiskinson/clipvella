"use client";

import { useEffect, useRef, useState } from "react";
import { Pause, Play } from "lucide-react";
import { SHOWCASE, SHOWCASE_CREDIT, type ShowcaseClip } from "@/lib/landing/content";

/** Real Clipvella output. Muted loops that play only while on screen (and not under reduced motion). */
export function Showcase() {
  return (
    <section id="showcase" aria-labelledby="showcase-title" className="scroll-mt-8 mx-auto max-w-6xl px-5 py-20 sm:px-8 sm:py-28">
      <h2 id="showcase-title" className="font-heading text-3xl font-bold tracking-tight sm:text-4xl">
        Made with Clipvella
      </h2>
      <p className="mt-3 max-w-xl text-muted-foreground">Real clips, picked and captioned by the AI — no hand editing.</p>
      {SHOWCASE.length > 0 ? (
        <>
          <div className="mt-10 grid grid-cols-1 justify-items-center gap-8 sm:grid-cols-3">
            {SHOWCASE.map((clip, i) => (
              <PhoneClip key={clip.src} clip={clip} index={i} />
            ))}
          </div>
          <p className="mt-6 text-center text-xs text-muted-foreground">{SHOWCASE_CREDIT}</p>
        </>
      ) : (
        <p className="mt-10 text-sm text-muted-foreground">Showcase clips are on their way.</p>
      )}
    </section>
  );
}

function PhoneClip({ clip, index }: { clip: ShowcaseClip; index: number }) {
  const video = useRef<HTMLVideoElement>(null);
  const [playing, setPlaying] = useState(false);
  const [userPaused, setUserPaused] = useState(false);

  useEffect(() => {
    const el = video.current;
    if (!el) return;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    if (reduced) return;
    const io = new IntersectionObserver(
      ([entry]) => {
        if (entry.isIntersecting && !userPaused) void el.play().catch(() => undefined);
        else el.pause();
      },
      { threshold: 0.4 },
    );
    io.observe(el);
    return () => io.disconnect();
  }, [userPaused]);

  const toggle = () => {
    const el = video.current;
    if (!el) return;
    if (el.paused) {
      setUserPaused(false);
      void el.play().catch(() => undefined);
    } else {
      setUserPaused(true);
      el.pause();
    }
  };

  return (
    <figure className={index === 1 ? "sm:-translate-y-6" : ""}>
      <div className="relative w-[min(78vw,260px)] overflow-hidden rounded-[2rem] border border-white/15 bg-black p-1.5 shadow-[0_30px_80px_-30px_rgb(139_92_246/0.6)]">
        <video
          ref={video}
          src={clip.src}
          poster={clip.poster}
          muted
          loop
          playsInline
          preload="metadata"
          onPlay={() => setPlaying(true)}
          onPause={() => setPlaying(false)}
          className="aspect-[9/16] w-full rounded-[1.6rem] object-cover"
        >
          <track kind="captions" />
        </video>
        <button
          type="button"
          onClick={toggle}
          aria-label={playing ? `Pause ${clip.title}` : `Play ${clip.title}`}
          className="glass-strong absolute bottom-4 right-4 grid size-11 place-items-center rounded-full text-foreground"
        >
          {playing ? <Pause aria-hidden className="size-4" /> : <Play aria-hidden className="size-4" />}
        </button>
      </div>
      <figcaption className="mt-3 text-center text-sm font-medium">{clip.title}</figcaption>
    </figure>
  );
}
