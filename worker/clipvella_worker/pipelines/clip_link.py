"""clip_link job: paste a link, get clips.

Short videos (≤ 10 min) are imported in full (they become the project's source, so the Editor and Caption Studio work)
and clipped like an upload. Longer videos — e.g. finished livestreams — go audio first: download the audio only,
transcribe it, let the AI pick moments across the whole video, then download just those few sections and render them.
Only the clips and a small audio file (for re-trims and fast regeneration) are stored.

A requeued job (attempts > 1) resumes: it reuses the stored audio and transcript and keeps clips already rendered.
"""

from __future__ import annotations

import hashlib
import logging
from datetime import datetime, timedelta
from pathlib import Path

from ..ai.base import Transcript
from ..ai.groq_whisper import CHUNK_SECONDS, OVERLAP_SECONDS
from ..highlights import find_moments_windowed
from ..loop import JobContext
from ..media import ffmpeg
from ..media.fetch import FetchError
from .clips import _remove_previous_clips, _render_one, analyze_local, length_range, new_clip, render_clips, save_clipper_settings
from .common import Deps, load_transcript, save_transcript
from .import_url import import_full, plain_error, probe_checked, validate_job

log = logging.getLogger("clipvella.clip_link")

SHORT_LIMIT_S = 600.0
FULL_FALLBACK_LIMIT_S = 1800.0
SECTION_PAD_S = 2.0
CLIP_FPS = 30  # Shorts/Reels play fine at 30 fps, and it halves the encoding work on a slow PC

# Groq reports the detected language by name; the app asks by code.
LANGUAGE_NAMES = {
    "en": "english", "es": "spanish", "fr": "french", "de": "german", "it": "italian", "pt": "portuguese", "nl": "dutch",
    "ja": "japanese", "ko": "korean", "zh": "chinese", "hi": "hindi", "ar": "arabic", "ru": "russian", "tl": "tagalog",
    "fil": "filipino", "id": "indonesian", "vi": "vietnamese", "th": "thai", "tr": "turkish", "pl": "polish",
}


def audio_path(owner: str, project_id: str, url: str) -> str:
    """Keyed to the link, so pasting a different video into the same project never reuses another video's audio."""
    key = hashlib.sha1(url.encode("utf-8")).hexdigest()[:16]
    return f"{owner}/projects/{project_id}/audio/{key}.ogg"


def _when(value) -> datetime | None:
    try:
        return datetime.fromisoformat(str(value).replace("Z", "+00:00"))
    except ValueError:
        return None


def clips_of_this_job(clips: list[dict], job: dict) -> list[dict]:
    """Clips created by this job (after it was queued): a requeued job resumes these, never an earlier run's clips."""
    since = _when(job.get("created_at"))
    if since is None:
        return []
    return [c for c in clips if (_when(c.get("created_at")) or since) >= since]


def speech_spans(transcript: Transcript) -> list[tuple[float, float]]:
    """Where speech starts and ends, from Whisper's segments (clip edges snap to these)."""
    return [(float(seg.start), float(seg.end)) for seg in transcript.segments]


def same_language(stored: str | None, wanted: str | None) -> bool:
    """True when a saved transcript can be reused for the requested language (None/auto reuses any)."""
    if not wanted or wanted == "auto":
        return True
    if not stored:
        return False
    s, w = stored.strip().lower(), wanted.strip().lower()
    return s == w or s == LANGUAGE_NAMES.get(w, "") or LANGUAGE_NAMES.get(s, "") == w


def run(job: dict, ctx: JobContext, deps: Deps) -> dict:
    owner, project_id, url = validate_job(job, deps)
    settings = job["input"]
    if deps.highlights is None:
        raise RuntimeError("No highlight model is configured on the worker")

    ctx.report(2, "Checking link")
    info = probe_checked(deps, url)
    duration = float(info.get("duration") or 0)

    if 0 < duration <= SHORT_LIMIT_S:
        asset, path, media = import_full(deps, ctx, owner, project_id, url, info, span=(5, 10))
        return {**analyze_local(deps, ctx, owner, project_id, asset["id"], path, media, settings), "long": False}
    return _run_long(job, ctx, deps, owner, project_id, url, info, settings)


