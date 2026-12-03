"""Paste a link, get clips: download option builders, the quick check job, and the clip_link pipeline."""



from clipvella_worker.loop import JobContext
from clipvella_worker.media import fetch
from clipvella_worker.pipelines import check_link
from clipvella_worker.pipelines.common import Deps
from test_import import INFO, FakeFetcher
from test_pipelines import FakeDb

URL = "https://www.youtube.com/watch?v=dQw4w9WgXcQ"


def _ranges(opts):
    return list(opts["download_ranges"]({}, None))


def test_section_options_clamp_start_and_cap_height(tmp_path):
    opts = fetch.section_options(-1.0, 33.0, tmp_path, 1080)
    assert [(r["start_time"], r["end_time"]) for r in _ranges(opts)] == [(0.0, 33.0)]
    assert "height<=1080" in opts["format"]
    assert opts["force_keyframes_at_cuts"] is True
    # HLS first (seeks straight to the cut), with a plain-format fallback
    assert opts["format"].startswith("bv*[height<=1080][vcodec^=avc1][protocol^=m3u8]+ba[protocol^=m3u8]/")
    assert "+ba[ext=m4a]/" in opts["format"]
    assert opts["external_downloader_args"]["ffmpeg_o"][:2] == ["-preset", "ultrafast"]


def test_audio_options_audio_only(tmp_path):
    opts = fetch.audio_options(tmp_path)
    assert opts["format"].startswith("bestaudio")
    assert str(tmp_path) in opts["outtmpl"]


def _check(tmp_path, info):
    deps = Deps(db=FakeDb(), storage=None, fetcher=FakeFetcher(info))
    work = tmp_path / "w"
    work.mkdir()
    job = {"id": "j", "type": "check_link", "owner_id": "u1", "input": {"url": URL}}
    return check_link.run(job, JobContext(workdir=work), deps)


def test_check_link_reports_reason_without_failing(tmp_path):
    out = _check(tmp_path, {**INFO, "live_status": "is_live"})
    assert out["ok"] is False
    assert "Live streams" in out["reason"]


def test_check_link_ok_for_ended_stream(tmp_path):
    out = _check(tmp_path, {**INFO, "live_status": "was_live", "duration": 7200, "uploader": "Blender", "thumbnail": "https://i.ytimg.com/x.jpg"})
    assert out["ok"] is True and out["reason"] is None
    assert out["long"] is True and out["duration"] == 7200
    assert out["channel"] == "Blender" and out["live_status"] == "was_live"


def test_check_link_refuses_unsupported_site(tmp_path):
    deps = Deps(db=FakeDb(), storage=None, fetcher=FakeFetcher(INFO))
    work = tmp_path / "w"
    work.mkdir()
    out = check_link.run({"id": "j", "type": "check_link", "owner_id": "u1", "input": {"url": "https://vimeo.com/1"}}, JobContext(workdir=work), deps)
    assert out["ok"] is False and "TikTok, YouTube and Facebook" in out["reason"]
    assert not deps.fetcher.downloaded




# ---------------- clip_link pipeline ----------------

import shutil  # noqa: E402

import pytest  # noqa: E402

from clipvella_worker.ai.base import RawMoment, Segment, Transcript, Word  # noqa: E402
from clipvella_worker.loop import settle_job  # noqa: E402
from clipvella_worker.media.fetch import FetchError  # noqa: E402
from clipvella_worker.pipelines import clip_link  # noqa: E402
from test_pipelines import FakeHighlights, FakeStorage, needs_ffmpeg, test_video  # noqa: E402,F401


class FakeLinkFetcher:
    def __init__(self, info, video, fail_sections=False):
        self.info, self.video, self.fail_sections = info, video, fail_sections
        self.calls = {"download": 0, "audio": 0, "sections": []}

    def probe(self, url):
        return self.info

    def download(self, url, workdir, progress):
        self.calls["download"] += 1
        dest = workdir / "download.mp4"
        shutil.copy(self.video, dest)
        return dest

    def download_audio(self, url, workdir, progress):
        self.calls["audio"] += 1
        progress(1.0)
        dest = workdir / "audio.mp4"
        shutil.copy(self.video, dest)
        return dest

    def download_section(self, url, start, end, workdir, max_height=1080):
        self.calls["sections"].append((start, end))
        if self.fail_sections:
            raise FetchError("ERROR: [youtube] x: this site does not support download ranges")
        dest = workdir / f"section-{int(start * 1000)}.mp4"
        shutil.copy(self.video, dest)
        return dest


