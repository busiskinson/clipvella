from pathlib import Path

import pytest

from clipvella_worker.ai.base import Word
from clipvella_worker.ai.groq_whisper import merge_chunks
from clipvella_worker.config import MissingConfig, require
from clipvella_worker.loop import process_one
from clipvella_worker.media.ffmpeg import FONTS_DIR, cut_clip_args, stage_fonts


def test_chunk_offsets_and_overlap_dedup():
    # two 600 s chunks, 2 s overlap -> chunk 1 starts at 598 s; the boundary sits mid-overlap (599 s)
    chunk0 = [Word("hello", 10.0, 10.5), Word("dup-early", 598.5, 598.9), Word("dup-late", 599.5, 599.8)]
    chunk1 = [Word("dup-early", 0.5, 0.9), Word("dup-late", 1.5, 1.8), Word("world", 5.0, 5.4)]
    words = merge_chunks([(0.0, chunk0), (598.0, chunk1)], overlap=2.0)
    assert [(w.text, round(w.start, 2)) for w in words] == [
        ("hello", 10.0),
        ("dup-early", 598.5),
        ("dup-late", 599.5),
        ("world", 603.0),
    ]


def test_cut_clip_args_vertical_from_landscape():
    args = cut_clip_args(Path("src.mp4"), Path("out.mp4"), 12.0, 42.5, "9:16", src_w=1920, src_h=1080)
    vf = args[args.index("-vf") + 1]
    assert vf.startswith("crop=ih*9/16:ih,scale=1080:1920")
    assert args[args.index("-ss") + 1] == "12.000"
    assert args[args.index("-t") + 1] == "30.500"
    assert args[-1] == "out.mp4"


def test_cut_clip_args_landscape_from_vertical_crops_height():
    args = cut_clip_args(Path("src.mp4"), Path("out.mp4"), 0, 10, "16:9", src_w=1080, src_h=1920)
    assert args[args.index("-vf") + 1].startswith("crop=iw:iw*9/16,scale=1920:1080")


def test_cut_clip_args_burns_subtitles_by_file_name_with_bundled_fonts():
    args = cut_clip_args(Path("src.mp4"), Path("out.mp4"), 0, 5, "1:1", src_w=1000, src_h=1000, subtitles=Path("C:/tmp/job/subs.ass"))
    assert args[args.index("-vf") + 1].endswith(",subtitles=subs.ass:fontsdir=fonts")


def test_bundled_caption_fonts_exist_for_every_family():
    names = {p.name for p in FONTS_DIR.glob("*.ttf")}
    for family in ["Montserrat", "Poppins", "BebasNeue", "Roboto", "Anton", "Oswald"]:
        assert any(n.startswith(f"{family}-") for n in names), family


def test_stage_fonts_copies_fonts_next_to_the_subtitles(tmp_path):
    stage_fonts(tmp_path)
    stage_fonts(tmp_path)  # second call is a no-op
    assert (tmp_path / "fonts" / "Anton-400.ttf").is_file()


def test_missing_key_message(monkeypatch):
    monkeypatch.delenv("GROQ_API_KEY", raising=False)
    with pytest.raises(MissingConfig) as e:
        require("GROQ_API_KEY")
    assert str(e.value) == "GROQ_API_KEY isn't set on the worker"


class FakeDb:
    def __init__(self, job):
        self.job = job
        self.failed = None
        self.succeeded = None

    def claim(self, worker_id):
        job, self.job = self.job, None
        return job

    def fail(self, job_id, message):
        self.failed = (job_id, message)

    def succeed(self, job_id, output):
        self.succeeded = (job_id, output)


def test_loop_marks_failure_with_handler_message():
    db = FakeDb({"id": "j1", "type": "transcribe", "input": {}})

    def boom(job, ctx):
        raise RuntimeError("No speech found in this video")

    assert process_one(db, "w1", {"transcribe": boom}) is True
    assert db.failed == ("j1", "No speech found in this video")
    assert db.succeeded is None


def test_loop_returns_false_when_queue_empty():
    assert process_one(FakeDb(None), "w1", {}) is False


def test_loop_settles_job_state_on_failure():
    db = FakeDb({"id": "j2", "type": "analyze_and_clip", "project_id": "p1", "input": {"project_id": "p1"}})
    settled = []

    def boom(job, ctx):
        raise RuntimeError("boom")

    process_one(db, "w1", {"analyze_and_clip": boom}, settle=lambda d, job: settled.append(job["id"]))
    assert settled == ["j2"]


def test_heartbeat_keeps_running_during_a_slow_step():
    import time

    beats = []

    class Pulse:
        def report(self, pct, stage):
            pass

        def beat(self):
            beats.append(1)

    def slow(job, ctx):
        time.sleep(0.35)
        return {}

    db = FakeDb({"id": "j3", "type": "transcribe", "input": {}})
    process_one(db, "w1", {"transcribe": slow}, pulse_factory=lambda job_id: Pulse(), heartbeat_seconds=0.05)
    assert len(beats) >= 3
    assert db.succeeded == ("j3", {})