def _run_long(job: dict, ctx: JobContext, deps: Deps, owner: str, project_id: str, url: str, info: dict, settings: dict) -> dict:
    work = ctx.workdir
    audio, ogg, wav = _audio(deps, ctx, owner, project_id, url)
    already_ready = 0
    duration = float(info.get("duration") or ffmpeg.audio_duration(ogg))

    transcript, speech = _transcript(deps, ctx, owner, project_id, audio["id"], ogg, wav, settings.get("language"))
    if not transcript.words:
        raise RuntimeError("No speech found in this video")

    mine = clips_of_this_job(deps.db.select("clips", project_id=project_id), job)
    if int(job.get("attempts") or 1) > 1 and mine:
        # resuming after the worker stopped: keep what this job already finished, render the rest
        todo = [c for c in mine if c.get("status") != "ready"]
        already_ready = len(mine) - len(todo)
    else:
        ctx.report(55, "Finding highlights")
        count = int(settings["count"])
        min_len, max_len = length_range(settings.get("length"))
        moments = find_moments_windowed(deps.highlights, transcript, duration, speech, count, min_len, max_len)
        _remove_previous_clips(deps, project_id)
        todo = [new_clip(deps, owner, project_id, audio["id"], m) for m in moments]

    words = transcript.words if settings.get("subtitles") else None
    aspect, style = settings["aspect"], settings.get("caption_style")
    full: dict[str, Path] = {}
    # read just each clip's seconds straight from the stream: one encode per clip, nothing downloaded twice
    stream: dict | None = None
    if todo and hasattr(deps.fetcher, "stream"):
        try:
            stream = deps.fetcher.stream(url)
        except FetchError as e:
            log.warning("no direct stream, downloading sections instead: %s", e)

    def render(clip: dict, i: int) -> None:
        nonlocal stream
        if stream:
            ctx.report(60 + int(35 * i / max(1, len(todo))), f"Making clip {i + 1} of {len(todo)}")
            info = ffmpeg.MediaInfo(float(clip["end_s"]) - float(clip["start_s"]), stream["width"], stream["height"], True)
            try:
                return _render_one(deps, ctx, clip, stream["video"], info, aspect, words, style,
                                   audio=stream["audio"], headers=stream["headers"], fps=CLIP_FPS, defer=True)
            except RuntimeError as e:
                if "FFmpeg failed" not in str(e):
                    raise
                log.warning("stream render failed, downloading sections instead: %s", e)
                stream = None
        ctx.report(60 + int(35 * i / max(1, len(todo))), f"Downloading clip {i + 1} of {len(todo)}")
        start = max(0.0, float(clip["start_s"]) - SECTION_PAD_S)
        end = min(duration, float(clip["end_s"]) + SECTION_PAD_S)
        try:
            src, offset = deps.fetcher.download_section(url, start, end, work), start
        except FetchError as e:
            if duration > FULL_FALLBACK_LIMIT_S:
                raise RuntimeError(plain_error(str(e))) from e
            # this platform can't download parts of a video: fetch it once (≤ 30 min) and reuse it
            if "path" not in full:
                full["path"] = deps.fetcher.download(url, work, lambda _f: None)
            src, offset = full["path"], 0.0
        ctx.report(60 + int(35 * (i + 0.5) / max(1, len(todo))), f"Rendering clip {i + 1} of {len(todo)}")
        try:
            return _render_one(deps, ctx, clip, src, ffmpeg.probe(src), aspect, words, style, src_offset=offset, fps=CLIP_FPS, defer=True)
        finally:
            if src != full.get("path"):
                src.unlink(missing_ok=True)

    if todo:
        render_clips(deps, ctx, todo, render, (60, 95), already_ready=already_ready)
    clips = deps.db.select("clips", project_id=project_id)
    ready = sum(1 for c in clips if c.get("status") == "ready")
    title = str(info.get("title") or "").strip()[:200] or "Imported video"
    project = deps.db.one("projects", project_id)
    link = {**(project.get("link") or {}), "url": url, "platform": settings.get("platform"), "title": title,
            "thumbnail": info.get("thumbnail"), "duration": duration, "author": info.get("uploader") or info.get("channel")}
    save_clipper_settings(deps, project_id, settings, extra={"name": title, "link": link})
    return {"clips": ready, "failed": len(clips) - ready, "duration": duration, "long": True}