class CountingTranscriber:
    def __init__(self, words):
        self.words, self.calls = words, 0

    def transcribe(self, audio, language):
        self.calls += 1
        return Transcript(self.words, [Segment(w.text, w.start, w.end) for w in self.words], "en", "fake", "fake")


LONG_WORDS = [Word("big", 1000.5, 1001.0), Word("moment", 1001.2, 1001.8), Word("second", 2000.5, 2001.0), Word("one", 2001.2, 2001.6)]
LONG_MOMENTS = [RawMoment(1000.0, 1030.0, title="First", score=90), RawMoment(2000.0, 2030.0, title="Second", score=80)]


def link_setup(tmp_path, video, duration, moments=LONG_MOMENTS, attempts=1, fail_sections=False, language=None):
    db = FakeDb()
    project = db.add("projects", {"owner_id": "u1", "name": "Importing video", "kind": "clip", "status": "processing", "settings": {}, "link": {"url": URL, "platform": "youtube"}})
    fetcher = FakeLinkFetcher({**INFO, "duration": duration, "title": "Weekly stream", "thumbnail": "https://i.ytimg.com/t.jpg"}, video, fail_sections)
    deps = Deps(db=db, storage=FakeStorage(tmp_path, video), transcriber=CountingTranscriber(LONG_WORDS), highlights=FakeHighlights(moments), fetcher=fetcher)
    job = {
        "id": "j1", "type": "clip_link", "owner_id": "u1", "project_id": project["id"], "attempts": attempts, "created_at": "2026-11-26T10:00:00+00:00",
        "input": {"project_id": project["id"], "url": URL, "platform": "youtube", "rights_confirmed": True, "count": 2, "length": "30",
                  "aspect": "9:16", "subtitles": True, "language": language, "caption_style": None},
    }
    work = tmp_path / f"work{attempts}"
    work.mkdir(exist_ok=True)
    return db, deps, job, JobContext(workdir=work), project


def audio_path(pid, url=URL):
    return clip_link.audio_path("u1", pid, url)


@needs_ffmpeg
def test_short_link_imports_then_clips(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 6, moments=[RawMoment(1.0, 4.0, title="Intro", score=80)])
    out = clip_link.run(job, ctx, deps)
    p = db.one("projects", project["id"])
    assert out["long"] is False and out["clips"] >= 1
    assert p["source_asset_id"] and db.one("media_assets", p["source_asset_id"])["kind"] == "upload"
    assert deps.fetcher.calls["audio"] == 0 and deps.fetcher.calls["sections"] == []


@needs_ffmpeg
def test_long_link_audio_first(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600)
    out = clip_link.run(job, ctx, deps)
    pid = project["id"]
    [audio] = [a for a in db.tables["media_assets"].values() if a.get("kind") == "audio"]
    assert (audio["bucket"], audio["path"]) == ("media", audio_path(pid))
    p = db.one("projects", pid)
    assert not p.get("source_asset_id")
    assert p["status"] == "ready" and p["name"] == "Weekly stream"
    assert p["link"]["duration"] == 3600 and p["link"]["thumbnail"] == "https://i.ytimg.com/t.jpg" and p["link"]["url"] == URL
    # clip starts snap to where speech starts (Whisper segments at 1000.5 and 2000.5)
    assert deps.fetcher.calls["sections"] == [(998.5, 1032.0), (1998.5, 2032.0)]
    assert deps.fetcher.calls["download"] == 0
    clips = list(db.tables["clips"].values())
    assert len(clips) == 2 and all(c["status"] == "ready" and c["source_asset_id"] == audio["id"] for c in clips)
    assert out == {"clips": 2, "failed": 0, "duration": 3600.0, "long": True}


