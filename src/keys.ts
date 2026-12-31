// The keys of a feature. A selected key keeps the icon and text color of the
// feature's other keys, whatever Show is set to; its fill is what changes, so
// that they can be read on it.
import { readableColor } from "./contrast.js";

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

/**
 * Fill the selected keys in root so that their text can be read (see
 * fillFor). A card's styles use the result, and its own color without one:
 *
 *   button[aria-pressed="true"] { background: var(--key-fill, var(--c)); }
 *
 * A key that is always filled, whether it is selected or not (such as a
 * warning), has the data-filled attribute, and is filled the same way.
 *
 * layer is the pseudo-element that has the fill, when it is not the key
 * itself. The fill's color must have no transition. Call it each time the
 * feature is drawn, and when the card's style changes the text's color.
 */
export function fillKeys(root: ParentNode, layer?: "::before" | "::after"): void {
  for (const key of root.querySelectorAll<HTMLElement>(':is([aria-pressed="true"], [aria-checked="true"], [data-filled]):not(:disabled)')) {
    // The key's own color, without the fill set before
    key.style.removeProperty("--key-fill");
    const text = paintedColor(getComputedStyle(key).color);
    const own = paintedColor(getComputedStyle(key, layer).backgroundColor);
    if (!text || !own) continue;
    const fill = fillFor(own.hex, text.hex, text.opacity);
    if (fill !== own.hex) key.style.setProperty("--key-fill", fill);
  }
}
