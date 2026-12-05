"""analyze_and_clip and render_clip jobs: AI highlight detection and FFmpeg clip rendering."""

from __future__ import annotations

import logging
from concurrent.futures import Future, ThreadPoolExecutor
from pathlib import Path
from typing import Callable

from ..ai.base import Transcript, Word
from ..captions import to_ass
from ..highlights import validate_moments
from ..loop import JobContext
from ..media import ffmpeg
from ..media.ffmpeg import OUTPUT_SIZE, MediaInfo
from ..storage import clip_thumb_path, clip_video_path
from ..media.fetch import FetchError
from .import_url import check_link, plain_error
from .common import Deps, StorageFull, ensure_space, fetch_source, owned_asset, gate_speech, load_transcript, max_upload_mb, save_transcript, transcribe_media

log = logging.getLogger("clipvella.clips")

# target length ±5 s; "auto" lets the AI choose. Legacy range values map to the nearest target.
LENGTH_RANGE = {"auto": (15.0, 60.0), "30": (25.0, 35.0), "60": (55.0, 65.0), "90": (85.0, 95.0)}
LEGACY_LENGTH = {"15-30": "30", "30-60": "60", "60-90": "90"}


def length_range(value: str | None) -> tuple[float, float]:
    key = LEGACY_LENGTH.get(str(value), str(value)) if value else "auto"
    return LENGTH_RANGE.get(key, LENGTH_RANGE["auto"])


def _render_one(
    deps: Deps, ctx: JobContext, clip: dict, src: Path | str, info: MediaInfo, aspect: str, words: list[Word] | None, style: dict | None, src_offset: float = 0.0,
    audio: str | None = None, headers: str | None = None, fps: int | None = None, defer: bool = False,
) -> Callable[[], None] | None:
    """Renders one clip. `src` starts at `src_offset` seconds of the original video (a downloaded section), or is a
    stream URL read directly (with a separate `audio` stream URL) so the clip is encoded only once.

    With defer=True the upload isn't done here: the returned save() does it, so render_clips can upload this clip
    while the next one encodes."""
    owner, project_id, clip_id = clip["owner_id"], clip["project_id"], clip["id"]
    deps.db.update("clips", clip_id, {"status": "rendering", "error": None})
    out = ctx.workdir / f"{clip_id}.mp4"
    subs = None
    if words:
        w, h = OUTPUT_SIZE[aspect]
        subs_dir = ctx.workdir / f"subs-{clip_id}"
        subs_dir.mkdir(exist_ok=True)
        subs = subs_dir / "subs.ass"
        in_range = [x for x in words if clip["start_s"] <= x.start < clip["end_s"]]
        subs.write_text(to_ass(in_range, style, w, h, offset=clip["start_s"]), encoding="utf-8")
    ffmpeg.cut_clip(src, out, clip["start_s"] - src_offset, clip["end_s"] - src_offset, aspect, info, subs, max_mb=max_upload_mb(), audio=audio, headers=headers, fps=fps)
    thumb = ffmpeg.thumbnail(out, ctx.workdir / f"{clip_id}.jpg", min(1.0, (clip["end_s"] - clip["start_s"]) / 2))
    probe = ffmpeg.probe(out)

    def save() -> None:
        _save_one(deps, clip, out, thumb, probe)

    if defer:
        return save
    save()
    return None


def _save_one(deps: Deps, clip: dict, out: Path, thumb: Path, probe: MediaInfo) -> None:
    """Uploads a rendered clip and its thumbnail and marks the clip ready."""
    owner, project_id, clip_id = clip["owner_id"], clip["project_id"], clip["id"]
    ensure_space(deps, owner, out.stat().st_size + thumb.stat().st_size)
    vpath, tpath = clip_video_path(owner, project_id, clip_id), clip_thumb_path(owner, project_id, clip_id)
    vsize = deps.storage.upload("media", vpath, out, "video/mp4")
    tsize = deps.storage.upload("thumbnails", tpath, thumb, "image/jpeg")
    common = {"owner_id": owner, "status": "ready"}
    vasset = deps.db.upsert_asset({**common, "kind": "clip", "bucket": "media", "path": vpath, "file_name": f"{clip['title'] or 'clip'}.mp4", "mime": "video/mp4", "size_bytes": vsize, "duration_s": probe.duration, "width": probe.width, "height": probe.height})
    tasset = deps.db.upsert_asset({**common, "kind": "thumbnail", "bucket": "thumbnails", "path": tpath, "mime": "image/jpeg", "size_bytes": tsize})
    deps.db.update("clips", clip_id, {"status": "ready", "output_asset_id": vasset["id"], "thumbnail_asset_id": tasset["id"], "error": None})