def _seed_long(db, pid, words=LONG_WORDS, language="en"):
    audio = db.add("media_assets", {"owner_id": "u1", "kind": "audio", "bucket": "media", "path": audio_path(pid), "size_bytes": 1000, "status": "ready"})
    db.add("transcripts", {"owner_id": "u1", "asset_id": audio["id"], "project_id": pid, "provider": "fake", "model": "fake", "language": language,
                           "text": "", "segments": [{"text": w.text, "start": w.start, "end": w.end} for w in words],
                           "words": [{"text": w.text, "start": w.start, "end": w.end} for w in words], "created_at": "2026-11-26T00:00:00Z"})
    return audio


@needs_ffmpeg
def test_resume_skips_finished_work(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, attempts=2)
    pid = project["id"]
    audio = _seed_long(db, pid)
    done = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 1000.0, "end_s": 1030.0, "title": "First",
                            "status": "ready", "output_asset_id": "existing-video", "created_at": "2026-11-26T10:05:00+00:00"})
    todo = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 2000.0, "end_s": 2030.0, "title": "Second",
                            "status": "rendering", "created_at": "2026-11-26T10:05:00+00:00"})
    clip_link.run(job, ctx, deps)
    assert deps.fetcher.calls["audio"] == 0 and deps.transcriber.calls == 0
    assert db.one("clips", done["id"])["output_asset_id"] == "existing-video"
    assert db.one("clips", todo["id"])["status"] == "ready"
    assert deps.fetcher.calls["sections"] == [(1998.0, 2032.0)]


@needs_ffmpeg
def test_regenerate_reuses_transcript(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, attempts=1)
    pid = project["id"]
    audio = _seed_long(db, pid)
    old = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 10.0, "end_s": 40.0, "title": "Old", "status": "ready",
                           "created_at": "2026-11-26T09:00:00+00:00"})
    clip_link.run(job, ctx, deps)
    assert deps.fetcher.calls["audio"] == 0 and deps.transcriber.calls == 0
    assert old["id"] not in db.tables["clips"]
    assert sorted(c["title"] for c in db.tables["clips"].values()) == ["First", "Second"]


@needs_ffmpeg
def test_language_change_retranscribes(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, language="fr")
    _seed_long(db, project["id"], language="en")
    clip_link.run(job, ctx, deps)
    assert deps.transcriber.calls == 1 and deps.fetcher.calls["audio"] == 0


@needs_ffmpeg
def test_section_failure_falls_back_for_30_min_videos(tmp_path, test_video):
    import subprocess

    from test_pipelines import FFMPEG

    looped = tmp_path / "looped.mp4"  # 60 s stand-in for the full download
    subprocess.run([FFMPEG, "-y", "-stream_loop", "9", "-i", str(test_video), "-c", "copy", str(looped)], check=True, capture_output=True)
    moments = [RawMoment(1.0, 28.0, title="A", score=90), RawMoment(30.0, 57.0, title="B", score=80)]
    db, deps, job, ctx, project = link_setup(tmp_path, looped, 1500, moments=moments, fail_sections=True)
    deps.transcriber.words = [Word("a", 1.5, 2.0), Word("b", 30.5, 31.0)]
    out = clip_link.run(job, ctx, deps)
    assert deps.fetcher.calls["download"] == 1
    assert out["clips"] == 2


@needs_ffmpeg
def test_section_failure_on_long_video_fails_clips_plainly(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, fail_sections=True)
    with pytest.raises(RuntimeError, match="None of the clips could be rendered"):
        clip_link.run(job, ctx, deps)
    errors = {c["error"] for c in db.tables["clips"].values()}
    assert all(e and e.startswith("The platform refused the download") for e in errors)
    assert deps.fetcher.calls["download"] == 0


def test_settle_clip_link_failure():
    db = FakeDb()
    p = db.add("projects", {"owner_id": "u1", "status": "processing"})
    c = db.add("clips", {"owner_id": "u1", "project_id": p["id"], "status": "pending"})
    settle_job(db, {"id": "j", "type": "clip_link", "project_id": p["id"], "input": {"project_id": p["id"]}})
    assert db.one("clips", c["id"])["status"] == "failed"
    assert db.one("projects", p["id"])["status"] == "draft"