def test_bitrate_cap_keeps_long_clips_under_limit():
    from clipvella_worker.media.ffmpeg import video_kbps_cap

    assert video_kbps_cap(10, 50) is None  # short clips need no cap
    cap = video_kbps_cap(90, 50)
    assert cap is not None and (cap + 128) * 90 / 8 / 1024 <= 50 * 0.9 + 0.01
    args = cut_clip_args(Path("s.mp4"), Path("o.mp4"), 0, 90, "9:16", 1920, 1080, max_mb=50)
    assert args[args.index("-maxrate") + 1] == f"{cap}k"


def test_groq_request_is_valid_multipart(tmp_path):
    import httpx

    from clipvella_worker.ai.groq_whisper import GroqWhisper

    seen = {}

    def handler(request: httpx.Request) -> httpx.Response:
        body = request.read().decode("latin-1")
        seen["body"] = body
        return httpx.Response(200, json={"language": "en", "words": [{"word": "hi", "start": 0.1, "end": 0.4}], "segments": [{"text": "hi", "start": 0.1, "end": 0.4, "no_speech_prob": 0.01}]})

    audio = tmp_path / "a.ogg"
    audio.write_bytes(b"OggS" + b"\0" * 100)
    g = GroqWhisper("whisper-large-v3-turbo", api_key="test", client=httpx.Client(transport=httpx.MockTransport(handler)))
    t = g.transcribe(audio, "en")
    assert [w.text for w in t.words] == ["hi"]
    assert seen["body"].count('name="timestamp_granularities[]"') == 2
    assert 'name="language"' in seen["body"] and 'name="file"; filename="a.ogg"' in seen["body"]


def _gemini_ok():
    import json as _json

    body = {"moments": [{"start": 1, "end": 20, "title": "T", "description": "D", "hashtags": ["#a"], "score": 90, "reason": "R"}]}
    return {"candidates": [{"content": {"parts": [{"text": _json.dumps(body)}]}}]}


def test_gemini_falls_back_when_a_model_is_overloaded_or_hangs():
    import httpx

    from clipvella_worker.ai.base import Segment, Transcript
    from clipvella_worker.ai.gemini import GeminiHighlights

    calls = []

    def handler(request: httpx.Request) -> httpx.Response:
        model = request.url.path.split("/models/")[1].split(":")[0]
        calls.append(model)
        if model == "busy":
            return httpx.Response(503, json={"error": {"message": "high demand"}})
        if model == "gone":
            return httpx.Response(404, json={"error": {"message": "no longer available"}})
        if model == "slow":
            raise httpx.ReadTimeout("timed out", request=request)
        return httpx.Response(200, json=_gemini_ok())

    g = GeminiHighlights(["busy", "gone", "slow", "good"], api_key="k", client=httpx.Client(transport=httpx.MockTransport(handler)), backoff=(0,))
    moments = g.find_moments(Transcript([], [Segment("hello", 0, 2)]), [], 60, 1, 15, 30)
    assert [m.title for m in moments] == ["T"] and moments[0].hashtags == ["a"]
    assert calls[-1] == "good" and "busy" in calls and "gone" in calls and "slow" in calls


def test_gemini_reports_overload_when_every_model_fails():
    import httpx
    import pytest as _pytest

    from clipvella_worker.ai.base import Transcript
    from clipvella_worker.ai.gemini import GeminiHighlights

    client = httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(503, json={"error": {"message": "high demand"}})))
    g = GeminiHighlights(["a", "b"], api_key="k", client=client, backoff=(0,))
    with _pytest.raises(RuntimeError, match="Gemini is busy right now"):
        g.find_moments(Transcript([], []), [], 60, 1, 15, 30)


def _groq_ok_body():
    return {"language": "en", "words": [{"word": "hi", "start": 0.1, "end": 0.4}], "segments": [{"text": "hi", "start": 0.1, "end": 0.4, "no_speech_prob": 0.01}]}


def test_groq_waits_out_long_rate_limit(tmp_path):
    import httpx

    from clipvella_worker.ai.groq_whisper import GroqWhisper

    calls = {"n": 0}

    def handler(request):
        calls["n"] += 1
        if calls["n"] <= 2:
            return httpx.Response(429, headers={"retry-after": "1800"}, json={"error": "rate"})
        return httpx.Response(200, json=_groq_ok_body())

    slept, waited = [], []
    audio = tmp_path / "a.ogg"
    audio.write_bytes(b"OggS" + b"\0" * 100)
    g = GroqWhisper("m", api_key="k", client=httpx.Client(transport=httpx.MockTransport(handler)), sleep=slept.append)
    g.on_wait = waited.append
    t = g.transcribe(audio, None)
    assert [w.text for w in t.words] == ["hi"]
    assert slept == [1800.0, 1800.0]
    assert waited == [1800.0, 1800.0]


