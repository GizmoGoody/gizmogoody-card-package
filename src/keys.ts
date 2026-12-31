// The keys of a feature. A key that is not filled has the card's text color,
// whatever Show is set to. A filled one (selected, or a warning) has white
// icons and text, or dark ones on a light color, on every card.
import { contrastOf, readableColor } from "./contrast.js";

let pen: CanvasRenderingContext2D | null | undefined;

/**
 * A computed color as the page paints it: #rrggbb in sRGB, and its opacity.
 * It is read from one painted pixel, so any color works (another color space
 * too). Undefined for a color that paints nothing.
 */
export function paintedColor(color: string): { hex: string; opacity: number } | undefined {
  pen ??= Object.assign(document.createElement("canvas"), { width: 1, height: 1 }).getContext("2d", { willReadFrequently: true });
  if (!pen || !color) return undefined;
  pen.clearRect(0, 0, 1, 1);
  pen.fillStyle = color;
  pen.fillRect(0, 0, 1, 1);
  const [r, g, b, a] = pen.getImageData(0, 0, 1, 1).data;
  const hex = `#${[r, g, b].map((v) => v.toString(16).padStart(2, "0")).join("")}`;
  return a ? { hex, opacity: a / 255 } : undefined;
}

const over = (top: string, opacity: number, under: string): string => {
  const channels = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
  const back = channels(under);
  return `#${channels(top).map((v, i) => Math.round(v * opacity + back[i] * (1 - opacity)).toString(16).padStart(2, "0")).join("")}`;
};

/**
 * The fill (#rrggbb) on which a text color (#rrggbb, at an opacity) reaches
 * 4.5:1: the fill as given where it does already, or else made darker or
 * lighter only as far as the text needs. A text that is partly transparent
 * takes on some of the fill, so it is worked out on each fill tried.
 */
export function fillFor(own: string, text: string, opacity = 1): string {
  let fill = own;
  for (let i = 0; i < 10; i++) {
    const next = readableColor(own, over(text, opacity, fill));
    if (next === fill) break;
    fill = next;
  }
  return fill;
}

// The text of a filled key: white, as on Home Assistant's own selected
// buttons, or dark where the color is too light for it
const LIGHT = "#ffffff";
const DARK = "#141414";
// White's least contrast on a color that carries it. HA's blue has 3.1:1,
// green 2.8:1 and red 3.7:1; orange (2.2:1), yellow and pale colors would
// turn brown, olive or gray before white can be read on them
const CARRIES_LIGHT = 2.5;

/**
 * A filled key's colors, from its own color (#rrggbb): white text, on the
 * color made darker only as far as white needs for 4.5:1; or, on a yellow,
 * orange or pale color, dark text on the color as it is.
 */
export function keyColors(own: string): { fill: string; text: string } {
  return contrastOf(LIGHT, own)! >= CARRIES_LIGHT ? { fill: fillFor(own, LIGHT), text: LIGHT } : { fill: own, text: DARK };
}

/**
 * Color the filled keys in root so that their icons and text can be read
 * (see keyColors). A card's styles use both results, with its own color as
 * the fill until then:
 *
 *   button[aria-pressed="true"] { background: var(--key-fill, var(--c)); color: var(--key-text, #fff); }
 *
 * The icons take the key's color. A key that is always filled, whether it is
 * selected or not (such as a warning), has the data-filled attribute, and is
 * colored the same way.
 *
 * layer is the pseudo-element that has the fill, when it is not the key
 * itself. The fill's color must have no transition. Call it each time the
 * feature is drawn, and when the theme or the card's style changes.
 */
export function fillKeys(root: ParentNode, layer?: "::before" | "::after"): void {
  for (const key of root.querySelectorAll<HTMLElement>(':is([aria-pressed="true"], [aria-checked="true"], [data-filled]):not(:disabled)')) {
    // The key's own color, without the fill set before
    key.style.removeProperty("--key-fill");
    const own = paintedColor(getComputedStyle(key, layer).backgroundColor);
    if (!own) continue;
    const { fill, text } = keyColors(own.hex);
    if (fill !== own.hex) key.style.setProperty("--key-fill", fill);
    key.style.setProperty("--key-text", text);
  }
}