def test_settle_clip_link_keeps_project_with_ready_clips():
    db = FakeDb()
    p = db.add("projects", {"owner_id": "u1", "status": "processing"})
    db.add("clips", {"owner_id": "u1", "project_id": p["id"], "status": "ready"})
    settle_job(db, {"id": "j", "type": "clip_link", "project_id": p["id"], "input": {"project_id": p["id"]}})
    assert db.one("projects", p["id"])["status"] == "ready"

from pathlib import Path  # noqa: E402


# ---------------- re-trim a long-video clip (render_clip) ----------------


def _long_clip(tmp_path, video):
    db, deps, job, ctx, project = link_setup(tmp_path, video, 3600)
    pid = project["id"]
    db.update("projects", pid, {"link": {"url": URL, "platform": "youtube", "duration": 3600.0}, "settings": {"clipper": {"aspect": "9:16"}}})
    audio = _seed_long(db, pid)
    clip = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 1200.0, "end_s": 1230.0, "title": "Old",
                            "status": "ready", "output_asset_id": "existing"})
    return db, deps, ctx, clip


@needs_ffmpeg
def test_retrim_long_clip_downloads_section(tmp_path, test_video):
    from clipvella_worker.pipelines import clips

    db, deps, ctx, clip = _long_clip(tmp_path, test_video)
    job = {"id": "r1", "type": "render_clip", "owner_id": "u1", "input": {"clip_id": clip["id"], "start_s": 1205.0, "end_s": 1240.0, "subtitles": False}}
    out = clips.run_render_clip(job, ctx, deps)
    assert deps.fetcher.calls["sections"] == [(1203.0, 1242.0)]
    saved = db.one("clips", clip["id"])
    assert (saved["start_s"], saved["end_s"], saved["status"]) == (1205.0, 1240.0, "ready")
    assert out["start_s"] == 1205.0


def test_retrim_long_clip_past_the_end_is_refused(tmp_path):
    from clipvella_worker.pipelines import clips

    db, deps, ctx, clip = _long_clip(tmp_path, Path("unused.mp4"))
    job = {"id": "r2", "type": "render_clip", "owner_id": "u1", "input": {"clip_id": clip["id"], "start_s": 3590.0, "end_s": 3700.0, "subtitles": False}}
    with pytest.raises(RuntimeError, match="only 3600.0s long"):
        clips.run_render_clip(job, ctx, deps)
    assert deps.fetcher.calls["sections"] == []
    saved = db.one("clips", clip["id"])
    assert (saved["start_s"], saved["status"]) == (1200.0, "ready")


# ---------------- final-review fixes ----------------

OTHER_URL = "https://www.youtube.com/watch?v=aaaaaaaaaaa"


@needs_ffmpeg
def test_different_link_on_same_project_downloads_fresh_audio(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600)
    pid = project["id"]
    _seed_long(db, pid, words=[Word("old", 1000.5, 1001.0)], language="en")
    # the stored audio + transcript belong to another video
    for a in db.tables["media_assets"].values():
        if a.get("kind") == "audio":
            a["path"] = audio_path(pid, OTHER_URL)
    clip_link.run(job, ctx, deps)
    assert deps.fetcher.calls["audio"] == 1 and deps.transcriber.calls == 1
    assert any(a.get("path") == audio_path(pid) for a in db.tables["media_assets"].values())


@needs_ffmpeg
def test_resume_with_every_clip_ready_succeeds(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, attempts=2)
    pid = project["id"]
    audio = _seed_long(db, pid)
    for start in (1000.0, 2000.0):
        db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": start, "end_s": start + 30, "title": "T",
                         "status": "ready", "output_asset_id": "x", "created_at": "2026-11-26T10:05:00+00:00"})
    out = clip_link.run(job, ctx, deps)
    assert out["clips"] == 2 and out["failed"] == 0
    assert deps.fetcher.calls["sections"] == []


