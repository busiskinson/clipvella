# Long-video link clipping (Opus-style) — design

Date: 2026-11-26 · Status: approved by the owner (2026-11-26) · Product: Clipvella (Next.js 16 app on Vercel + Supabase + local Python worker)

## Intent

The owner wants to paste a link to a **long video — typically a finished YouTube livestream — into the AI Video
Clipper and get several ready-to-post vertical short clips back**, the way Opus Clip works: titles, hashtags,
descriptions, a virality score and burned-in captions, with no manual upload or trimming.

Today link import refuses anything over 10 minutes ("This video is longer than 10 minutes, the import limit"),
because it downloads the whole file and stores it as the project source, and Supabase free-plan storage caps a file
at 50 MB.

## Goals

- The owner's flow: paste link → validate source → configure clipping → analyze → transcribe → AI highlights →
  multiple Shorts with captions and titles → preview → edit → download → saved in My Projects (see User flow).
- Videos up to **3 hours** (configurable: `WORKER_MAX_IMPORT_MINUTES`, default 180).
- Ended livestreams (YouTube `live_status: was_live`) work like any other video.
- Clips are the same as today's: rendered 9:16 (or chosen aspect) MP4s with thumbnails, stored in Supabase, playable,
  downloadable, re-trimmable, openable in the Editor.
- Short videos (≤ 10 min) keep today's behaviour: the full video is stored as the project source, so Editor and
  Caption Studio work on the whole video.

## Non-goals

