"""check_link job: a few-second metadata check (no download) so the Clipper can validate a link before clipping.

A refusal is a normal result ({"ok": False, "reason": ...}), not a failed job.
"""

from __future__ import annotations

from ..loop import JobContext
from ..media.fetch import FetchError
from .common import Deps
from .import_url import check_link as check_supported_link
from .import_url import plain_error, refusal_reason

SHORT_LIMIT_S = 600.0


def run(job: dict, ctx: JobContext, deps: Deps) -> dict:
    url = str(job["input"].get("url", "")).strip()
    out: dict = {"ok": False, "reason": None, "title": None, "duration": None, "channel": None, "thumbnail": None, "live_status": None, "long": False}
    try:
        check_supported_link(url)
    except RuntimeError as e:
        return {**out, "reason": str(e)}
    if deps.fetcher is None:
        return {**out, "reason": "Link import isn't available on this worker (yt-dlp isn't installed)."}
    ctx.report(30, "Checking link")
    try:
        info = deps.fetcher.probe(url)
    except FetchError as e:
        return {**out, "reason": plain_error(str(e))}
    duration = info.get("duration")
    out.update(
        title=info.get("title"),
        duration=float(duration) if duration else None,
        channel=info.get("uploader") or info.get("channel"),
        thumbnail=info.get("thumbnail"),
        live_status=info.get("live_status"),
        long=bool(duration and float(duration) > SHORT_LIMIT_S),
    )
    reason = refusal_reason(info)
    return {**out, "ok": reason is None, "reason": reason}