@needs_ffmpeg
def test_resume_where_the_rest_hit_storage_full_still_succeeds(tmp_path, test_video, monkeypatch):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, attempts=2)
    pid = project["id"]
    audio = _seed_long(db, pid)
    db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 1000.0, "end_s": 1030.0, "title": "Saved",
                     "status": "ready", "output_asset_id": "x", "created_at": "2026-11-26T10:05:00+00:00"})
    left = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 2000.0, "end_s": 2030.0, "title": "Left",
                            "status": "pending", "created_at": "2026-11-26T10:05:00+00:00"})
    monkeypatch.setenv("STORAGE_LIMIT_BYTES", "1")
    out = clip_link.run(job, ctx, deps)
    assert out["clips"] == 1 and out["failed"] == 1
    assert db.one("clips", left["id"])["error"] == "Storage is full — delete old projects to save more clips"


@needs_ffmpeg
def test_crashed_regenerate_does_not_resume_previous_runs_clips(tmp_path, test_video):
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, attempts=2)
    pid = project["id"]
    audio = _seed_long(db, pid)
    old = db.add("clips", {"owner_id": "u1", "project_id": pid, "source_asset_id": audio["id"], "start_s": 10.0, "end_s": 40.0, "title": "Old",
                           "status": "ready", "created_at": "2026-11-26T09:00:00+00:00"})
    clip_link.run(job, ctx, deps)
    assert old["id"] not in db.tables["clips"]
    assert sorted(c["title"] for c in db.tables["clips"].values()) == ["First", "Second"]


def test_retrim_refuses_links_outside_supported_platforms(tmp_path):
    from clipvella_worker.pipelines import clips

    db, deps, ctx, clip = _long_clip(tmp_path, Path("unused.mp4"))
    db.update("projects", clip["project_id"], {"link": {"url": "http://169.254.169.254/latest", "duration": 3600.0}})
    job = {"id": "r3", "type": "render_clip", "owner_id": "u1", "input": {"clip_id": clip["id"], "start_s": 1205.0, "end_s": 1240.0, "subtitles": False}}
    with pytest.raises(RuntimeError, match="TikTok, YouTube and Facebook"):
        clips.run_render_clip(job, ctx, deps)
    assert deps.fetcher.calls["sections"] == []


# ---------------- speed: copy audio, single-pass clips from the stream ----------------


def test_cut_clip_args_reads_two_streams_with_headers_and_caps_fps():
    from clipvella_worker.media.ffmpeg import cut_clip_args

    args = cut_clip_args("https://v/x.m3u8", Path("o.mp4"), 100.0, 130.0, "9:16", 1920, 1080,
                         audio="https://a/x.m3u8", headers="User-Agent: X\r\n", fps=30)
    i = args.index("-i")
    assert args[i - 2: i + 2] == ["-ss", "100.000", "-i", "https://v/x.m3u8"]
    assert args.count("-headers") == 2 and args.count("-ss") == 2
    assert args[args.index("-map") + 1] == "0:v:0" and "1:a:0" in args
    assert args[args.index("-t") + 1] == "30.000"
    assert args[args.index("-vf") + 1].startswith("fps='min(30,source_fps)',")


def test_stream_from_info_picks_video_and_audio_urls():
    info = {"requested_formats": [
        {"url": "https://v", "vcodec": "avc1", "acodec": "none", "width": 1920, "height": 1080, "http_headers": {"User-Agent": "UA"}},
        {"url": "https://a", "vcodec": None, "acodec": None},  # HLS audio: codec not named
    ]}
    s = fetch.stream_from_info(info)
    assert (s["video"], s["audio"], s["width"], s["height"]) == ("https://v", "https://a", 1920, 1080)
    assert s["headers"] == "User-Agent: UA\r\n"
    with pytest.raises(FetchError):
        fetch.stream_from_info({"url": "https://x", "vcodec": "avc1"})


