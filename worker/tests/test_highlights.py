import pytest

from clipvella_worker.ai.base import RawMoment
from clipvella_worker.highlights import NoUsableMoments, validate_moments

SPEECH = [(0.0, 9.0), (10.2, 30.0), (31.0, 70.0), (72.0, 119.0)]


def run(raw, duration=120.0, count=5, min_len=15.0, max_len=30.0, speech=SPEECH, scenes=()):
    return validate_moments(raw, duration, list(speech), list(scenes), count, min_len, max_len)


def test_out_of_range_end_is_clamped_to_duration():
    [m] = run([RawMoment(100.0, 150.0, score=80)])
    # clamped to the video end, then allowed to snap back to where speech stops (119 s)
    assert 118.5 <= m.end <= 120.0
    assert 15.0 <= m.end - m.start <= 30.0


def test_overlapping_pair_keeps_higher_score():
    out = run([RawMoment(31.0, 55.0, title="low", score=40), RawMoment(40.0, 65.0, title="high", score=90)])
    assert [m.title for m in out] == ["high"]


def test_too_short_moment_is_extended_to_min_length():
    [m] = run([RawMoment(31.0, 36.0, score=70)])
    assert m.start == 31.0
    assert m.end - m.start >= 15.0


def test_start_snaps_to_nearby_speech_start():
    [m] = run([RawMoment(9.5, 28.0, score=70)])
    assert m.start == 10.2


def test_video_shorter_than_min_length_returns_whole_video():
    [m] = run([RawMoment(1.0, 3.0, title="t", score=60)], duration=8.0, speech=[(0.2, 7.5)])
    assert (m.start, m.end) == (0.0, 8.0)
    assert m.title == "t"


def test_all_invalid_raises():
    with pytest.raises(NoUsableMoments) as e:
        run([RawMoment(200.0, 210.0), RawMoment(50.0, 40.0)])
    assert str(e.value) == "The AI didn't return any usable moments"


def test_sorted_by_score_and_limited_to_count():
    raw = [RawMoment(0.0, 20.0, score=50), RawMoment(31.0, 50.0, score=90), RawMoment(72.0, 95.0, score=70)]
    out = run(raw, count=2)
    assert [m.score for m in out] == [90, 70]


def test_non_finite_times_are_dropped():
    out = run([RawMoment(float("nan"), 30.0, score=99), RawMoment(10.2, float("inf"), score=98), RawMoment(31.0, 50.0, title="ok", score=10)])
    assert [m.title for m in out] == ["ok"]


def test_windowed_asks_each_window_and_keeps_best():
    from clipvella_worker.ai.base import RawMoment, Segment, Transcript, Word
    from clipvella_worker.highlights import find_moments_windowed

    segs = [Segment(f"line {i}", i * 60.0, i * 60.0 + 50.0) for i in range(90)]  # 5400 s
    words = [Word(f"w{i}", s.start, s.end) for i, s in enumerate(segs)]
    t = Transcript(words=words, segments=segs, language="en")
    calls = []

    class Model:
        def find_moments(self, transcript, scenes, duration, count, min_len, max_len):
            first, last = transcript.segments[0].start, transcript.segments[-1].start
            idx = len(calls)
            calls.append((first, last, count))
            base = idx * 1800.0
            return [RawMoment(base + 100.0, base + 130.0, title=f"m{idx}", score=idx * 10)]

    out = find_moments_windowed(Model(), t, 5400.0, [], 2, 25.0, 35.0)
    assert len(calls) == 3
    assert [(0.0 <= a and b < 1800.0) for a, b, _ in calls[:1]] == [True]
    assert 1800.0 <= calls[1][0] and calls[1][1] < 3600.0
    assert 3600.0 <= calls[2][0] and calls[2][1] < 5400.0
    assert [m.title for m in out] == ["m2", "m1"]
    assert out[0].end <= out[1].start or out[1].end <= out[0].start


def test_windowed_short_transcript_is_one_call():
    from clipvella_worker.ai.base import RawMoment, Segment, Transcript, Word
    from clipvella_worker.highlights import find_moments_windowed

    t = Transcript(words=[Word("hi", 1.0, 2.0)], segments=[Segment("hi", 1.0, 40.0)], language="en")
    n = []

    class Model:
        def find_moments(self, transcript, scenes, duration, count, min_len, max_len):
            n.append(count)
            return [RawMoment(1.0, 30.0, title="a", score=50)]

    out = find_moments_windowed(Model(), t, 600.0, [], 3, 15.0, 60.0)
    assert n == [3] and len(out) == 1
