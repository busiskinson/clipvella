/** Landing page copy. Real features only — nothing here may claim results Clipvella doesn't produce. */

export const HERO = {
  eyebrow: "AI video clipper",
  title: "Long videos in. Viral shorts out.",
  subtitle:
    "Paste a stream, podcast or long upload. Clipvella listens to every word, finds the moments worth sharing and turns them into captioned vertical clips for Reels, Shorts and TikTok.",
  cta: "See it work",
  secondary: "Explore features",
  /** real product limits and capabilities, not usage numbers */
  facts: ["Videos up to 5 hours", "Word-level captions", "9:16 · 1:1 · 4:5 · 16:9"],
};

export const NAV = [
  { href: "#how-it-works", label: "How it works" },
  { href: "#features", label: "Features" },
  { href: "#built-with", label: "Built with" },
] as const;

export const STEPS = [
  { title: "Paste a link", body: "YouTube, TikTok or Facebook — finished livestreams up to 5 hours, or upload your own file." },
  { title: "AI finds the best moments", body: "Whisper transcribes every word; Gemini picks the parts people will want to watch and share." },
  { title: "Ready-to-post shorts", body: "Vertical clips with burned-in captions, titled and ready to download — or polish them in the editor." },
] as const;

/** Bento order: wide cards first and last so the 3-column grid has no gaps (2+1 / 1+1+1 / 1+2). */
export const FEATURES = [
  { icon: "Sparkles", title: "AI highlight detection", body: "Whisper writes a word-level transcript; Gemini ranks every moment and picks the ones people will want to watch and share.", wide: true, visual: "highlights" },
  { icon: "Link2", title: "Links up to 5 hours", body: "Finished livestreams and long videos, processed audio-first so only the clips are saved." },
  { icon: "RectangleVertical", title: "Every format", body: "9:16, 1:1, 4:5 and 16:9 — centre-cropped and sized for each platform." },
  { icon: "Clapperboard", title: "Editor", body: "Trim, arrange and fine-tune clips on a timeline." },
  { icon: "Download", title: "Downloader", body: "Save public videos you own or have permission to use." },
  { icon: "Type", title: "Caption Studio", body: "Edit the transcript and caption look, then export captions." },
  { icon: "Captions", title: "Auto captions with styles", body: "Karaoke-style word highlights and caption templates, burned into the video.", wide: true, visual: "captions" },
] as const;

export const BUILT_WITH = ["Next.js", "Supabase", "Groq Whisper", "Google Gemini", "FFmpeg", "Three.js"] as const;

export const FOOTER = "Built by Clipvella Team";
