from clipvella_worker.ai.base import Word
from clipvella_worker.captions import lines_from_words, to_ass


def make_words(n, gap=0.3, dur=0.25, text="word"):
    return [Word(f"{text}{i}", round(i * gap, 3), round(i * gap + dur, 3)) for i in range(n)]


def test_lines_respect_length_and_duration_limits():
    words = make_words(30)  # 9 s of speech
    lines = lines_from_words(words)
    assert lines
    for ln in lines:
        assert len(ln["text"]) <= 42
        assert ln["end"] - ln["start"] <= 3.5
    for a, b in zip(lines, lines[1:]):
        assert a["end"] <= b["start"]
    assert " ".join(ln["text"] for ln in lines).split() == [w.text for w in words]


def test_long_pause_starts_a_new_line():
    words = [Word("hello", 0.0, 0.4), Word("there", 0.5, 0.9), Word("again", 3.0, 3.4)]
    lines = lines_from_words(words)
    assert [ln["text"] for ln in lines] == ["hello there", "again"]


def test_ass_contains_karaoke_tags_when_enabled():
    words = [Word("hi", 0.0, 0.5), Word("you", 0.5, 1.0)]
    ass = to_ass(words, {"font": "Montserrat", "highlightMode": "karaoke"}, 1080, 1920)
    assert "PlayResX: 1080" in ass and "PlayResY: 1920" in ass
    assert r"{\k50}hi" in ass and r"{\k50}you" in ass


def test_ass_names_the_exact_weight_file_for_semibold_and_extrabold():
    words = [Word("hello", 0.0, 0.4), Word("world", 0.5, 0.9)]
    heavy = to_ass(words, {"font": "Montserrat", "fontWeight": 800}, 1080, 1920)
    assert "Style: Default,Montserrat ExtraBold," in heavy
    semi = to_ass(words, {"font": "Roboto", "fontWeight": 600}, 1080, 1920)
    assert "Style: Default,Roboto SemiBold," in semi
    bold = to_ass(words, {"font": "Montserrat", "fontWeight": 700}, 1080, 1920)
    assert "Style: Default,Montserrat," in bold


TWO = [Word("hi", 0.0, 0.4), Word("you", 0.5, 0.9)]


def dialogues(ass: str) -> list[str]:
    return [ln for ln in ass.splitlines() if ln.startswith("Dialogue:")]


def test_no_animation_and_no_highlight_is_plain_text():
    (line,) = dialogues(to_ass(TWO, {"animation": "none", "highlightMode": "none"}, 1080, 1920))
    assert line.endswith(",,hi you")


def test_fade_animation_fades_the_line_in_and_out():
    (line,) = dialogues(to_ass(TWO, {"animation": "fade", "highlightMode": "none"}, 1080, 1920))
    assert r"{\fad(120,80)}hi you" in line


def test_pop_animation_scales_the_line_up_from_80_percent():
    (line,) = dialogues(to_ass(TWO, {"animation": "pop", "highlightMode": "none"}, 1080, 1920))
    assert r"\fscx80\fscy80\t(0,120,\fscx100\fscy100)" in line


def test_bounce_animation_overshoots_then_settles():
    (line,) = dialogues(to_ass(TWO, {"animation": "bounce", "highlightMode": "none"}, 1080, 1920))
    assert r"\t(0,110,\fscx115\fscy115)\t(110,200,\fscx100\fscy100)" in line


def test_slide_up_moves_the_line_into_its_bottom_centre_position():
    # bottom, 12% margin on a 1920 px frame: anchor at y = 1920 - 230 = 1690, x = 540
    (line,) = dialogues(to_ass(TWO, {"animation": "slide-up", "highlightMode": "none", "position": "bottom"}, 1080, 1920))
    assert r"\move(540,1730,540,1690,0,180)" in line


def test_typewriter_reveals_each_word_when_it_is_spoken():
    (line,) = dialogues(to_ass(TWO, {"animation": "typewriter", "highlightMode": "none"}, 1080, 1920))
    assert r"{\alpha&HFF&\t(500,501,\alpha&H00&)}you" in line


def test_word_pop_highlights_one_word_per_event():
    ass = to_ass(TWO, {"animation": "none", "highlightMode": "word-pop", "highlightColor": "#FBBF24", "textColor": "#FFFFFF"}, 1080, 1920)
    first, second = dialogues(ass)
    assert first.startswith("Dialogue: 0,0:00:00.00,0:00:00.50,")
    assert second.startswith("Dialogue: 0,0:00:00.50,0:00:00.90,")
    assert r"{\1c&H24BFFB&\fscx115\fscy115}hi{\1c&HFFFFFF&\fscx100\fscy100} you" in first
    assert r"hi {\1c&H24BFFB&\fscx115\fscy115}you" in second


def test_underline_marks_the_spoken_word():
    first, second = dialogues(to_ass(TWO, {"animation": "none", "highlightMode": "underline", "highlightColor": "#38BDF8"}, 1080, 1920))
    assert r"{\u1\1c&HF8BD38&}hi{\u0" in first
    assert r"{\u1\1c&HF8BD38&}you" in second


def test_split_events_animate_in_on_the_first_and_out_on_the_last():
    first, second = dialogues(to_ass(TWO, {"animation": "fade", "highlightMode": "word-pop"}, 1080, 1920))
    assert r"\fad(120,0)" in first and r"\fad(" not in first.replace(r"\fad(120,0)", "")
    assert r"\fad(0,80)" in second
