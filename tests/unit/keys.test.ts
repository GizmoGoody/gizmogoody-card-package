import { describe, expect, it } from "vitest";
import { contrastOf, fillFor, keyColors } from "../../src/index";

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

describe("a filled key's colors", () => {
  it("are white on a blue, green, red or purple made darker only as far as needed", () => {
    for (const color of [...BLUES, "#4caf50", "#f44336", "#db4437", "#926bc7"]) {
      const { fill, text } = keyColors(color);
      expect(text).toBe("#ffffff");
      expect(contrastOf(text, fill)).toBeGreaterThanOrEqual(4.5);
      expect(contrastOf(text, fill)).toBeLessThan(5);
    }
    expect(keyColors("#002244")).toEqual({ fill: "#002244", text: "#ffffff" });
  });

  it("are dark on a yellow, orange or pale color, which stays exact", () => {
    for (const color of ["#ffeb3b", "#ff9800", "#ffa600", "#d6e4ff", "#ffffff"]) {
      expect(keyColors(color)).toEqual({ fill: color, text: "#141414" });
      expect(contrastOf("#141414", color)).toBeGreaterThanOrEqual(4.5);
    }
  });
});
