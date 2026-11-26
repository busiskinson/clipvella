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


