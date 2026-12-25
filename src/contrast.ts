// Colors that can be read on what is behind them: 4.5:1, unless another ratio
// is given. Colors come as #rrggbb, or as a computed style gives them
// (rgb(...), color(srgb ...)); resolve a theme's variables first.
export const READABLE = 4.5;

type Rgb = number[];

const channels = (color: string): Rgb | undefined => {
  const hex = color.match(/^#([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i);
  if (hex) return hex.slice(1).map((v) => parseInt(v, 16) / 255);
  const numbers = color.match(/-?[\d.]+(?:e-?\d+)?/g)?.map(Number);
  if (!numbers || numbers.length < 3) return undefined;
  if (color.startsWith("rgb")) return numbers.slice(0, 3).map((v) => v / 255);
  return color.startsWith("color(srgb ") ? numbers.slice(0, 3) : undefined;
};
const luminance = (rgb: Rgb): number => {
  const [r, g, b] = rgb.map((v) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratioOf = (a: Rgb, b: Rgb): number => {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
// Rounded as it is written, so that a color which passes here passes on the page
const mix = (from: Rgb, to: Rgb, share: number): Rgb =>
  from.map((v, i) => Math.round((v + (to[i] - v) * share) * 255) / 255);
const toHexColor = (rgb: Rgb): string =>
  `#${rgb.map((v) => Math.round(v * 255).toString(16).padStart(2, "0")).join("")}`;

/** The contrast between two colors, 1 to 21; undefined if one cannot be read. */
export function contrastOf(color: string, background: string): number | undefined {
  const [a, b] = [channels(color), channels(background)];
  return a && b && ratioOf(a, b);
}

/** White, or black where white does not reach a contrast of 4.5:1 on a color. */
export function readableOn(color: string): "#fff" | "#000" {
  const rgb = channels(color);
  return !rgb || ratioOf([1, 1, 1], rgb) >= READABLE ? "#fff" : "#000";
}

/**
 * A color, made lighter or darker only as far as it needs to be read on a
 * background; the color as given where it can be read already. On a middle
 * background that allows no such ratio, white or black, whichever is better.
 */
export function readableColor(color: string, background: string, ratio = READABLE): string {
  const [from, back] = [channels(color), channels(background)];
  if (!from || !back || ratioOf(from, back) >= ratio) return color;
  const ends: Rgb[] = [[1, 1, 1], [0, 0, 0]];
  for (let step = 1; step <= 100; step++)
    for (const end of ends) {
      const mixed = mix(from, end, step / 100);
      if (ratioOf(mixed, back) >= ratio) return toHexColor(mixed);
    }
  return toHexColor(ratioOf(ends[0], back) >= ratioOf(ends[1], back) ? ends[0] : ends[1]);
}

/** A color dimmed toward its background (0.5: half way), but only as far as it can still be read. */
export function dimmedColor(color: string, background: string, amount = 0.5, ratio = READABLE): string {
  const [from, back] = [channels(color), channels(background)];
  if (!from || !back) return color;
  for (let share = Math.round(amount * 100); share > 0; share--) {
    const mixed = mix(from, back, share / 100);
    if (ratioOf(mixed, back) >= ratio) return toHexColor(mixed);
  }
  return color;
}
