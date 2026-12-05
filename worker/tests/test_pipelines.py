"""Pipeline tests with real FFmpeg on a generated video and fake DB / storage / AI providers."""

import shutil
import subprocess
import uuid
from pathlib import Path

import pytest

from clipvella_worker.ai.base import RawMoment, Segment, Transcript, Word
from clipvella_worker.loop import JobContext
from clipvella_worker.media import ffmpeg
from clipvella_worker.pipelines import clips, transcribe
from clipvella_worker.pipelines.common import Deps

try:
    FFMPEG = ffmpeg.ffmpeg_bin()
except RuntimeError:
    FFMPEG = None
needs_ffmpeg = pytest.mark.skipif(FFMPEG is None, reason="FFmpeg not installed")


@pytest.fixture(scope="session")
def test_video(tmp_path_factory) -> Path:
    out = tmp_path_factory.mktemp("media") / "test.mp4"
    subprocess.run(
        [FFMPEG, "-y", "-f", "lavfi", "-i", "testsrc=size=1280x720:rate=30:duration=6", "-f", "lavfi", "-i", "sine=frequency=440:duration=6",
         "-c:v", "libx264", "-pix_fmt", "yuv420p", "-c:a", "aac", "-shortest", str(out)],
        check=True, capture_output=True,
    )
    return out


class FakeDb:
    def __init__(self):
        self.tables: dict[str, dict[str, dict]] = {t: {} for t in ("media_assets", "projects", "clips", "transcripts")}

    def add(self, table, row):
        row = {"id": str(uuid.uuid4()), **row}
        self.tables[table][row["id"]] = row
        return row

    def one(self, table, row_id):
        return self.tables[table][row_id]

    def insert(self, table, row):
        return self.add(table, row)

    def update(self, table, row_id, patch):
        self.tables[table][row_id].update(patch)

    def select(self, table, order=None, **eq):
        return [r for r in self.tables[table].values() if all(r.get(k) == v for k, v in eq.items())]

    def delete(self, table, **eq):
        for r in self.select(table, **eq):
            del self.tables[table][r["id"]]

    def asset_in_use(self, asset_id, except_project=None):
        for p in self.tables["projects"].values():
            if p["id"] == except_project:
                continue
            if p.get("source_asset_id") == asset_id:
                return True
            if any(m.get("assetId") == asset_id for m in ((p.get("timeline") or {}).get("media") or [])):
                return True
        return False

    def owner_storage_bytes(self, owner_id):
        return sum(int(r.get("size_bytes") or 0) for r in self.tables["media_assets"].values() if r.get("owner_id") == owner_id)

    def upsert_asset(self, row):
        for r in self.tables["media_assets"].values():
            if r["bucket"] == row["bucket"] and r["path"] == row["path"]:
                r.update(row)
                return r
        return self.add("media_assets", row)


class FakeStorage:
    def __init__(self, root: Path, source: Path):
        self.root, self.source, self.objects = root, source, {}

    def download(self, bucket, path, dest):
        shutil.copy(self.source, dest)
        return dest

    def upload(self, bucket, path, src, content_type):
        from clipvella_worker.pipelines.common import ensure_fits

        ensure_fits(src)
        self.objects[(bucket, path)] = src.stat().st_size
        return src.stat().st_size

    def remove(self, bucket, paths):
        for p in paths:
            self.objects.pop((bucket, p), None)


class FakeTranscriber:
    def __init__(self, words):
        self.words = words

    def transcribe(self, audio, language):
        return Transcript(self.words, [Segment(" ".join(w.text for w in self.words), 0.0, 6.0)] if self.words else [], "en", "fake", "fake")


class FakeHighlights:
    def __init__(self, moments):
        self.moments = moments

    def find_moments(self, transcript, scenes, duration, count, min_len, max_len):
        return self.moments


def setup(tmp_path, test_video, words, moments):
    db = FakeDb()
    asset = db.add("media_assets", {"owner_id": "u1", "bucket": "uploads", "path": "u1/uploads/a/test.mp4", "file_name": "test.mp4"})
    project = db.add("projects", {"owner_id": "u1", "aspect": "9:16", "settings": {}})
    deps = Deps(db=db, storage=FakeStorage(tmp_path, test_video), transcriber=FakeTranscriber(words), highlights=FakeHighlights(moments))
    job = {"id": "j1", "owner_id": "u1", "input": {"project_id": project["id"], "asset_id": asset["id"], "count": 3, "length": "15-30", "aspect": "9:16", "subtitles": True, "language": None}}
    work = tmp_path / "work"
    work.mkdir()
    return db, deps, job, JobContext(workdir=work), project


