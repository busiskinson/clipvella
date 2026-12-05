"""Caption lines from word timings, and ASS subtitles for FFmpeg burn-in (highlight modes and animations)."""

from __future__ import annotations

from typing import Any

from .ai.base import Word

MAX_CHARS = 42
MAX_DURATION = 3.5
MAX_GAP = 1.0
WEIGHT_NAMES = {600: "SemiBold", 800: "ExtraBold"}

FONT_FALLBACK = "Arial"  # used by libass when the chosen font is neither bundled (clipvella_worker/fonts) nor installed


def lines_from_words(words: list[Word], max_chars: int = MAX_CHARS, max_dur: float = MAX_DURATION, max_gap: float = MAX_GAP) -> list[dict[str, Any]]:
    """Groups words into readable caption lines: ≤ max_chars, ≤ max_dur seconds, split on long pauses."""
    lines: list[dict[str, Any]] = []
    cur: list[Word] = []

    def flush() -> None:
        if cur:
            lines.append({"start": round(cur[0].start, 3), "end": round(cur[-1].end, 3), "text": " ".join(w.text for w in cur)})
            cur.clear()

    for w in words:
        if not w.text.strip():
            continue
        if cur:
            text_len = len(" ".join(x.text for x in cur)) + 1 + len(w.text)
            if text_len > max_chars or w.end - cur[0].start > max_dur or w.start - cur[-1].end > max_gap:
                flush()
        cur.append(w)
    flush()
    # guarantee non-overlapping, ordered lines
    for a, b in zip(lines, lines[1:]):
        if a["end"] > b["start"]:
            a["end"] = b["start"]
    return lines


def _ass_time(t: float) -> str:
    t = max(0.0, t)
    cs = int(round(t * 100))
    h, rem = divmod(cs, 360000)
    m, rem = divmod(rem, 6000)
    s, cs = divmod(rem, 100)
    return f"{h}:{m:02d}:{s:02d}.{cs:02d}"


def _ass_color(hex_color: str, alpha: int = 0) -> str:
    h = (hex_color or "#FFFFFF").lstrip("#")
    if len(h) != 6:
        h = "FFFFFF"
    r, g, b = h[0:2], h[2:4], h[4:6]
    return f"&H{alpha:02X}{b}{g}{r}".upper()


def _tag_color(hex_color: str) -> str:
    """Colour for an override tag such as \\1c: &HBBGGRR&."""
    return "&H" + _ass_color(hex_color)[4:] + "&"


def _clean(text: str) -> str:
    return text.replace("{", "").replace("}", "").replace("\\", "")


def _dialogue(start: float, end: float, text: str) -> str:
    return f"Dialogue: 0,{_ass_time(start)},{_ass_time(end)},Default,,0,0,0,,{text}"


def _entrance(animation: str, x: int, y: int, dy: int) -> str:
    """Override tags that animate a line in when it appears (fade and typewriter are handled by to_ass)."""
    if animation == "pop":
        return r"\fscx80\fscy80\t(0,120,\fscx100\fscy100)"
    if animation == "bounce":
        return r"\fscx70\fscy70\t(0,110,\fscx115\fscy115)\t(110,200,\fscx100\fscy100)"
    if animation == "slide-up":
        return rf"\move({x},{y + dy},{x},{y},0,180)"
    return ""


