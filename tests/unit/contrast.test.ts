import { describe, expect, it } from "vitest";
import { contrastOf, dimmedColor, readableColor } from "../../src/index";

const DOOR = "#26282c";

describe("readable colors", () => {
  it("measure the contrast between two colors", () => {
    expect(contrastOf("#ffffff", "rgb(0, 0, 0)")).toBeCloseTo(21);
    expect(contrastOf("var(--red-color)", "#000000")).toBeUndefined();
  });

  it("keep a color that can be read already", () => {
    expect(readableColor("#fbd23c", DOOR)).toBe("#fbd23c");
  });

  it("go lighter on a dark background and darker on a light one, just far enough", () => {
    for (const color of ["#1c1c1e", "#547aeb", "#443c21", "#cc2e39"])
      for (const background of [DOOR, "#ffffff", "#fff3cd"]) {
        const ratio = contrastOf(readableColor(color, background), background)!;
        expect(ratio).toBeGreaterThanOrEqual(4.5);
        if (contrastOf(color, background)! < 4.5) expect(ratio).toBeLessThan(4.8);
      }
  });

  it("reach another ratio when asked", () => {
    expect(contrastOf(readableColor("#547aeb", DOOR, 6), DOOR)).toBeGreaterThanOrEqual(6);
  });

  it("dim a color toward its background, never past what can be read", () => {
    const reading = readableColor("#547aeb", DOOR, 6);
    const target = contrastOf(dimmedColor(reading, DOOR), DOOR)!;
    expect(target).toBeGreaterThanOrEqual(4.5);
    expect(target).toBeLessThan(contrastOf(reading, DOOR)!);
    expect(dimmedColor("#ffffff", "#000000")).toBe("#808080");
  });

  it("leave a color alone that cannot be resolved", () => {
    expect(readableColor("var(--red-color)", DOOR)).toBe("var(--red-color)");
    expect(dimmedColor("#ffffff", "transparent")).toBe("#ffffff");
  });
});