WORDS = [Word("hello", 0.2, 0.6), Word("clip", 0.7, 1.1), Word("forge", 1.2, 1.6), Word("works", 3.0, 3.5)]


@needs_ffmpeg
def test_no_speech_fails(tmp_path, test_video):
    db, deps, job, ctx, _ = setup(tmp_path, test_video, [], [])
    with pytest.raises(RuntimeError, match="No speech found in this video"):
        clips.run_analyze(job, ctx, deps)


@needs_ffmpeg
def test_short_video_creates_whole_video_clip_with_real_file(tmp_path, test_video):
    # 6 s video < 15 s minimum -> one clip spanning the whole video
    db, deps, job, ctx, project = setup(tmp_path, test_video, WORDS, [RawMoment(1.0, 4.0, title="Intro", score=80)])
    out = clips.run_analyze(job, ctx, deps)
    assert out["clips"] == 1
    [clip] = db.tables["clips"].values()
    assert (clip["start_s"], round(clip["end_s"], 1), clip["status"]) == (0.0, 6.0, "ready")
    video = db.one("media_assets", clip["output_asset_id"])
    assert video["kind"] == "clip" and abs(video["duration_s"] - 6.0) <= 0.2
    assert (video["width"], video["height"]) == (1080, 1920)
    assert db.one("projects", project["id"])["status"] == "ready"


@needs_ffmpeg
def test_transcribe_writes_caption_lines(tmp_path, test_video):
    db, deps, job, ctx, project = setup(tmp_path, test_video, WORDS, [])
    out = transcribe.run(job, ctx, deps)
    lines = db.one("projects", project["id"])["captions"]
    assert out["lines"] == len(lines) >= 1
    assert lines[0]["id"] == "c1" and lines[0]["text"].startswith("hello")


@needs_ffmpeg
def test_export_concat_two_trims(tmp_path, test_video):
    from clipvella_worker.pipelines import export

    db, deps, _, ctx, project = setup(tmp_path, test_video, WORDS, [])
    asset_id = next(iter(db.tables["media_assets"]))
    db.update("projects", project["id"], {"name": "Export test", "timeline": {
        "version": 1, "aspect": "9:16",
        "tracks": [{"id": "t-video", "kind": "video"}, {"id": "t-audio", "kind": "audio"}],
        "media": [{"id": "m1", "assetId": asset_id, "kind": "video", "name": "test.mp4", "duration": 6}],
        "clips": [
            {"id": "a", "trackId": "t-video", "start": 0, "duration": 2.0, "sourceIn": 0.5, "mediaId": "m1", "props": {}},
            {"id": "b", "trackId": "t-video", "start": 2.0, "duration": 1.5, "sourceIn": 3.0, "mediaId": "m1", "props": {"brightness": 10}},
        ],
    }})
    job = {"id": "exp1", "owner_id": "u1", "input": {"project_id": project["id"], "format": "mp4", "resolution": "1080p", "fps": 30}}
    out = export.run(job, ctx, deps)
    render = db.one("media_assets", out["asset_id"])
    assert abs(render["duration_s"] - 3.5) <= 0.2
    assert (render["width"], render["height"]) == (1080, 1920)
    assert out["unsupported"] == []


@needs_ffmpeg
def test_worker_refuses_assets_owned_by_someone_else(tmp_path, test_video):
    db, deps, job, ctx, _ = setup(tmp_path, test_video, WORDS, [RawMoment(0, 5, score=50)])
    asset = db.one("media_assets", job["input"]["asset_id"])
    asset["owner_id"] = "someone-else"
    with pytest.raises(RuntimeError, match="doesn't belong to this job's owner"):
        clips.run_analyze(job, ctx, deps)


def _with_speech(deps, regions):
    deps.speech = lambda wav: regions
    return deps


