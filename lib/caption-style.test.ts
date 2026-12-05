import { existsSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";
import { CAPTION_FONTS, captionSample, normalizeCaptionStyle, previewWord } from "./caption-style";

describe("caption fonts", () => {
  it("lists only fonts and weights the worker has bundled, so the video matches the preview", () => {
    for (const f of CAPTION_FONTS) {
      for (const w of f.weights) {
        const file = join(process.cwd(), "worker", "clipvella_worker", "fonts", `${f.name.replace(/ /g, "")}-${w}.ttf`);
        expect(existsSync(file), file).toBe(true);
      }
    }
  });
});

describe("normalizeCaptionStyle", () => {
  it("fills missing fields from the default style", () => {
    const s = normalizeCaptionStyle({ font: "Anton" });
    expect(s.font).toBe("Anton");
    expect(s.fontSize).toBe(64);
    expect(s.position).toBe("bottom");
  });

  it("snaps the weight to the nearest one the font has", () => {
    expect(normalizeCaptionStyle({ font: "Anton", fontWeight: 800 }).fontWeight).toBe(400);
    expect(normalizeCaptionStyle({ font: "Oswald", fontWeight: 800 }).fontWeight).toBe(700);
    expect(normalizeCaptionStyle({ font: "Montserrat", fontWeight: 800 }).fontWeight).toBe(800);
  });

  it("falls back to Montserrat for an unknown font", () => {
    expect(normalizeCaptionStyle({ font: "Comic Sans" as never }).font).toBe("Montserrat");
  });

  it("keeps numbers in range", () => {
    const s = normalizeCaptionStyle({ fontSize: 500, outlineWidth: -3, bgOpacity: 150, wordsPerLine: 20 });
    expect(s.fontSize).toBe(120);
    expect(s.outlineWidth).toBe(0);
    expect(s.bgOpacity).toBe(100);
    expect(s.wordsPerLine).toBe(8);
  });
});

describe("captionSample", () => {
  it("takes up to wordsPerLine words from the clip title", () => {
    expect(captionSample("This is the moment everyone waited for", 4)).toEqual(["This", "is", "the", "moment"]);
  });

  it("uses placeholder words when the title is empty", () => {
    expect(captionSample("", 3)).toEqual(["Your", "caption", "here"]);
  });
});

describe("previewWord", () => {
  it("karaoke lights up every word spoken so far", () => {
    expect([0, 1, 2].map((i) => previewWord(i, 1, "karaoke", "none").highlight)).toEqual([true, true, false]);
  });

  it("word-pop and underline mark only the spoken word, like the worker", () => {
    expect([0, 1, 2].map((i) => previewWord(i, 1, "word-pop", "none").pop)).toEqual([false, true, false]);
    expect([0, 1, 2].map((i) => previewWord(i, 1, "underline", "none").underline)).toEqual([false, true, false]);
    expect(previewWord(0, 1, "underline", "none").highlight).toBe(false);
  });

  it("typewriter hides words that are not spoken yet", () => {
    expect([0, 1, 2].map((i) => previewWord(i, 1, "none", "typewriter").hidden)).toEqual([false, false, true]);
  });

  it("no highlight leaves every word plain", () => {
    expect(previewWord(1, 1, "none", "pop")).toEqual({ hidden: false, highlight: false, pop: false, underline: false });
  });
});