def _audio(deps: Deps, ctx: JobContext, owner: str, project_id: str, url: str) -> tuple[dict, Path, Path]:
    """The stored audio asset (downloading and saving it the first time) plus local 16 kHz Opus + WAV copies."""
    work = ctx.workdir
    path = audio_path(owner, project_id, url)
    stored = [a for a in deps.db.select("media_assets", path=path) if a.get("owner_id") == owner]
    if stored:
        ctx.report(5, "Reading saved audio")
        raw = deps.storage.download("media", path, work / "stored.ogg")
    else:
        ctx.report(5, "Downloading audio")
        last = [5]

        def progress(frac: float) -> None:
            pct = 5 + int(frac * 15)
            if pct >= last[0] + 3:
                last[0] = pct
                ctx.report(pct, "Downloading audio")

        try:
            raw = deps.fetcher.download_audio(url, work, progress)
        except FetchError as e:
            raise RuntimeError(plain_error(str(e))) from e
    ctx.report(20, "Preparing audio")
    ogg = ffmpeg.store_audio(raw, work / "source.ogg")
    if stored:
        return stored[0], ogg, work / "audio.wav"
    size = deps.storage.upload("media", path, ogg, "audio/ogg")
    asset = deps.db.upsert_asset(
        {"owner_id": owner, "status": "ready", "kind": "audio", "bucket": "media", "path": path, "file_name": "source.ogg",
         "mime": "audio/ogg", "size_bytes": size, "duration_s": ffmpeg.audio_duration(ogg)}
    )
    return asset, ogg, work / "audio.wav"


def _transcript(deps: Deps, ctx: JobContext, owner: str, project_id: str, asset_id: str, ogg: Path, wav: Path, language: str | None) -> tuple[Transcript, list]:
    rows = [r for r in deps.db.select("transcripts", order="created_at", asset_id=asset_id) if same_language(r.get("language"), language)]
    if rows:
        ctx.report(45, "Reusing the saved transcript")
        saved = load_transcript(rows[-1])
        return saved, speech_spans(saved)
    if deps.transcriber is None:
        raise RuntimeError("No transcription provider is configured on the worker")

    def waiting(seconds: float) -> None:
        resume = (datetime.now() + timedelta(seconds=seconds)).strftime("%H:%M")
        ctx.report(25, f"Waiting for the free transcription limit — resumes around {resume}")

    if hasattr(deps.transcriber, "on_wait"):
        deps.transcriber.on_wait = waiting
    length = ffmpeg.audio_duration(ogg)
    chunks = ffmpeg.split_audio(ogg, length, CHUNK_SECONDS, OVERLAP_SECONDS, ctx.workdir)
    ctx.report(22, f"Transcribing speech ({len(chunks)} part{'s' if len(chunks) != 1 else ''})")
    if hasattr(deps.transcriber, "transcribe_chunks"):
        transcript = deps.transcriber.transcribe_chunks(chunks, language)
    else:
        transcript = deps.transcriber.transcribe(ogg, language)
    # No separate speech detection here: on a slow PC it takes ~9 min for 1.5 h of audio. Whisper already drops
    # segments it flags as probably not speech, and its segments mark where speech starts and ends.
    save_transcript(deps, owner, asset_id, project_id, transcript)
    return transcript, speech_spans(transcript)