@needs_ffmpeg
def test_vad_without_speech_overrides_hallucinated_words(tmp_path, test_video):
    db, deps, job, ctx, _ = setup(tmp_path, test_video, [Word("Thank", 1.0, 1.3), Word("you.", 1.3, 1.6)], [RawMoment(0, 5, score=50)])
    _with_speech(deps, [])
    with pytest.raises(RuntimeError, match="No speech found in this video"):
        clips.run_analyze(job, ctx, deps)


@needs_ffmpeg
def test_words_outside_speech_regions_are_dropped(tmp_path, test_video):
    db, deps, job, ctx, project = setup(tmp_path, test_video, WORDS, [])
    _with_speech(deps, [(0.0, 1.8)])  # "works" at 3.0 s is outside any speech
    transcribe.run(job, ctx, deps)
    text = " ".join(line["text"] for line in db.one("projects", project["id"])["captions"])
    assert "works" not in text and "hello" in text


def _analyzed(tmp_path, test_video):
    db, deps, job, ctx, project = setup(tmp_path, test_video, WORDS, [RawMoment(0.0, 5.0, title="Intro", score=80)])
    clips.run_analyze(job, ctx, deps)
    [clip] = db.tables["clips"].values()
    return db, deps, ctx, project, clip


@needs_ffmpeg
def test_render_clip_failure_keeps_previous_version(tmp_path, test_video):
    db, deps, ctx, project, clip = _analyzed(tmp_path, test_video)
    old = (clip["start_s"], clip["end_s"], clip["output_asset_id"])
    job = {"id": "r1", "owner_id": "u1", "type": "render_clip", "input": {"clip_id": clip["id"], "start_s": 2.0, "end_s": 99.0}}
    with pytest.raises(RuntimeError, match="only 6.0s long"):
        clips.run_render_clip(job, ctx, deps)
    after = db.one("clips", clip["id"])
    assert (after["start_s"], after["end_s"], after["output_asset_id"]) == old
    assert after["status"] == "ready" and "only 6.0s long" in after["error"]


@needs_ffmpeg
def test_render_clip_applies_new_times_on_success(tmp_path, test_video):
    db, deps, ctx, project, clip = _analyzed(tmp_path, test_video)
    job = {"id": "r2", "owner_id": "u1", "type": "render_clip", "input": {"clip_id": clip["id"], "start_s": 1.0, "end_s": 4.0}}
    clips.run_render_clip(job, ctx, deps)
    after = db.one("clips", clip["id"])
    assert (after["start_s"], after["end_s"], after["status"], after["error"]) == (1.0, 4.0, "ready", None)
    assert abs(db.one("media_assets", after["output_asset_id"])["duration_s"] - 3.0) <= 0.2


@needs_ffmpeg
def test_settle_unsticks_clips_and_project_after_failure(tmp_path, test_video):
    from clipvella_worker.loop import settle_job

    db, deps, ctx, project, clip = _analyzed(tmp_path, test_video)
    db.update("clips", clip["id"], {"status": "rendering"})
    db.update("projects", project["id"], {"status": "processing"})
    settle_job(db, {"type": "analyze_and_clip", "project_id": project["id"], "input": {"project_id": project["id"]}})
    assert db.one("clips", clip["id"])["status"] == "failed"
    assert db.one("projects", project["id"])["status"] == "ready"


@needs_ffmpeg
def test_regenerate_keeps_clip_file_used_by_another_project(tmp_path, test_video):
    db, deps, ctx, project, clip = _analyzed(tmp_path, test_video)
    out_id = clip["output_asset_id"]
    out_path = db.one("media_assets", out_id)["path"]
    db.add("projects", {"owner_id": "u1", "source_asset_id": out_id, "aspect": "9:16", "settings": {}})
    job = {"id": "j9", "owner_id": "u1", "input": {"project_id": project["id"], "asset_id": clip["source_asset_id"], "count": 1, "length": "15-30", "aspect": "9:16", "subtitles": False, "language": None}}
    clips.run_analyze(job, ctx, deps)
    assert out_id in db.tables["media_assets"]
    assert ("media", out_path) in deps.storage.objects


@needs_ffmpeg
def test_oversized_render_fails_with_plain_message(tmp_path, test_video, monkeypatch):
    monkeypatch.setenv("WORKER_MAX_UPLOAD_MB", "0.001")
    db, deps, job, ctx, _ = setup(tmp_path, test_video, WORDS, [RawMoment(0.0, 5.0, score=80)])
    with pytest.raises(RuntimeError, match="None of the clips could be rendered"):
        clips.run_analyze(job, ctx, deps)
    [clip] = db.tables["clips"].values()
    assert "storage limit" in clip["error"]


