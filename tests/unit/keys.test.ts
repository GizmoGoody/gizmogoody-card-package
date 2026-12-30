import { describe, expect, it } from "vitest";
import { contrastOf, fillFor } from "../../src/index";

const BLUES = ["#039be5", "#3b99e5"];

describe("a selected key's fill", () => {
  it("stays exact where the text can be read already", () => {
    for (const blue of BLUES) expect(fillFor(blue, "#141414")).toBe(blue);
    expect(fillFor("#002244", "#ffffff")).toBe("#002244");
  });

  it("gets darker behind light text, and lighter behind dark text, only as far as needed", () => {
    for (const [color, text] of [...BLUES.map((blue) => [blue, "#ffffff"]), ["#00ff11", "#e1e1e1"], ["#101080", "#141414"]]) {
      const ratio = contrastOf(text, fillFor(color, text))!;
      expect(ratio).toBeGreaterThanOrEqual(4.5);
      expect(ratio).toBeLessThan(5);
    }
  });

  it("counts the fill that shows through a partly transparent text", () => {
    const fill = fillFor("#039be5", "#ffffff", 0.8);
    const mixed = `#${[1, 3, 5].map((i) => Math.round(255 * 0.8 + parseInt(fill.slice(i, i + 2), 16) * 0.2).toString(16).padStart(2, "0")).join("")}`;
    expect(contrastOf(mixed, fill)).toBeGreaterThanOrEqual(4.45);
  });
});