@needs_ffmpeg
def test_store_audio_copies_opus_and_reencodes_other_codecs(tmp_path, test_video):
    from clipvella_worker.media import ffmpeg

    opus = ffmpeg.extract_audio(test_video, tmp_path / "in.ogg")
    out = ffmpeg.store_audio(opus, tmp_path / "copy.ogg")
    assert out.stat().st_size == pytest.approx(opus.stat().st_size, rel=0.05)
    other = ffmpeg.store_audio(test_video, tmp_path / "other.ogg")  # AAC can't go into Ogg as-is
    assert ffmpeg.audio_duration(other) > 0


class StreamFetcher(FakeLinkFetcher):
    def __init__(self, *a, **k):
        super().__init__(*a, **k)
        self.streams = 0

    def stream(self, url, max_height=1080):
        from clipvella_worker.media import ffmpeg

        self.streams += 1
        info = ffmpeg.probe(self.video)
        return {"video": str(self.video), "audio": str(self.video), "headers": None, "width": info.width, "height": info.height}


@needs_ffmpeg
def test_long_link_renders_clips_straight_from_the_stream(tmp_path, test_video):
    moments = [RawMoment(1.0, 4.0, title="A", score=90), RawMoment(2.0, 5.0, title="B", score=80)]
    db, deps, job, ctx, project = link_setup(tmp_path, test_video, 3600, moments=moments)
    deps.fetcher = StreamFetcher(deps.fetcher.info, test_video)
    out = clip_link.run(job, ctx, deps)
    assert out["clips"] >= 1 and deps.fetcher.streams == 1
    assert deps.fetcher.calls["sections"] == []
    ready = [c for c in db.tables["clips"].values() if c["status"] == "ready"]
    asset = db.one("media_assets", ready[0]["output_asset_id"])
    assert (asset["width"], asset["height"]) == (1080, 1920)


# ---------------- uploads overlap the next clip's encode ----------------


def _clips_db(n):
    db = FakeDb()
    return db, [db.add("clips", {"owner_id": "u1", "project_id": "p", "title": f"c{i}", "status": "pending"}) for i in range(n)]


def test_render_clips_uploads_in_background_while_next_clip_renders(tmp_path):
    import threading
    import time

    from clipvella_worker.pipelines.clips import render_clips

    db, clips = _clips_db(3)
    events, lock = [], threading.Lock()

    def log(e):
        with lock:
            events.append(e)

    def render(clip, i):
        log(f"render{i}")
        time.sleep(0.05)

        def save():
            log(f"save{i}-start")
            time.sleep(0.15)
            db.update("clips", clip["id"], {"status": "ready"})
            log(f"save{i}-end")

        return save

    assert render_clips(type("D", (), {"db": db})(), JobContext(workdir=tmp_path), clips, render, (60, 95)) == (3, 0)
    # clip 1 renders while clip 0 is still uploading
    assert events.index("render1") < events.index("save0-end")
    assert all(db.one("clips", c["id"])["status"] == "ready" for c in clips)


def test_background_upload_failure_marks_only_that_clip(tmp_path):
    from clipvella_worker.pipelines.clips import render_clips

    db, clips = _clips_db(3)

    def render(clip, i):
        def save():
            if i == 1:
                raise RuntimeError("upload broke")
            db.update("clips", clip["id"], {"status": "ready"})
        return save

    deps = type("D", (), {"db": db})()
    assert render_clips(deps, JobContext(workdir=tmp_path), clips, render, (60, 95)) == (2, 1)
    assert db.one("clips", clips[1]["id"])["error"] == "upload broke"


def test_storage_full_during_background_upload_stops_the_rest(tmp_path):
    from clipvella_worker.pipelines.clips import render_clips
    from clipvella_worker.pipelines.common import StorageFull

    db, clips = _clips_db(3)

    def render(clip, i):
        def save():
            if i == 1:
                raise StorageFull()
            db.update("clips", clip["id"], {"status": "ready"})
        return save

    deps = type("D", (), {"db": db})()
    assert render_clips(deps, JobContext(workdir=tmp_path), clips, render, (60, 95)) == (1, 2)
    assert [db.one("clips", c["id"])["status"] for c in clips] == ["ready", "failed", "failed"]
