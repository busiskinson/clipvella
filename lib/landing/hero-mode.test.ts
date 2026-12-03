import { describe, expect, it } from "vitest";
import { heroMode } from "./hero-mode";

describe("heroMode", () => {
  it("stays still when the visitor asks for reduced motion", () => {
    expect(heroMode({ webgl: true, reducedMotion: true, cores: 8, memoryGb: 8 })).toBe("static");
  });

  it("uses the light CSS version without WebGL or on low-end devices", () => {
    expect(heroMode({ webgl: false, reducedMotion: false, cores: 8, memoryGb: 8 })).toBe("css");
    expect(heroMode({ webgl: true, reducedMotion: false, cores: 2, memoryGb: 8 })).toBe("css");
    expect(heroMode({ webgl: true, reducedMotion: false, cores: 8, memoryGb: 2 })).toBe("css");
  });

  it("uses real 3D on capable devices, including browsers that don't report specs", () => {
    expect(heroMode({ webgl: true, reducedMotion: false, cores: 8, memoryGb: 8 })).toBe("webgl");
    expect(heroMode({ webgl: true, reducedMotion: false })).toBe("webgl");
  });
});