def test_groq_gives_up_after_max_wait(tmp_path):
    import httpx
    import pytest

    from clipvella_worker.ai.groq_whisper import GroqWhisper, QuotaExhausted

    slept = []
    audio = tmp_path / "a.ogg"
    audio.write_bytes(b"OggS" + b"\0" * 100)
    g = GroqWhisper(
        "m", api_key="k", sleep=slept.append, max_wait_s=5400.0,
        client=httpx.Client(transport=httpx.MockTransport(lambda r: httpx.Response(429, headers={"retry-after": "3000"}, json={}))),
    )
    with pytest.raises(QuotaExhausted, match="Groq's free transcription limit was reached. Try again later."):
        g.transcribe(audio, None)
    assert sum(slept) <= 5400.0


# ---- worker <-> Supabase connection safety (live bug: ConnectionTerminated error_code:9 during a download) ----

class ChainClient:
    """Stands in for the supabase client: every builder call returns itself; execute() records overlap."""

    def __init__(self, delay=0.05, fail_first=False):
        import threading

        self.delay, self.fail_first = delay, fail_first
        self.active = self.max_active = self.calls = 0
        self._lock = threading.Lock()

    def __getattr__(self, name):
        return lambda *a, **k: self

    def execute(self):
        import time
        from types import SimpleNamespace

        import httpx

        with self._lock:
            self.active += 1
            self.calls += 1
            self.max_active = max(self.max_active, self.active)
            n = self.calls
        try:
            time.sleep(self.delay)
            if self.fail_first and n == 1:
                raise httpx.RemoteProtocolError("<ConnectionTerminated error_code:9>")
            return SimpleNamespace(data=[])
        finally:
            with self._lock:
                self.active -= 1


def test_db_calls_from_two_threads_never_overlap():
    import threading

    from clipvella_worker.db import Db

    client = ChainClient()
    db = Db(None, client=client)
    threads = [threading.Thread(target=lambda: [db.beat("w", {}) for _ in range(5)]),
               threading.Thread(target=lambda: [db.progress("j", 10, "x") for _ in range(5)])]
    for t in threads:
        t.start()
    for t in threads:
        t.join()
    assert client.calls == 10 and client.max_active == 1


def test_db_retries_a_safe_call_after_the_connection_drops():
    from clipvella_worker.db import Db

    client = ChainClient(delay=0, fail_first=True)
    Db(None, client=client).update("jobs", "j1", {"stage": "x"})
    assert client.calls == 2


def test_progress_report_survives_a_dropped_connection():
    import httpx

    from clipvella_worker.loop import LivePulse

    class FlakyDb:
        def progress(self, *a):
            raise httpx.RemoteProtocolError("<ConnectionTerminated error_code:9>")

        def beat(self, *a):
            raise httpx.ConnectError("offline")

    pulse = LivePulse(FlakyDb(), "w", {}, "j")
    pulse.report(40, "Downloading audio")  # must not raise: progress is best-effort
    assert (pulse.pct, pulse.stage) == (40, "Downloading audio")


def test_progress_report_still_stops_on_cancel():
    import pytest

    from clipvella_worker.db import JobCanceled
    from clipvella_worker.loop import LivePulse

    class CanceledDb:
        def progress(self, *a):
            raise JobCanceled("Canceled by the user")

        def beat(self, *a):
            pass

    with pytest.raises(JobCanceled):
        LivePulse(CanceledDb(), "w", {}, "j").report(40, "x")


def test_qsv_encoder_args_use_bitrate_and_respect_the_size_cap():
    from clipvella_worker.media.ffmpeg import video_codec_args

    a = video_codec_args("h264_qsv", None)
    assert a[:2] == ["-c:v", "h264_qsv"] and a[a.index("-b:v") + 1] == "4000k"
    capped = video_codec_args("h264_qsv", 3000)
    assert capped[capped.index("-b:v") + 1] == "3000k" and capped[capped.index("-maxrate") + 1] == "3000k"
    sw = cut_clip_args(Path("s.mp4"), Path("o.mp4"), 0, 5, "9:16", 1920, 1080)
    assert sw[sw.index("-c:v") + 1] == "libx264"


def test_encoder_can_be_forced(monkeypatch):
    from clipvella_worker.media import ffmpeg

    ffmpeg.h264_encoder.cache_clear()
    monkeypatch.setenv("CLIPVELLA_ENCODER", "libx264")
    assert ffmpeg.h264_encoder() == "libx264"
    ffmpeg.h264_encoder.cache_clear()
