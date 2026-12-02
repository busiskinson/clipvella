# Clipvella worker

Runs the long jobs the web app queues in Supabase (`public.jobs`): transcription (Groq Whisper),
highlight detection (Gemini), speech detection (Silero VAD), scene detection (PySceneDetect) and all
rendering (FFmpeg). It polls the queue, so it works behind a home router with no open ports.

## One-time setup (Windows)

```powershell
winget install Gyan.FFmpeg
winget install astral-sh.uv
cd worker
uv python install 3.12
uv sync
copy .env.example .env   # then fill in the keys below
```

`worker/.env` (never commit it):

| Variable | Where to get it |
|---|---|
| `SUPABASE_URL` | already filled in |
| `SUPABASE_SERVICE_ROLE_KEY` | Supabase dashboard → Project Settings → API keys → `service_role` / secret key |
| `GROQ_API_KEY` | https://console.groq.com/keys (free) |
| `GEMINI_API_KEY` | https://aistudio.google.com/apikey (free) |
| `WHISPER_MODEL`, `GEMINI_MODEL` | optional overrides |

## Run

```powershell
cd worker
uv run python -m clipvella_worker --check   # tools + which keys are set
uv run python -m clipvella_worker           # process jobs until you press Ctrl+C
```

The app shows "Waiting for the worker" on queued jobs while it isn't running; jobs start as soon as it is.
Jobs whose worker stops mid-way are retried (up to 3 attempts) after 10 minutes.

## Paste a link, get clips (Clipper → Paste link)

Paste a TikTok, YouTube or Facebook link (finished livestreams included). The worker first checks it in a few seconds
(`check_link`: length, live status, availability — no download). After you confirm you own the video or have
permission, **Get clips** runs one `clip_link` job:

- **Up to 10 minutes:** the whole video is downloaded (≤720p, fitted to the 50 MB storage limit), saved as the
  project's source and clipped like an upload.
- **Longer (up to `WORKER_MAX_IMPORT_MINUTES`, default 300):** audio first. Only the audio is downloaded and stored
  (`projects/{id}/audio/…ogg`, ~11 MB per hour), Whisper transcribes it, Gemini picks moments in 30-minute windows,
  then only those few sections are downloaded (HLS when the platform offers it, so it jumps straight to the moment; two at a time) and rendered. The full video is never stored. Re-trimming a clip
  downloads just that part again; Regenerate reuses the saved transcript.

Groq's free plan transcribes about 2 h of audio per hour. When it says "slow down", the job waits (the Clipper shows
"resumes around HH:MM") for up to 4 hours in total (a 5-hour video needs about 2.5 hours of waiting on the free plan). A worker restart resumes the job instead of starting over.

Refused: private, login-only, paid, live (still streaming) and DRM-protected videos, playlists, and videos over the
length limit. No browser cookies or accounts are used. Platforms change often; if imports start failing, update yt-dlp:
`uv lock --upgrade-package yt-dlp`.

## Tests

```powershell
uv run pytest -q
```

## Swapping providers

`clipvella_worker/ai/base.py` defines `Transcriber` and `HighlightModel`. Add an implementation next to
`groq_whisper.py` / `gemini.py` and pass it in `__main__.py`.