def test_length_targets_and_legacy_values():
    from clipvella_worker.pipelines.clips import length_range

    assert length_range("60") == (55.0, 65.0)
    assert length_range("30") == (25.0, 35.0)
    assert length_range("90") == (85.0, 95.0)
    assert length_range("60-90") == (85.0, 95.0)
    assert length_range("15-30") == (25.0, 35.0)
    assert length_range(None) == (15.0, 60.0)
    assert length_range("auto") == (15.0, 60.0)


@needs_ffmpeg
def test_render_from_offset_section(tmp_path, test_video):
    db, deps, job, ctx, project = setup(tmp_path, test_video, WORDS, [])
    clip = db.add("clips", {"owner_id": "u1", "project_id": project["id"], "start_s": 101.0, "end_s": 104.0, "title": "Later", "status": "pending"})
    info = ffmpeg.probe(test_video)
    clips._render_one(deps, ctx, clip, test_video, info, "9:16", [Word("hey", 101.2, 101.6)], None, src_offset=100.0)
    out = ffmpeg.probe(ctx.workdir / f"{clip['id']}.mp4")
    assert abs(out.duration - 3.0) <= 0.3
    ass = (ctx.workdir / f"subs-{clip['id']}" / "subs.ass").read_text(encoding="utf-8")
    assert "0:00:00.20" in ass  # 101.2 s on the original timeline = 0.2 s into the clip
    assert db.one("clips", clip["id"])["status"] == "ready"


def test_storage_full_stops_upload(tmp_path, monkeypatch):
    from clipvella_worker.pipelines.common import StorageFull, ensure_space

    monkeypatch.setenv("STORAGE_LIMIT_BYTES", "1000")
    db = FakeDb()
    db.add("media_assets", {"owner_id": "u1", "bucket": "media", "path": "u1/x", "size_bytes": 990})
    deps = Deps(db=db, storage=None)
    ensure_space(deps, "u1", 5)
    with pytest.raises(StorageFull, match="Storage is full — delete old projects to save more clips"):
        ensure_space(deps, "u1", 20)


@needs_ffmpeg
def test_storage_full_mid_run_keeps_saved_clips(tmp_path, test_video, monkeypatch):
    long_video = tmp_path / "long.mp4"
    subprocess.run([FFMPEG, "-y", "-stream_loop", "9", "-i", str(test_video), "-c", "copy", str(long_video)], check=True, capture_output=True)
    moments = [RawMoment(1.0, 17.0, title="A", score=90), RawMoment(20.0, 36.0, title="B", score=80), RawMoment(40.0, 56.0, title="C", score=70)]
    db, deps, job, ctx, project = setup(tmp_path, long_video, WORDS, moments)
    deps.storage.source = long_video
    job["input"].update(subtitles=False, length="auto")
    calls = {"n": 0}
    real = deps.storage.upload

    def upload(bucket, path, src, content_type):
        if bucket == "media":
            calls["n"] += 1
            if calls["n"] == 2:
                monkeypatch.setenv("STORAGE_LIMIT_BYTES", "1")
        return real(bucket, path, src, content_type)

    deps.storage.upload = upload
    out = clips.run_analyze(job, ctx, deps)
    statuses = sorted((c["title"], c["status"]) for c in db.tables["clips"].values())
    assert out["clips"] == 2 and out["failed"] == 1
    assert statuses == [("A", "ready"), ("B", "ready"), ("C", "failed")]
    failed = [c for c in db.tables["clips"].values() if c["status"] == "failed"][0]
    assert failed["error"] == "Storage is full — delete old projects to save more clips"


def test_saved_clipper_settings_keep_the_caption_style():
    class Db:
        def update(self, table, row_id, patch):
            self.saved = (table, row_id, patch)

    db = Db()
    style = {"font": "Anton", "fontWeight": 400}
    clips.save_clipper_settings(Deps(db=db, storage=None, transcriber=None, highlights=None), "p1", {"aspect": "9:16", "count": 3, "subtitles": True, "caption_style": style})
    assert db.saved[2]["settings"]["clipper"]["caption_style"] == style
