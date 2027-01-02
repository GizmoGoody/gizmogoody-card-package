// Where the features sit on the card: below the title in Home Assistant's
// two-column feature grid, and the boxes a card draws behind them.
import { css } from "lit";
import { findAllDeep, findDeep, type Config } from "./ha.js";

/** A feature to place. */
export interface PlaceItem {
  /** A picture or a graph: as many rows tall as it needs. */
  tall: boolean;
  /** Takes both columns. */
  full: boolean;
  height: number;
}

export interface Place {
  column: string;
  row: string;
  /** How many columns share its row. */
  columns: number;
}

/**
 * The features alternate left and right in the order chosen. On top of that:
 * - a full feature takes both columns;
 * - a tall one takes one column, as many rows tall as it needs: the features
 *   after it fill the other column, one per row, until they pass its bottom;
 *   then the pattern resumes;
 * - a feature left alone in its row by a full one after it takes both
 *   columns, so no empty half is left;
 * - the last feature, alone in its row, takes both columns with lastWide,
 *   one column without it.
 * gap: the grid's row gap (px).
 */
export function featurePlaces(items: PlaceItem[], gap: number, lastWide: boolean): { places: Place[]; rows: string[] } {
  const places: Place[] = [];
  const gridRows: string[] = [];
  let row = 1, col = 0;
  const alone = (index: number) => {
    places[index] = { column: "1 / -1", row: places[index].row, columns: 1 };
  };
  for (let i = 0; i < items.length;) {
    const item = items[i];
    if (item.full) {
      if (col === 1) {
        alone(i - 1);
        row += 1;
      }
      places[i] = { column: "1 / -1", row: `${row}`, columns: 1 };
      row += 1;
      col = 0;
      i += 1;
      continue;
    }
    if (item.tall) {
      const other = 1 - col;
      let rows = col === 1 ? 1 : 0;
      let height = col === 1 ? items[i - 1].height : 0;
      let next = i + 1;
      while (next < items.length && height < item.height && !items[next].full) {
        places[next] = { column: `${other + 1}`, row: `${row + rows}`, columns: 2 };
        height += (rows ? gap : 0) + items[next].height;
        rows += 1;
        next += 1;
      }
      const span = Math.max(rows, 1);
      places[i] = { column: `${col + 1}`, row: span > 1 ? `${row} / span ${span}` : `${row}`, columns: 2 };
      gridRows[row + span - 2] = "1fr";
      row += span;
      col = 0;
      i = next;
      continue;
    }
    places[i] = { column: `${col + 1}`, row: `${row}`, columns: 2 };
    col += 1;
    if (col === 2) {
      col = 0;
      row += 1;
    }
    i += 1;
  }
  if (col === 1 && lastWide) alone(items.length - 1);
  return { places, rows: Array.from({ length: row - 1 + col }, (_, i) => gridRows[i] ?? "auto") };
}

/** A control's corner radius: the theme's feature radius, or the element's own, no more than half its height. */
export function featureRadius(el: Element, height: number): number {
  const style = getComputedStyle(el);
  const themed = parseFloat(style.getPropertyValue("--feature-border-radius"));
  const own = parseFloat(style.borderTopLeftRadius);
  const radius = Number.isFinite(themed) ? themed : Number.isFinite(own) ? own : 0;
  return Math.min(radius, height / 2);
}

/**
 * The card's corners: the theme's, but never rounder than half the title row
 * (one row of the tile card), so a theme with very round corners gives every
 * view the corners the collapsed one can show. frame: the element that draws
 * the card's corners with --ha-card-border-radius, around the tile card.
 * Call it after each layout of the tile card.
 *
 * The limit is set only where the theme is rounder, and not with min() in
 * CSS: min() takes one length, so a theme with a radius for each corner
 * ("24px 8px") would lose its corners.
 */
export function clampCorners(frame: HTMLElement, tile: Element | null | undefined): void {
  const row = findDeep(tile?.shadowRoot, "ha-tile-container")?.shadowRoot?.querySelector(".content");
  const half = row ? parseFloat(getComputedStyle(row).minHeight) / 2 : NaN;
  frame.style.removeProperty("--ha-card-border-radius");
  if (half && parseFloat(getComputedStyle(frame).borderTopLeftRadius) > half) frame.style.setProperty("--ha-card-border-radius", `${half}px`);
}

/**
 * The tile card's two columns of features, the same whatever is set: no line
 * between them, and the theme's feature gap. With a feature beside the title,
 * Home Assistant's tile layout draws a line and makes the gap wider; the
 * feature beside the title then gets the width of the column below it. That
 * feature is also always as high as on a single row (36 px), where Home
 * Assistant makes it higher once features show below it. Set on the lists of
 * features themselves, as the tile layout sets its own there.
 * Call it after each update of the tile card.
 */
export function evenColumns(tile: Element | null | undefined): void {
  const list = (slot: string) => findDeep(tile?.shadowRoot, `hui-card-features[slot="${slot}"]`) as HTMLElement | null;
  const gap = "var(--ha-card-feature-gap, 12px)";
  const below = list("features")?.style;
  below?.setProperty("--ha-card-feature-divider", "none");
  below?.setProperty("--ha-card-feature-divider-inset", "0px");
  below?.setProperty("--ha-card-feature-column-gap", gap);
  const beside = list("features-inline")?.style;
  beside?.setProperty("width", `calc(50% - ${gap} / 2)`);
  beside?.setProperty("--feature-height", "var(--ha-space-9, 36px)");
}