- Storing the full long video anywhere (Supabase or the worker's disk) after the job.
- Clipping a stream **while it is live**, or one YouTube is still processing (`is_live`, `is_upcoming`, `post_live`)
  — refused with a plain message, as today.
- Speaker face tracking (still a centre crop), B-roll, auto-posting to social networks.
- Paid AI tiers or a cloud worker. Everything stays on the free Groq / Gemini plans and the owner's PC.
- Opening the whole long stream in the Editor or Caption Studio.

## Anti-goals (a failure even if it "works")

- Pretending: showing progress that isn't real, or clips that weren't rendered. Waiting for a free-tier limit must say
  so, with the time it expects to resume.
- Downloading gigabytes of video when only a few minutes are needed.
- Weakening the existing guardrails: supported platforms only, "I own this or have permission" confirmation,
  no private / login-only / paid / DRM videos, no browser cookies or accounts.
- Breaking existing flows (upload clipping, short link import, captions, editor export).

## Constraints

- Worker PC: 2 CPU cores, ordinary home/mobile internet. Long work must be resumable-tolerant and report progress.
- Supabase free plan: 50 MB per file, 1 GB total storage. Buckets: `uploads` (video/*), `media` (video/*, audio/*),
  `thumbnails`, `captions`.
- Groq Whisper free plan: roughly 2 h of audio per hour and 8 h per day (`whisper-large-v3-turbo`), returns 429 with a
  `retry-after` header when over the limit. The worker already chunks audio into 30-minute pieces with 2 s overlap.
- Gemini free plan: a few requests per minute; the worker already falls back across models when one is busy.
  `MAX_TRANSCRIPT_CHARS = 180_000` today.
- Schema: `clips.source_asset_id` and `transcripts.asset_id` are NOT NULL references to `media_assets`.
  `asset_kind` already includes `'audio'`.
- The job queue: jobs are created only by the `create-job` Edge Function (validation, ownership, storage guard);
  the worker claims them, reports progress/heartbeat, and `settle_job` releases half-done state on failure.
- Next.js 16 conventions (see AGENTS.md); UI follows `design-system/clipvella/MASTER.md` via the UI UX Pro Max skill.

## Approaches considered

| | Approach | Trade-off |
|---|---|---|
| **A (picked)** | **Audio first, then only the chosen moments.** Download audio only → transcribe → AI picks moments → download just those video sections → render clips. | Fast, tiny downloads, never hits 50 MB. Full stream not kept, so no whole-stream editing; re-trimming re-downloads a small section. |
| B | Download the whole video to the PC's disk and clip it like an upload. | Simple, re-trim anything; but 1–2 GB per stream, slow on this connection, fills the disk. |
| C | Use YouTube's automatic captions instead of Whisper. | Very fast, no Groq limit; YouTube-only, less accurate, not always available. |

The owner picked **A** — it matches how Opus Clip feels and is the only option that's fast on this PC and connection
without hitting storage limits.

## Design

### User flow (Clipper → "Paste link" tab)

The owner's flow, step by step, and what each step is:

| # | Owner's step | What happens |
|---|---|---|
| 1 | Paste YouTube livestream link | Paste link tab (exists). TikTok / Facebook links keep working too. |
| 2 | Validate source | **New, before anything is created.** The title, channel and thumbnail appear at once (existing `resolve-link` Edge Function). The worker then runs a quick check job, `check_link`, about 5 s with yt-dlp metadata only, no download. It fills in the length and the status: "Recording of a livestream ✓", "Still live — try after it ends", or "Private / members-only / too long" with the exact reason. If the worker is offline, the card says so, and Get clips stays available: the job waits in the queue as other jobs do. |
| 3 | Configure clipping | The existing Clip settings panel: number of clips (now up to 20), clip length, aspect, captions on/off, language, caption style. Plus the "I own this video or have permission" box. |
| 4–6 | Analyze livestream → transcribe audio → AI finds highlights | One `clip_link` job (below). The progress card shows real stages: Downloading audio → Transcribing (part n of m) → [Waiting for the free transcription limit, resumes around HH:MM] → Finding highlights. |
| 7–8 | Generate multiple Shorts, with captions and titles | Same job: Downloading clip n of N → Rendering clip n of N, with burned-in karaoke captions, title, description, hashtags and score (as today). |
| 9 | Preview clips | Generated clips list with a player per clip (exists, live updates). |
| 10 | Edit clips | Per clip: edit title and caption text, adjust start/end and re-render, or open in the Video Editor (exists). On long videos, re-render downloads just that section. |
| 11 | Download | Download button per clip (exists). New: **Download all** saves every ready clip, one file per clip. |
| 12 | Save to My Projects | The project is created at step 3 when Get clips is pressed, named after the video title, and appears in My Projects with its clips (exists). |

Long-project Source card: the link's title, platform, length and thumbnail, with the note "Long video — only the
clips are saved, not the full stream." Regenerate re-runs with the current settings.

**Clip length (my call, approved with the design):** the choices become **Auto**, **~30 s**, **~60 s** and
**~90 s**. The AI aims for the chosen length within about ±5 s and always ends on a complete sentence. Auto lets the
AI pick between 15 and 60 s. The old range values map to these, so saved defaults keep working.

```
┌ Source video ───────────────────────────────┐
│ [thumbnail]  Weekly Q&A stream — 2:41:07     │
│              YouTube · long video            │
│              Only the clips are saved.       │
│              [Use a different video]         │
└──────────────────────────────────────────────┘
```

### One job: `clip_link`

New `job_type` value `clip_link` (migration). Input = today's `analyze_and_clip` settings + `url`, `platform`,
`rights_confirmed: true`. `create-job` validates it like `import_url` (parseVideoLink, rights) plus the
`analyze_and_clip` settings rules, and marks the project `processing`.

Worker pipeline:

1. **Check** — same guardrails as `import_url.check_info`, with the 180-minute limit.
2. **Short path (≤ 10 min)** — reuse today's import (full download, fit to 50 MB, save as the project's `upload`
   source), then run today's analyze-and-clip on the local file. Result identical to "import, then Generate clips".
3. **Long path (> 10 min)**
   - Download **audio only** with yt-dlp, convert to 16 kHz mono Opus 24 kbps (≈ 11 MB/hour) and WAV for VAD.
   - Store the Opus file as an `audio` asset at `media/{uid}/projects/{projectId}/audio/source.ogg` (3 h ≈ 32 MB, under
     50 MB). This satisfies `clips.source_asset_id` / `transcripts.asset_id` and is removed with the project by the
     existing project-delete logic (it lives under the project prefix). `projects.source_asset_id` stays NULL;
     `projects.link` holds url/platform/title/thumbnail/duration.
   - Transcribe in 30-minute chunks (existing code). On 429, wait for `retry-after` (heartbeat keeps the job alive),
     report "Waiting for the free transcription limit — resumes around HH:MM", retry; give up with a clear message
     after 90 minutes of total waiting.
   - VAD gate (existing). No scene detection on the long path (no video yet).
   - Highlights: split the transcript into ~30-minute windows, ask Gemini for moments per window, then keep the best
     `count` by score with no overlaps (existing `validate_moments` per window, then a global pick).
   - For each chosen moment, download only that **video section** (± 2 s padding) at ≤ 1080p with yt-dlp download
     ranges, then render with today's `_render_one` (crop, captions from the transcript words, bitrate cap, upload).
     If a platform can't do section downloads, fall back to one full download at ≤ 720p only when the video is
     ≤ 30 minutes; otherwise fail that clip with a plain message.
4. One failed clip never loses the others (existing behaviour); the job fails only if no clip rendered.

### Re-trimming a long-video clip (`render_clip`)

If the clip's project has no stored video source but has a link, the worker downloads just
`[new start − 2 s, new end + 2 s]` and renders from it. Captions come from the saved transcript (its asset is the
audio asset).

### Clip count

The "Number of clips" slider max rises from 12 to **20** (UI + `create-job` validation), since long streams have
more good moments. (Builder's call: keep 12 for uploads if that's simpler — 20 everywhere is fine.)

### Storage (owner's decision)

Clips stay full quality (1080×1920 for 9:16). Before uploading each clip the worker checks the owner's total
`media_assets.size_bytes` against the 1 GB plan (`STORAGE_LIMIT_BYTES`); if the clip wouldn't fit it stops with
"Storage is full — delete old projects to save more clips." Clips already saved stay; the job succeeds if at least
one clip rendered.

### Restarts, Regenerate, worker queue (builder-check decisions, my calls)

- **Resume, don't restart:** on retry after a crash/sleep, reuse the stored audio asset and saved transcript for the
  project if present, and skip clips already `ready`. No per-chunk transcript checkpoints.
- **Regenerate on a long project** reuses the saved transcript and goes straight to "Finding highlights";
  it re-transcribes from the stored audio only if the language setting changed.
- **One job at a time** stays: other jobs wait while a long stream processes (typically 20–40 min for 2 h).

### Settling on failure

`settle_job` treats `clip_link` like `analyze_and_clip` (pending/rendering clips → failed; project out of
`processing`). A long project with no clips goes back to `draft`.

### Storage (owner's decision)

Clips stay at **full quality, 1080×1920** (or the chosen aspect at 1080 wide). Before uploading **each** clip the
worker checks the owner's used storage against `STORAGE_LIMIT_BYTES` (1 GiB default, same rule as `create-job`). If
the clip would not fit, the job stops with "Storage is full — delete old projects to save more clips"; clips already
saved stay `ready`, the remaining ones are marked failed with that message, and the job succeeds if at least one clip
was saved.

### Restarts (builder-check answer — my call)

If the worker stops mid-job (PC sleep, crash), the requeued `clip_link` job **resumes instead of starting over**:
it reuses the stored `audio/source.ogg` if present, reuses the project's saved transcript for that audio asset and
language, and skips clips already `ready`. No per-chunk checkpoints (a restart during transcription re-transcribes).

### Regenerate on a long project (builder-check answer — my call)

Regenerate sends `clip_link` again; the worker sees the stored audio + transcript and goes straight to "Finding
highlights". It re-transcribes only if the language setting changed. Previous clips are replaced as today.

### One job at a time (builder-check answer — my call)

The worker stays single-job. While a long video processes, other jobs (re-trims, exports, captions) wait in the
queue. Expected time for a 2-hour stream: roughly 20–40 minutes, longer only when the Groq free limit forces a wait.

### Settings / status

`WORKER_MAX_IMPORT_MINUTES` default becomes 180; documented in `worker/.env.example` and README. Settings → AI services
can keep showing the existing rows (yt-dlp availability already reported in worker capabilities).

## Left to the builder

- Exact yt-dlp options for audio-only and section downloads (format strings, `download_ranges`,
  `force_keyframes_at_cuts`), and how to share code with `import_url` / `clips.run_analyze` without duplication.
- Window size and per-window moment count for Gemini; how ties and near-duplicates are resolved.
- Exact progress percentages and wording beyond the stages above; the thumbnail source for the long Source card
  (yt-dlp `thumbnail` URL saved in `projects.link`, or a frame from the first rendered clip).
- `check_link` job shape (input `{url}`, output the validation result) and how the UI polls/subscribes to it; it
  needs its own `job_type` value in the same migration as `clip_link`, and must not mark any project busy.
- "Download all": sequential browser downloads of each ready clip (no zip needed); builder decides the exact UX.
- Whether `import_url` stays as a separate job (kept for compatibility) or becomes the short path of `clip_link`.
- Tests: fake fetcher/transcriber/highlights as in `tests/test_import.py` and `tests/test_pipelines.py`; one live run
  on a long Creative Commons video before calling it done.
- Redeploy to Vercel (`vercel deploy --prod`) and apply the migration + Edge Function update.