def _remove_previous_clips(deps: Deps, project_id: str) -> None:
    """Regenerating replaces earlier clips (and their files) so storage doesn't grow.

    Files another project still uses (e.g. an edit project opened from a clip) are kept.
    """
    for c in deps.db.select("clips", project_id=project_id):
        doomed: list[tuple[str, dict]] = []
        for bucket, col in (("media", "output_asset_id"), ("thumbnails", "thumbnail_asset_id")):
            if c.get(col) and not deps.db.asset_in_use(c[col], except_project=project_id):
                doomed.append((bucket, deps.db.one("media_assets", c[col])))
        deps.db.delete("clips", id=c["id"])
        for bucket, asset in doomed:
            deps.storage.remove(bucket, [asset["path"]])
            deps.db.delete("media_assets", id=asset["id"])


def run_analyze(job: dict, ctx: JobContext, deps: Deps) -> dict:
    inp = job["input"]
    owner, project_id, asset_id = job["owner_id"], inp["project_id"], inp["asset_id"]
    if deps.highlights is None:
        raise RuntimeError("No highlight model is configured on the worker")
    ctx.report(5, "Reading video")
    _, src, info = fetch_source(deps, asset_id, ctx.workdir, owner)
    return analyze_local(deps, ctx, owner, project_id, asset_id, src, info, inp)


def render_clips(deps: Deps, ctx: JobContext, clips: list[dict], render, span: tuple[int, int], already_ready: int = 0) -> tuple[int, int]:
    """Renders clips one by one with render(clip, index). One bad clip never loses the others; full storage stops the run.

    When render returns a save() callable, that upload runs in the background while the next clip encodes (a slow
    home upload no longer adds to every clip). Returns (rendered, failed). Raises if nothing could be rendered.
    """
    lo, hi = span
    rendered = 0
    stopped: StorageFull | None = None
    pending: tuple[int, Future] | None = None
    uploads = ThreadPoolExecutor(max_workers=1, thread_name_prefix="upload")

    def attempt(i: int, run: Callable[[], object]) -> tuple[str, object]:
        """("ok", result) | ("failed", None) after marking clip i failed | ("stop", None) when storage is full."""
        nonlocal stopped
        try:
            return "ok", run()
        except StorageFull as e:
            stopped = e
            for rest in clips[i:]:  # keep what was saved; the rest can't fit
                deps.db.update("clips", rest["id"], {"status": "failed", "error": str(e)})
            return "stop", None
        except Exception as e:  # noqa: BLE001 - one bad clip shouldn't lose the others
            log.error("clip %s failed: %s", clips[i]["id"], e)
            deps.db.update("clips", clips[i]["id"], {"status": "failed", "error": str(e)[:500]})
            return "failed", None

    def finish_pending() -> bool:
        """Waits for the clip uploading in the background; False when the run must stop."""
        nonlocal pending, rendered
        if pending is None:
            return True
        j, fut = pending
        pending = None
        status, _ = attempt(j, fut.result)
        rendered += status == "ok"
        return status != "stop"

    try:
        for i, clip in enumerate(clips):
            ctx.report(lo + int((hi - lo) * i / max(1, len(clips))), f"Rendering clip {i + 1} of {len(clips)}")
            status, save = attempt(i, lambda: render(clip, i))
            if status == "stop" or not finish_pending():
                break
            if status == "ok" and callable(save):
                pending = (i, uploads.submit(save))
            elif status == "ok":
                rendered += 1
        finish_pending()
    finally:
        uploads.shutdown(wait=True)
    if stopped is not None and rendered + already_ready == 0:
        raise stopped
    if rendered + already_ready == 0:
        raise RuntimeError("None of the clips could be rendered. See the clip errors for details.")
    return rendered, len(clips) - rendered


def analyze_local(deps: Deps, ctx: JobContext, owner: str, project_id: str, asset_id: str, src: Path, info: MediaInfo, settings: dict) -> dict:
    """Transcribe, find highlights and render for a video already on this PC (an upload or a short link import)."""
    count, aspect = int(settings["count"]), settings["aspect"]
    min_len, max_len = length_range(settings.get("length"))
    if deps.highlights is None:
        raise RuntimeError("No highlight model is configured on the worker")
    ctx.report(10, "Transcribing speech")
    transcript, wav = transcribe_media(deps, src, info, ctx.workdir, settings.get("language"), want_wav=deps.speech is not None)
    ctx.report(40, "Detecting speech")
    vad = deps.speech(wav) if deps.speech and wav else None
    transcript = gate_speech(transcript, vad)
    speech = vad or []
    if not transcript.words:
        raise RuntimeError("No speech found in this video")
    save_transcript(deps, owner, asset_id, project_id, transcript)
    ctx.report(55, "Detecting scenes")
    scenes = deps.scenes(src) if deps.scenes else []
    ctx.report(65, "Finding highlights")
    raw = deps.highlights.find_moments(transcript, scenes, info.duration, count, min_len, max_len)
    moments = validate_moments(raw, info.duration, speech, scenes, count, min_len, max_len)

    _remove_previous_clips(deps, project_id)
    clips = [new_clip(deps, owner, project_id, asset_id, m) for m in moments]
    words = transcript.words if settings.get("subtitles") else None
    style = settings.get("caption_style")
    rendered, failed = render_clips(deps, ctx, clips, lambda clip, _i: _render_one(deps, ctx, clip, src, info, aspect, words, style, defer=True), (65, 95))
    save_clipper_settings(deps, project_id, settings)
    return {"clips": rendered, "failed": failed, "duration": info.duration}


