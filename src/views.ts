// The views of an extended tile card: Collapsed (the title row), Compact
// (the title row and the features chosen for it) and Expanded (every
// feature). This browser remembers the view each card was left in.
import type { Config, HassEntity } from "./ha.js";
import type { CardAction } from "./interactions.js";
import { menuField } from "./menus.js";
import type { OptionSpec } from "./options.js";

export type View = "collapsed" | "compact" | "expanded";
export const VIEWS: View[] = ["collapsed", "compact", "expanded"];

/** The view actions, by the names they are saved under. A card can give one a help of its own: { ...VIEW_ACTIONS["view-compact"], help }. */
export const VIEW_ACTIONS: Record<"view-compact" | "view-expanded" | "view-cycle", CardAction> = {
  "view-compact": {
    label: "Compact view",
    help: 'Shows the features that have "Show in the compact view" turned on, or collapses the card from the compact view.',
  },
  "view-expanded": {
    label: "Expanded view",
    help: "Shows every feature, or collapses the card from the expanded view.",
  },
  "view-cycle": {
    label: "Cycle through the views",
    help: "Steps from collapsed to compact to expanded, and back to collapsed.",
  },
};
/** The view interactions every card has by default. */
export const VIEW_DEFAULTS = { tap_action: "view-compact", double_tap_action: "view-expanded" };

/** The view an action leads to, from the view shown now; undefined when it is not a view action. */
export function nextView(view: View, action: string): View | undefined {
  if (action === "view-compact") return view === "compact" ? "collapsed" : "compact";
  if (action === "view-expanded") return view === "expanded" ? "collapsed" : "expanded";
  if (action === "view-cycle") return VIEWS[(VIEWS.indexOf(view) + 1) % VIEWS.length];
  return undefined;
}

// The view when the card loads (views.card_load)
export const CARD_LOADS: [View, string][] = [
  ["collapsed", "Collapsed"],
  ["compact", "Compact"],
  ["expanded", "Expanded"],
];
export const cardLoadOption: OptionSpec = { choices: CARD_LOADS, default: "collapsed" };

/** The When the card loads menu. */
export const cardLoadField = (
  chosen: unknown,
  choices: [View, string][] = CARD_LOADS,
  help: Partial<Record<View, string>> = {},
): Config =>
  menuField({
    name: "card_load",
    label: "When the card loads",
    choices,
    chosen,
    lead: "The view the first time the card loads in this browser; after that, the card loads in the view it was left in.",
    help: {
      collapsed: "Collapsed: shows only the title row.",
      compact: "Compact: shows the title row and the features chosen for the compact view.",
      expanded: "Expanded: shows every feature.",
      ...help,
    },
  });

/**
 * The view to show: collapsed while the device is unavailable, whatever the
 * card's own view is, so that view is back when the device returns. The card
 * ignores the view actions while isAway.
 */
export const isAway = (stateObj?: HassEntity): boolean => stateObj?.state === "unavailable";
export const shownView = (view: View, stateObj?: HassEntity): View => (isAway(stateObj) ? "collapsed" : view);

/** Whether a feature shows in the compact view (its views.compact). */
export const inCompact = (feature: Config | undefined): boolean => feature?.views?.compact === true;
/** A feature with the switch on or off; off is the default, so it is left out. */
export function setCompact(feature: Config, on: boolean): Config {
  const out: Config = { ...feature, views: { ...feature.views, compact: true } };
  if (!on) delete out.views.compact;
  if (!Object.keys(out.views).length) delete out.views;
  return out;
}

/** The features a view shows, in their order. compact says which show in the compact view. */
export function featuresIn(view: View, features: unknown, compact: (feature: Config) => boolean = inCompact): Config[] {
  const all: Config[] = Array.isArray(features) ? features : [];
  return view === "expanded" ? all : view === "compact" ? all.filter(compact) : [];
}

/**
 * What this browser remembers for a card, by its type and entity: the view
 * it was left in, and anything else the card keeps with it.
 */
export class CardMemory<Extra extends object = object> {
  private _key: string;

  constructor(cardType: string, entity: string) {
    this._key = `${cardType}:${entity}`;
  }

  read(): Partial<Extra> & { view?: View } {
    try {
      const stored = JSON.parse(window.localStorage.getItem(this._key) ?? "{}");
      const { view, ...rest } = stored && typeof stored === "object" ? stored : ({} as Config);
      return { ...rest, ...(VIEWS.includes(view) ? { view } : {}) };
    } catch {
      // Storage can be unavailable (private windows), or hold something else; the card still works
      return {};
    }
  }

  write(changes: Partial<Extra> & { view?: View }): void {
    try {
      window.localStorage.setItem(this._key, JSON.stringify({ ...this.read(), ...changes }));
    } catch {
      // Storage can be unavailable (private windows); the card still works
    }
  }

  /** The view to load: as it was left when something can change it, else as views.card_load has it. */
  load(cardLoad: View, changes: boolean): View {
    return (changes ? this.read().view : undefined) ?? cardLoad;
  }
}

/** Whether a point is among the tile card's features: a tap there, between the controls, changes no view. */
export const amongFeatures = (tile: Element | undefined, { x, y }: { x: number; y: number }): boolean =>
  [...(tile?.shadowRoot?.querySelectorAll("hui-card-features") ?? [])].some((features) => {
    const box = features.getBoundingClientRect();
    return box.width > 0 && x >= box.left && x <= box.right && y >= box.top && y <= box.bottom;
  });
