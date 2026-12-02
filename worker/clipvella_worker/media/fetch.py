"""Downloads a public video from a supported platform link with yt-dlp (runs only on the worker)."""

from __future__ import annotations

from pathlib import Path
from typing import Any, Callable


class FetchError(RuntimeError):
    """The platform refused or the link couldn't be read; the message is mapped to plain words by the pipeline."""


# ≤720p, H.264 + AAC in MP4 when the platform offers it (plays everywhere and rarely needs re-encoding)
FORMAT = "bv*[height<=720][vcodec^=avc1]+ba[ext=m4a]/b[height<=720][ext=mp4]/bv*[height<=720]+ba/b[height<=720]/b"


def _base_options() -> dict[str, Any]:
    from .ffmpeg import ffmpeg_bin

    return {
        "quiet": True,
        "no_warnings": True,
        "noplaylist": True,
        "noprogress": True,
        # never use browser cookies or accounts: only what anyone can watch without signing in
        "cookiefile": None,
        "ffmpeg_location": str(Path(ffmpeg_bin()).parent),
        "socket_timeout": 30,
        "retries": 3,
    }


def audio_options(workdir: Path) -> dict[str, Any]:
    """Audio only: a long stream's audio is tens of MB instead of gigabytes of video."""
    # ~50-70 kbps Opus is plenty for speech and can be stored and sent to Whisper without re-encoding
    fmt = "bestaudio[acodec=opus][abr<=80]/bestaudio[abr<=80]/bestaudio/best"
    return {**_base_options(), "format": fmt, "outtmpl": str(workdir / "audio.%(ext)s")}


def stream_format(h: int = 1080) -> str:
    # HLS first: it seeks straight to the right segment, while plain DASH reads everything before the cut
    # (over 10 minutes per clip an hour into a long stream). Falls back to the usual formats elsewhere.
    return (
        f"bv*[height<={h}][vcodec^=avc1][protocol^=m3u8]+ba[protocol^=m3u8]/"
        f"bv*[height<={h}][vcodec^=avc1]+ba[ext=m4a]/b[height<={h}][ext=mp4]/bv*[height<={h}]+ba/b[height<={h}]/b"
    )


def _headers(fmt: dict[str, Any]) -> str | None:
    h = fmt.get("http_headers") or {}
    return "".join(f"{k}: {v}\r\n" for k, v in h.items()) or None


def stream_from_info(info: dict[str, Any]) -> dict[str, Any]:
    """The direct video (and separate audio) URLs yt-dlp picked, for FFmpeg to read just the needed seconds."""
    parts = info.get("requested_formats") or [info]
    video = next((f for f in parts if f.get("vcodec") not in (None, "none")), parts[0])
    # the other part is the audio (HLS audio formats often don't name their codec)
    audio = next((f for f in parts if f is not video and f.get("vcodec") in (None, "none")), None)
    if not video.get("url") or not video.get("width") or not video.get("height"):
        raise FetchError("No direct stream for this video.")
    return {"video": video["url"], "audio": audio["url"] if audio else None, "headers": _headers(video),
            "width": int(video["width"]), "height": int(video["height"])}


def section_options(start: float, end: float, workdir: Path, max_height: int = 1080) -> dict[str, Any]:
    """Only [start, end] of the video (callers add their own padding); start is clamped at 0."""
    import yt_dlp.utils

    start = max(0.0, float(start))
    return {
        **_base_options(),
        "format": stream_format(max_height),
        "merge_output_format": "mp4",
        "download_ranges": yt_dlp.utils.download_range_func(None, [(start, float(end))]),
        "force_keyframes_at_cuts": True,
        # the exact cut needs a re-encode; it's an intermediate file, so favour speed (the clip render encodes again)
        "external_downloader_args": {"ffmpeg_o": ["-preset", "ultrafast", "-crf", "18"]},
        "outtmpl": str(workdir / f"section-{int(start * 1000)}.%(ext)s"),
    }


def _run(url: str, opts: dict[str, Any], workdir: Path, pattern: str) -> Path:
    import yt_dlp

    try:
        with yt_dlp.YoutubeDL(opts) as ydl:
            info = ydl.extract_info(url, download=True)
            path = Path(ydl.prepare_filename(info))
    except yt_dlp.utils.DownloadError as e:
        raise FetchError(str(e)) from e
    if path.exists():
        return path
    found = sorted(workdir.glob(pattern))
    if not found:
        raise FetchError("The download finished but no file was produced.")
    return found[0]


class YtDlpFetcher:
    def probe(self, url: str) -> dict[str, Any]:
        import yt_dlp

        try:
            with yt_dlp.YoutubeDL(_base_options()) as ydl:
                return ydl.extract_info(url, download=False, process=False) or {}
        except yt_dlp.utils.DownloadError as e:
            raise FetchError(str(e)) from e

    def download(self, url: str, workdir: Path, progress: Callable[[float], None]) -> Path:
        import yt_dlp

        def hook(d: dict[str, Any]) -> None:
            if d.get("status") == "downloading":
                total = d.get("total_bytes") or d.get("total_bytes_estimate")
                if total:
                    progress(min(1.0, d.get("downloaded_bytes", 0) / total))

        opts = {
            **_base_options(),
            "format": FORMAT,
            "merge_output_format": "mp4",
            "outtmpl": str(workdir / "download.%(ext)s"),
            "progress_hooks": [hook],
        }
        try:
            with yt_dlp.YoutubeDL(opts) as ydl:
                info = ydl.extract_info(url, download=True)
                path = Path(ydl.prepare_filename(info))
        except yt_dlp.utils.DownloadError as e:
            raise FetchError(str(e)) from e
        if not path.exists():  # merged output changes the extension
            found = sorted(workdir.glob("download.*"))
            if not found:
                raise FetchError("The download finished but no video file was produced.")
            path = found[0]
        return path

    def download_audio(self, url: str, workdir: Path, progress: Callable[[float], None]) -> Path:
        def hook(d: dict[str, Any]) -> None:
            total = d.get("total_bytes") or d.get("total_bytes_estimate")
            if d.get("status") == "downloading" and total:
                progress(min(1.0, d.get("downloaded_bytes", 0) / total))

        return _run(url, {**audio_options(workdir), "progress_hooks": [hook]}, workdir, "audio.*")

    def stream(self, url: str, max_height: int = 1080) -> dict[str, Any]:
        """Direct stream URLs (they expire after a few hours, so fetch them once per job)."""
        import yt_dlp

        try:
            with yt_dlp.YoutubeDL({**_base_options(), "format": stream_format(max_height)}) as ydl:
                return stream_from_info(ydl.extract_info(url, download=False) or {})
        except yt_dlp.utils.DownloadError as e:
            raise FetchError(str(e)) from e

    def download_section(self, url: str, start: float, end: float, workdir: Path, max_height: int = 1080) -> Path:
        return _run(url, section_options(start, end, workdir, max_height), workdir, f"section-{int(max(0.0, start) * 1000)}.*")
