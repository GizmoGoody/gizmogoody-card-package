// Home Assistant's tile card inside a card: loaded on demand, and given its
// configuration so that each view gets its own features.
import { keyOf, same, type Config, type HomeAssistant } from "./ha.js";

export type TileCard = HTMLElement & {
  hass?: HomeAssistant;
  preview?: boolean;
  layout?: string;
  updateComplete?: Promise<unknown>;
  setConfig(config: Config): void;
  getGridOptions?(): Config;
};

/**
 * The configuration without the tile card's options at their defaults. Home
 * Assistant's editor adds some of them with any change (vertical: false and
 * features_position: bottom). defaults are the card's own, where they differ.
 */
export function minimalTile(config: Config, defaults: Config = {}): Config {
  const out = { ...config };
  for (const [name, value] of Object.entries({ vertical: false, features_position: "bottom", ...defaults }))
    if (same(out[name], value)) delete out[name];
  if (Array.isArray(out.features) && !out.features.length) delete out.features;
  return out;
}

// What the tile card's feature elements are made from: the features' place, and each feature
interface Made {
  place: string;
  features: string[];
}
const madeFrom = (config: Config): Made => ({
  place: keyOf([config.entity, config.features_position]),
  features: ((config.features ?? []) as unknown[]).map(keyOf),
});
// How many features at the start of the list are the same in both
const sameStart = (a: Made, b: Made): number => {
  if (a.place !== b.place) return 0;
  const other = a.features.findIndex((key, i) => key !== b.features[i]);
  return other < 0 ? a.features.length : other;
};

/** The tile card inside a card. ready is called once it is there, so the card draws itself again with element. */
export class InnerTile {
  element?: TileCard;
  private _config?: Config;
  private _hass?: HomeAssistant;
  private _preview?: boolean;
  private _layout?: string;
  // What the tile card can have drawn now: it draws later than it is given something, so this can be more than one
  private _drawn: Made[] = [];
  private _turn = 0;
  private _loading = false;

  constructor(private _ready: () => void) {}

  /**
   * Configure the tile card. Home Assistant reuses its feature elements by
   * place, and each keeps the feature it made first, whatever it is given
   * later. So when a place gets another feature (another view, an edit), the
   * tile card is first given only the features at the start of the list that
   * stay the same, which removes the other elements, and then all of them.
   * Both happen before the page is drawn again, so nothing flickers. A
   * feature that stays keeps its element, and so a key that is held down.
   * With another entity or position, none of them stay.
   */
  configure(config: Config): void {
    this._config = config;
    const tile = this.element;
    if (!tile) {
      void this._load();
      return;
    }
    const made = madeFrom(config);
    const starts = this._drawn.map((drawn) => sameStart(made, drawn));
    const turn = ++this._turn;
    // Features are only added or removed at the end: nothing to clear first
    if (starts.every((start, i) => start === made.features.length || start === this._drawn[i].features.length)) {
      this._give(config);
      return;
    }
    this._give({ ...config, features: config.features.slice(0, Math.min(...starts)) }, () => {
      if (turn === this._turn) this._give(config);
    });
  }

  // Give the tile card a configuration; then is called once it is drawn
  private _give(config: Config, then?: () => void): void {
    const tile = this.element!;
    const made = madeFrom(config);
    this._drawn.push(made);
    tile.setConfig(config);
    void (async () => {
      await tile.updateComplete;
      // The elements that hold the features draw after the tile card does
      await Promise.all([...(tile.shadowRoot?.querySelectorAll<TileCard>("hui-card-features") ?? [])].map((group) => group.updateComplete));
      // What was given before this is no longer there
      const at = this._drawn.indexOf(made);
      if (at > 0) this._drawn.splice(0, at);
      then?.();
    })();
  }

  private async _load(): Promise<void> {
    if (this._loading) return;
    this._loading = true;
    if (!customElements.get("hui-tile-card")) {
      // The tile card is loaded on demand; the card helpers load it
      const helpers = await window.loadCardHelpers!();
      helpers.createCardElement({ type: "tile", entity: this._config!.entity });
      await customElements.whenDefined("hui-tile-card");
    }
    const tile = document.createElement("hui-tile-card") as TileCard;
    const config = this._config!;
    tile.setConfig(config);
    this._drawn = [madeFrom(config)];
    if (this._preview !== undefined) tile.preview = this._preview;
    if (this._layout !== undefined) tile.layout = this._layout;
    if (this._hass) tile.hass = this._hass;
    this.element = tile;
    this._ready();
  }

  set hass(hass: HomeAssistant) {
    this._hass = hass;
    if (this.element) this.element.hass = hass;
  }

  set preview(preview: boolean) {
    this._preview = preview;
    if (this.element) this.element.preview = preview;
  }

  set layout(layout: string) {
    this._layout = layout;
    if (this.element) this.element.layout = layout;
  }
}
