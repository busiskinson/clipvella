/** Landing page copy. Real features only — nothing here may claim results Clipvella doesn't produce. */

export const HERO = {
  eyebrow: "AI video clipper",
  title: "Long videos in. Viral shorts out.",
  subtitle:
    "Paste a stream, podcast or long upload. Clipvella listens to every word, finds the moments worth sharing and turns them into captioned vertical clips for Reels, Shorts and TikTok.",
  cta: "See it work",
};

export const STEPS = [
  { title: "Paste a link", body: "YouTube, TikTok or Facebook — finished livestreams up to 5 hours, or upload your own file." },
  { title: "AI finds the best moments", body: "Whisper transcribes every word; Gemini picks the parts people will want to watch and share." },
  { title: "Ready-to-post shorts", body: "Vertical clips with burned-in captions, titled and ready to download — or polish them in the editor." },
] as const;

export const FEATURES = [
  { icon: "Link2", title: "Links up to 5 hours", body: "Finished livestreams and long videos, processed audio-first so only the clips are saved." },
  { icon: "Sparkles", title: "AI highlight detection", body: "Moments ranked by Gemini from a word-level Whisper transcript." },
  { icon: "Captions", title: "Auto captions with styles", body: "Karaoke-style word highlights and caption templates, burned into the video." },
  { icon: "RectangleVertical", title: "Every format", body: "9:16, 1:1, 4:5 and 16:9 — centre-cropped and sized for each platform." },
  { icon: "Clapperboard", title: "Editor", body: "Trim, arrange and fine-tune clips on a timeline." },
  { icon: "Type", title: "Caption Studio", body: "Edit the transcript and caption look, then export captions." },
  { icon: "Download", title: "Downloader", body: "Save public videos you own or have permission to use." },
] as const;

export const BUILT_WITH = ["Next.js", "Supabase", "Groq Whisper", "Google Gemini", "FFmpeg", "Three.js"] as const;

export interface ShowcaseClip {
  /** a frame taken from the rendered clip video */
  image: string;
  /** the title Clipvella's AI gave the clip */
  title: string;
}

/**
 * Frames from real clips Clipvella made from NASA's "Expedition 67 - Space Station Astronauts Answer Florida
 * Student Questions" (NASA Video, public domain). Files in public/showcase.
 */
export const SHOWCASE: ShowcaseClip[] = [
  { image: "/showcase/clip-1.jpg", title: "Taking a Look at the Top" },
  { image: "/showcase/clip-2.jpg", title: "Station Communications Check" },
  { image: "/showcase/clip-3.jpg", title: "The Result of the War" },
];

export const SHOWCASE_CREDIT = "Frames from clips made with Clipvella from NASA public-domain footage";
export const FOOTER = "Built by Clipvella Team";