def to_ass(words: list[Word], style: dict[str, Any] | None, width: int, height: int, offset: float = 0.0) -> str:
    """ASS subtitles for words (times relative to the clip start after subtracting offset).

    highlightMode: karaoke (spoken words switch to the highlight colour), word-pop (the spoken word alone is
    coloured and enlarged), underline (the spoken word alone is underlined and coloured), none.
    animation: fade, pop, bounce, slide-up (each line animates in), typewriter (words appear as spoken), none.
    """
    st = style or {}
    mode = st.get("highlightMode", "none")
    karaoke = mode == "karaoke"
    split = mode in ("word-pop", "underline")  # one event per spoken word, with that word styled
    animation = st.get("animation", "none")
    scale = width / 1080
    size = int(round(float(st.get("fontSize", 64)) * scale))
    text_c = _ass_color(st.get("textColor", "#F8FAFC"))
    high_c = _ass_color(st.get("highlightColor", "#C4B5FD"))
    outline_c = _ass_color(st.get("outlineColor", "#080B14"))
    shadow_c = _ass_color(st.get("shadowColor", "#000000"), 0x60)
    bg_opacity = int(st.get("bgOpacity", 0))
    border_style = 3 if bg_opacity > 0 else 1
    back_c = _ass_color(st.get("bgColor", "#080B14"), 255 - int(255 * bg_opacity / 100)) if bg_opacity else shadow_c
    position = st.get("position", "bottom")
    align = {"top": 8, "middle": 5, "bottom": 2}.get(position, 2)
    align += {"left": -1, "right": 1}.get(st.get("align", "center"), 0)
    margin_v = int(height * (0.12 if position != "middle" else 0) + height * float(st.get("offsetY", 0)) / 100 * (-1 if position == "bottom" else 1))
    margin_h = int(60 * scale)
    weight = int(st.get("fontWeight", 800))
    font = st.get("font", FONT_FALLBACK)
    # The Bold flag only selects 700. SemiBold/ExtraBold files carry their weight in the family name
    # (e.g. "Montserrat ExtraBold"), so name them to get the exact bundled file.
    named = WEIGHT_NAMES.get(weight)
    if named:
        font, bold = f"{font} {named}", 0
    else:
        bold = -1 if weight >= 600 else 0
    primary, secondary = (high_c, text_c) if karaoke else (text_c, text_c)

    header = f"""[Script Info]
ScriptType: v4.00+
PlayResX: {width}
PlayResY: {height}
WrapStyle: 0
ScaledBorderAndShadow: yes

[V4+ Styles]
Format: Name, Fontname, Fontsize, PrimaryColour, SecondaryColour, OutlineColour, BackColour, Bold, Italic, Underline, StrikeOut, ScaleX, ScaleY, Spacing, Angle, BorderStyle, Outline, Shadow, Alignment, MarginL, MarginR, MarginV, Encoding
Style: Default,{font},{size},{primary},{secondary},{outline_c},{back_c},{bold},0,0,0,100,100,0,0,{border_style},{float(st.get("outlineWidth", 3)) * scale:.1f},{float(st.get("shadowBlur", 8)) / 4 * scale:.1f},{align},{margin_h},{margin_h},{max(0, margin_v)},1

[Events]
Format: Layer, Start, End, Style, Name, MarginL, MarginR, MarginV, Effect, Text
"""
    upper = bool(st.get("uppercase"))
    # where libass anchors the line, needed by \move (slide-up)
    anchor_x = {"left": margin_h, "right": width - margin_h}.get(st.get("align", "center"), width // 2)
    anchor_y = {"top": max(0, margin_v), "middle": height // 2}.get(position, height - max(0, margin_v))
    entrance = _entrance(animation, anchor_x, anchor_y, int(40 * scale))
    fade = animation == "fade"
    typewriter = animation == "typewriter"
    high_t, text_t = _tag_color(st.get("highlightColor", "#C4B5FD")), _tag_color(st.get("textColor", "#F8FAFC"))

    shifted = [Word(w.text, w.start - offset, w.end - offset) for w in words if w.end > offset]
    events = []
    for line in lines_from_words(shifted, max_chars=max(12, int(st.get("wordsPerLine", 4)) * 8)):
        line_words = [w for w in shifted if line["start"] <= w.start < line["end"] + 1e-6]
        texts = [_clean(w.text.upper() if upper else w.text) for w in line_words]

        if not split:
            parts = []
            for i, (w, text) in enumerate(zip(line_words, texts)):
                tags = ""
                if karaoke:
                    nxt = line_words[i + 1].start if i + 1 < len(line_words) else w.end
                    tags += rf"\k{max(1, int(round((nxt - w.start) * 100)))}"
                if typewriter and i > 0:
                    t = int(round((w.start - line["start"]) * 1000))
                    tags += rf"\alpha&HFF&\t({t},{t + 1},\alpha&H00&)"
                parts.append(f"{{{tags}}}{text}" if tags else text)
            head = (r"\fad(120,80)" if fade else "") + entrance
            body = " ".join(parts)
            events.append(_dialogue(line["start"], line["end"], f"{{{head}}}{body}" if head else body))
            continue

        # word-pop / underline: the line is shown once per word, with the spoken word styled
        last = len(line_words) - 1
        for i, w in enumerate(line_words):
            start = line["start"] if i == 0 else w.start
            end = line_words[i + 1].start if i < last else line["end"]
            parts = []
            for j, text in enumerate(texts):
                if typewriter and j > i:
                    break  # words not spoken yet stay hidden
                if j != i:
                    parts.append(text)
                elif mode == "word-pop":
                    reset = rf"{{\1c{text_t}\fscx100\fscy100}}" if j < last else ""
                    parts.append(rf"{{\1c{high_t}\fscx115\fscy115}}{text}{reset}")
                else:
                    reset = rf"{{\u0\1c{text_t}}}" if j < last else ""
                    parts.append(rf"{{\u1\1c{high_t}}}{text}{reset}")
            head = ""
            if fade:
                head = r"\fad(120,80)" if last == 0 else r"\fad(120,0)" if i == 0 else r"\fad(0,80)" if i == last else ""
            if i == 0:
                head += entrance
            body = " ".join(parts)
            events.append(_dialogue(start, end, f"{{{head}}}{body}" if head else body))
    return header + "\n".join(events) + "\n"