/** Disabled text on a dark and on a light finish: faded, and equally so on both. */
export const DISABLED_TEXT = { dark: "rgba(255, 255, 255, .38)", light: "rgba(0, 0, 0, .38)" } as const;

/**
 * The color of disabled text on a finish, where the theme's own can
 * disappear. tone: whether the finish is dark or light; undefined without a
 * finish, which gives the theme's colors back. Home Assistant's menus color
 * their disabled text with --disabled-color, so it is set on the menus
 * alone: on the whole card it would also change disabled sliders. A menu's
 * background has the same color, and keeps the theme's. A menu on a
 * background of its own can have another tone than the card.
 * Call it after each update of the tile card, once its features are drawn.
 */
export function disabledText(tile: HTMLElement | null | undefined, tone: "dark" | "light" | undefined, menuTone = tone): void {
  const set = (el: HTMLElement, property: string, on: "dark" | "light" | undefined) =>
    on ? el.style.setProperty(property, DISABLED_TEXT[on]) : el.style.removeProperty(property);
  if (!tile) return;
  set(tile, "--disabled-text-color", tone);
  // The theme's color, as it is on the tile, for the menus' background
  tile.style.setProperty("--menu-background", "var(--disabled-color)");
  for (const menu of findAllDeep(tile.shadowRoot, "ha-control-select-menu") as HTMLElement[]) {
    set(menu, "--disabled-color", menuTone);
    if (menuTone) menu.style.setProperty("--control-select-menu-background-color", "var(--menu-background)");
    else menu.style.removeProperty("--control-select-menu-background-color");
  }
}

/** Whether a card takes the section's full width, in every view: its features inline, and not vertical. position is the card's own default. */
export const fullWidth = (config: Config | undefined, position = "inline"): boolean =>
  (config?.features_position ?? position) === "inline" && !config?.vertical && Array.isArray(config?.features) && config.features.length > 0;

/** The tile card's size options, at the section's full width and no narrower when full. */
export const sizeOptions = (own: Config | undefined, full: boolean): Config => ({ ...own, ...(full ? { columns: 12, min_columns: 12 } : {}) });

/** An element's box in the frame's own pixels (a card can be scaled in the editor); undefined for one that takes no place. */
export function boxIn(frame: HTMLElement, el: Element): { x: number; y: number; w: number; h: number } | undefined {
  const origin = frame.getBoundingClientRect();
  const scale = origin.width / frame.offsetWidth || 1;
  const r = el.getBoundingClientRect();
  if (!r.width || !r.height) return undefined;
  return { x: (r.left - origin.left) / scale, y: (r.top - origin.top) / scale, w: r.width / scale, h: r.height / scale };
}

/**
 * A feature with nothing to show takes no place: neither itself nor Home
 * Assistant's element around it, its row among the card's features.
 */
export function hideFeature(feature: HTMLElement, hidden: boolean): void {
  const display = hidden ? "none" : "";
  if (feature.style.display !== display) feature.style.display = display;
  const host = (feature.getRootNode() as ShadowRoot).host as HTMLElement | undefined;
  if (host?.localName === "hui-card-feature" && host.style.display !== display) host.style.display = display;
}

/**
 * Console's look for a key: raised, and pressed in (held down, or selected).
 * For a card whose keys are Home Assistant's own controls, in a style sheet
 * for the control's shadow root. Its own color goes over or under it.
 */
export const CONSOLE_RAISED = css`
  background-image: linear-gradient(180deg, rgba(255, 255, 255, 0.35), rgba(255, 255, 255, 0) 45%, rgba(0, 0, 0, 0.18));
  box-shadow: inset 0 1px 0 rgba(255, 255, 255, 0.55), inset 0 -2px 2px rgba(0, 0, 0, 0.3), 0 2px 3px rgba(0, 0, 0, 0.5);
`;
export const CONSOLE_PRESSED = css`
  transform: translateY(1px);
  background-image: linear-gradient(180deg, rgba(0, 0, 0, 0.28), rgba(0, 0, 0, 0.06) 40%, rgba(255, 255, 255, 0.1));
  box-shadow: inset 0 3px 6px rgba(0, 0, 0, 0.55), inset 0 1px 2px rgba(0, 0, 0, 0.4), inset 0 -1px 0 rgba(255, 255, 255, 0.25);
`;

/**
 * Console: a feature's keys (.key) are keys that press in, while the feature
 * has the console-keys attribute. A key's color is a layer over it
 * (::before), so a selected key's fill covers the shading; a key that cannot
 * be used now lies flat.
 */
export const consoleKeyStyles = css`
  :host([console-keys]) .key {
    ${CONSOLE_RAISED}
    transition: transform 120ms ease-in-out, box-shadow 120ms ease-in-out;
  }
  :host([console-keys]) .key:not(:disabled):active,
  :host([console-keys]) .key:not(:disabled)[aria-pressed="true"] {
    ${CONSOLE_PRESSED}
  }
  :host([console-keys]) .key:disabled { background-image: none; box-shadow: none; transform: none; }
  @media (prefers-reduced-motion: reduce) {
    :host([console-keys]) .key { transition: none; }
  }
`;
