import { describe, expect, it } from "vitest";
import { normalizeClipLength } from "./clip-length";

describe("normalizeClipLength", () => {
  it("keeps the new targets", () => {
    expect(normalizeClipLength("auto")).toBe("auto");
    expect(normalizeClipLength("60")).toBe("60");
  });
  it("maps legacy ranges to the nearest target", () => {
    expect(normalizeClipLength("15-30")).toBe("30");
    expect(normalizeClipLength("30-60")).toBe("60");
    expect(normalizeClipLength("60-90")).toBe("90");
  });
  it("falls back to auto for anything else", () => {
    expect(normalizeClipLength("banana")).toBe("auto");
    expect(normalizeClipLength(undefined)).toBe("auto");
  });
});
