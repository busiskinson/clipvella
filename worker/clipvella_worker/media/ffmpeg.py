"""FFmpeg / ffprobe helpers. Command builders are pure functions so they can be unit-tested."""

from __future__ import annotations

import json
import os
import shutil
import subprocess
from dataclasses import dataclass
from functools import lru_cache
from pathlib import Path

OUTPUT_SIZE = {"9:16": (1080, 1920), "1:1": (1080, 1080), "4:5": (1080, 1350), "16:9": (1920, 1080)}
RATIO_EXPR = {"9:16": ("9", "16"), "1:1": ("1", "1"), "4:5": ("4", "5"), "16:9": ("16", "9")}


def _find(name: str) -> str:
    found = shutil.which(name)
    if found:
        return found
    winget = Path(os.environ.get("LOCALAPPDATA", "")) / "Microsoft" / "WinGet" / "Links" / f"{name}.exe"
    if winget.exists():
        return str(winget)
    raise RuntimeError(f"{name} isn't installed on the worker (winget install Gyan.FFmpeg)")


def ffmpeg_bin() -> str:
    return _find("ffmpeg")


def ffprobe_bin() -> str:
    return _find("ffprobe")


# Caption fonts bundled with the worker (Google Fonts, SIL Open Font License 1.1), so burned-in captions
# use the font picked in the app even when it isn't installed on this PC.
FONTS_DIR = Path(__file__).resolve().parent.parent / "fonts"


def stage_fonts(workdir: Path) -> Path:
    """Copies the bundled fonts into workdir/fonts, where the subtitles filter's relative fontsdir finds them."""
    dst = workdir / "fonts"
    dst.mkdir(parents=True, exist_ok=True)
    for f in FONTS_DIR.glob("*.ttf"):
        target = dst / f.name
        if not target.exists():
            shutil.copyfile(f, target)
    return dst


def run(args: list[str], cwd: Path | None = None) -> None:
    proc = subprocess.run(args, cwd=cwd, capture_output=True, text=True, encoding="utf-8", errors="replace")
    if proc.returncode != 0:
        tail = "\n".join(proc.stderr.strip().splitlines()[-6:])
        raise RuntimeError(f"FFmpeg failed: {tail}")


@dataclass
class MediaInfo:
    duration: float
    width: int
    height: int
    has_audio: bool


def probe(path: Path) -> MediaInfo:
    proc = subprocess.run(
        [ffprobe_bin(), "-v", "error", "-print_format", "json", "-show_format", "-show_streams", str(path)],
        capture_output=True,
        text=True,
    )
    if proc.returncode != 0:
        raise RuntimeError("This file couldn't be read as a video.")
    data = json.loads(proc.stdout or "{}")
    streams = data.get("streams", [])
    video = next((s for s in streams if s.get("codec_type") == "video"), None)
    if not video:
        raise RuntimeError("This file has no video stream.")
    duration = float(data.get("format", {}).get("duration") or video.get("duration") or 0)
    return MediaInfo(duration, int(video.get("width", 0)), int(video.get("height", 0)), any(s.get("codec_type") == "audio" for s in streams))


def audio_duration(path: Path) -> float:
    """Length in seconds of any media file (audio-only files included)."""
    proc = subprocess.run([ffprobe_bin(), "-v", "error", "-print_format", "json", "-show_format", str(path)], capture_output=True, text=True)
    if proc.returncode != 0:
        raise RuntimeError("This file couldn't be read as audio.")
    return float(json.loads(proc.stdout or "{}").get("format", {}).get("duration") or 0)


def crop_filter(aspect: str, src_w: int, src_h: int) -> str:
    """Centre-crop to the target aspect, then scale to the output size."""
    num, den = RATIO_EXPR[aspect]
    out_w, out_h = OUTPUT_SIZE[aspect]
    target = int(num) / int(den)
    source = src_w / src_h if src_h else target
    if source > target:  # too wide: keep full height
        crop = f"crop=ih*{num}/{den}:ih" if (num, den) != ("1", "1") else "crop=ih:ih"
    elif source < target:  # too tall: keep full width
        crop = f"crop=iw:iw*{den}/{num}" if (num, den) != ("1", "1") else "crop=iw:iw"
    else:
        crop = ""
    scale = f"scale={out_w}:{out_h}"
    return f"{crop},{scale}" if crop else scale


