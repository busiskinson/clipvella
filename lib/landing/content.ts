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
  src: string;
  poster: string;
  title: string;
}

/** Real clips Clipvella made from NASA public-domain footage (files in public/showcase). */
export const SHOWCASE: ShowcaseClip[] = [];

export const SHOWCASE_CREDIT = "Made with Clipvella from NASA public-domain footage";
export const FOOTER = "Built by Clipvella Team";