def new_clip(deps: Deps, owner: str, project_id: str, source_asset_id: str, m) -> dict:
    return deps.db.insert(
        "clips",
        {"owner_id": owner, "project_id": project_id, "source_asset_id": source_asset_id, "start_s": m.start, "end_s": m.end, "title": m.title,
         "description": m.description, "hashtags": m.hashtags, "score": m.score, "reason": m.reason, "status": "pending"},
    )


def save_clipper_settings(deps: Deps, project_id: str, settings: dict, extra: dict | None = None) -> None:
    clipper = {
        "aspect": settings["aspect"], "length": settings.get("length"), "count": int(settings["count"]), "subtitles": bool(settings.get("subtitles")),
        # the app's clip caption editor starts from this style
        "caption_style": settings.get("caption_style"),
    }
    deps.db.update("projects", project_id, {"status": "ready", "settings": {"clipper": clipper}, **(extra or {})})


def run_render_clip(job: dict, ctx: JobContext, deps: Deps) -> dict:
    """Re-renders a clip. New times (start_s/end_s in the job input) are saved only if the render succeeds."""
    inp = job["input"]
    clip = deps.db.one("clips", inp["clip_id"])
    if clip.get("owner_id", job["owner_id"]) != job["owner_id"]:
        raise RuntimeError("That clip doesn't belong to this job's owner.")
    project = deps.db.one("projects", clip["project_id"])
    start = float(inp.get("start_s", clip["start_s"]))
    end = float(inp.get("end_s", clip["end_s"]))
    try:
        if start < 0 or end - start < 1:
            raise RuntimeError("A clip must start at 0 s or later and be at least 1 second long.")
        source = owned_asset(deps, clip["source_asset_id"], job["owner_id"])
        link = project.get("link") or {}
        offset = 0.0
        if source.get("kind") == "audio" and link.get("url"):
            # a long-video clip: the full video isn't stored, so fetch just this part of it again
            duration = float(link.get("duration") or 0)
            if duration and end > duration + 0.05:
                raise RuntimeError(f"The clip ends at {end:.1f}s but the video is only {duration:.1f}s long.")
            check_link(link["url"])
            if deps.fetcher is None:
                raise RuntimeError("Link import isn't available on this worker (yt-dlp isn't installed).")
            ctx.report(10, "Downloading this part of the video")
            offset = max(0.0, start - 2.0)
            stop = min(duration, end + 2.0) if duration else end + 2.0
            try:
                src = deps.fetcher.download_section(link["url"], offset, stop, ctx.workdir)
            except FetchError as e:
                raise RuntimeError(plain_error(str(e))) from e
            info = ffmpeg.probe(src)
        else:
            ctx.report(10, "Reading video")
            _, src, info = fetch_source(deps, clip["source_asset_id"], ctx.workdir, job["owner_id"])
            if end > info.duration + 0.05:
                raise RuntimeError(f"The clip ends at {end:.1f}s but the video is only {info.duration:.1f}s long.")
        words = None
        if inp.get("subtitles"):
            rows = deps.db.select("transcripts", order="created_at", asset_id=clip["source_asset_id"])
            words = load_transcript(rows[0]).words if rows else None
        aspect = (project.get("settings") or {}).get("clipper", {}).get("aspect") or project.get("aspect") or "9:16"
        ctx.report(40, "Rendering clip")
        _render_one(deps, ctx, {**clip, "start_s": start, "end_s": end}, src, info, aspect, words, inp.get("caption_style"), src_offset=offset)
    except Exception as e:
        # keep the previous version playable and say why the re-render didn't happen
        deps.db.update("clips", clip["id"], {"status": "ready" if clip.get("output_asset_id") else "failed", "error": str(e)[:500]})
        raise
    deps.db.update("clips", clip["id"], {"start_s": start, "end_s": end, "error": None})
    return {"clip_id": clip["id"], "start_s": start, "end_s": end}


__all__ = ["run_analyze", "run_render_clip", "Transcript"]