AUDIO_KBPS = 128


def video_kbps_cap(duration: float, max_mb: float | None, audio_kbps: int = AUDIO_KBPS) -> int | None:
    """Video bitrate (kbps) that keeps a file of this length under ~90% of max_mb, or None if no cap is needed."""
    if not max_mb or duration <= 0:
        return None
    total_kbps = max_mb * 0.9 * 8 * 1024 / duration
    video = int(total_kbps - audio_kbps)
    if video >= 8000:
        return None
    return max(300, video)


QSV_KBPS = 4000  # Intel Quick Sync target for a 1080p short (~30 MB a minute; it has no CRF; the size cap still applies)


@lru_cache(maxsize=1)
def h264_encoder() -> str:
    """Intel Quick Sync ("h264_qsv") when this PC's GPU can encode H.264 (3-4x faster than libx264 on a weak CPU),
    else libx264. CLIPVELLA_ENCODER=libx264 forces software encoding."""
    forced = os.environ.get("CLIPVELLA_ENCODER", "").strip()
    if forced:
        return forced
    try:
        proc = subprocess.run(
            [ffmpeg_bin(), "-v", "error", "-f", "lavfi", "-i", "testsrc2=size=1280x720:rate=30:duration=0.5",
             "-c:v", "h264_qsv", "-f", "null", "-"],
            capture_output=True, timeout=30,
        )
        return "h264_qsv" if proc.returncode == 0 else "libx264"
    except (OSError, subprocess.TimeoutExpired, RuntimeError):
        return "libx264"


def video_codec_args(encoder: str, cap: int | None) -> list[str]:
    if encoder == "h264_qsv":
        target = min(cap, QSV_KBPS) if cap else QSV_KBPS
        peak = cap or QSV_KBPS * 2
        return ["-c:v", "h264_qsv", "-preset", "veryfast", "-b:v", f"{target}k", "-maxrate", f"{peak}k", "-bufsize", f"{peak * 2}k"]
    rate = ["-maxrate", f"{cap}k", "-bufsize", f"{cap * 2}k"] if cap else []
    return ["-c:v", "libx264", "-preset", "veryfast", "-crf", "23", *rate, "-pix_fmt", "yuv420p"]


def cut_clip_args(
    src: Path | str, dst: Path, start: float, end: float, aspect: str, src_w: int, src_h: int, subtitles: Path | None = None, max_mb: float | None = None,
    audio: str | None = None, headers: str | None = None, fps: int | None = None, encoder: str = "libx264",
) -> list[str]:
    """One encode. `src` may be a stream URL; `audio` is a separate audio stream URL (DASH/HLS), both seeked to `start`."""
    vf = crop_filter(aspect, src_w, src_h) + ",setsar=1"
    if fps:
        vf = f"fps='min({fps},source_fps)'," + vf
    if subtitles is not None:
        # referenced by bare file name; run() is called with cwd=subtitles.parent (avoids Windows path escaping).
        # cut_clip stages the bundled fonts in subtitles.parent/fonts first.
        vf += f",subtitles={subtitles.name}:fontsdir=fonts"
    cap = video_kbps_cap(end - start, max_mb)
    head = ["-headers", headers] if headers else []
    inputs = [*head, "-ss", f"{start:.3f}", "-i", str(src)]
    maps: list[str] = []
    if audio:
        inputs += [*head, "-ss", f"{start:.3f}", "-i", audio]
        maps = ["-map", "0:v:0", "-map", "1:a:0"]
    return [
        ffmpeg_bin() if shutil.which("ffmpeg") else "ffmpeg",
        "-y", *inputs, "-t", f"{max(0.1, end - start):.3f}", *maps,
        "-vf", vf,
        *video_codec_args(encoder, cap),
        "-c:a", "aac", "-b:a", f"{AUDIO_KBPS}k", "-movflags", "+faststart",
        str(dst),
    ]


def cut_clip(
    src: Path | str, dst: Path, start: float, end: float, aspect: str, info: MediaInfo, subtitles: Path | None = None, max_mb: float | None = None,
    audio: str | None = None, headers: str | None = None, fps: int | None = None,
) -> Path:
    src = src.resolve() if isinstance(src, Path) else src
    encoder = h264_encoder()
    if subtitles is not None:
        stage_fonts(subtitles.parent)
    args = cut_clip_args(src, dst.resolve(), start, end, aspect, info.width, info.height, subtitles, max_mb, audio, headers, fps, encoder)
    args[0] = ffmpeg_bin()
    try:
        run(args, cwd=subtitles.parent if subtitles else None)
    except RuntimeError:
        if encoder == "libx264":
            raise
        # the GPU encoder can fail on odd inputs: retry this clip in software
        args = cut_clip_args(src, dst.resolve(), start, end, aspect, info.width, info.height, subtitles, max_mb, audio, headers, fps)
        args[0] = ffmpeg_bin()
        run(args, cwd=subtitles.parent if subtitles else None)
    return dst


def extract_audio(src: Path, dst_ogg: Path, dst_wav: Path | None = None) -> Path:
    """16 kHz mono Opus for Whisper (small upload) and optionally 16 kHz mono WAV for VAD."""
    run([ffmpeg_bin(), "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-c:a", "libopus", "-b:a", "24k", str(dst_ogg)])
    if dst_wav is not None:
        run([ffmpeg_bin(), "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", str(dst_wav)])
    return dst_ogg


def store_audio(src: Path, dst_ogg: Path, max_kbps: float = 100.0) -> Path:
    """Opus audio straight into Ogg without re-encoding (seconds instead of many minutes on a slow PC).

    Re-encodes to 24 kbps mono only when the source isn't Opus or is too big for the transcription upload limit.
    """
    try:
        run([ffmpeg_bin(), "-y", "-i", str(src), "-vn", "-map", "0:a:0", "-c:a", "copy", str(dst_ogg)])
        seconds = audio_duration(dst_ogg)
        if seconds > 0 and dst_ogg.stat().st_size * 8 / 1000 / seconds <= max_kbps:
            return dst_ogg
    except RuntimeError:
        pass
    return extract_audio(src, dst_ogg)


def to_wav(src: Path, dst_wav: Path) -> Path:
    """16 kHz mono WAV (speech detection reads this)."""
    run([ffmpeg_bin(), "-y", "-i", str(src), "-vn", "-ac", "1", "-ar", "16000", "-f", "wav", str(dst_wav)])
    return dst_wav


def split_audio(src: Path, duration: float, chunk: float, overlap: float, outdir: Path) -> list[tuple[float, Path]]:
    """Cuts audio into overlapping pieces; returns (offset, path) pairs."""
    if duration <= chunk:
        return [(0.0, src)]
    out: list[tuple[float, Path]] = []
    offset, i = 0.0, 0
    while offset < duration:
        piece = outdir / f"chunk{i:03d}.ogg"
        run([ffmpeg_bin(), "-y", "-ss", f"{offset:.3f}", "-i", str(src), "-t", f"{chunk:.3f}", "-c", "copy", str(piece)])
        out.append((offset, piece))
        offset += chunk - overlap
        i += 1
    return out


def thumbnail(src: Path, dst: Path, at: float, width: int = 480) -> Path:
    run([ffmpeg_bin(), "-y", "-ss", f"{max(0.0, at):.3f}", "-i", str(src), "-frames:v", "1", "-vf", f"scale={width}:-2", "-q:v", "3", str(dst)])
    return dst


def fit_video_args(src: Path, dst: Path, duration: float, max_mb: float, max_height: int = 720) -> list[str]:
    """Re-encodes to H.264/AAC MP4 at most max_height tall, with a bitrate that keeps the file under max_mb."""
    cap = video_kbps_cap(duration, max_mb) or 4000
    audio = AUDIO_KBPS if cap > 600 else 64
    cap = video_kbps_cap(duration, max_mb, audio) or cap
    return [
        ffmpeg_bin() if shutil.which("ffmpeg") else "ffmpeg",
        "-y", "-i", str(src),
        "-vf", f"scale=-2:'min({max_height},ih)',setsar=1",
        "-c:v", "libx264", "-preset", "veryfast", "-crf", "23", "-maxrate", f"{cap}k", "-bufsize", f"{cap * 2}k", "-pix_fmt", "yuv420p",
        "-c:a", "aac", "-b:a", f"{audio}k", "-movflags", "+faststart",
        str(dst),
    ]


def fit_video(src: Path, dst: Path, duration: float, max_mb: float, max_height: int = 720) -> Path:
    args = fit_video_args(src, dst, duration, max_mb, max_height)
    args[0] = ffmpeg_bin()
    run(args)
    return dst
