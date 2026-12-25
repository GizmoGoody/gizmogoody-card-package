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

/** The tile card inside a card. ready is called once it is there, so the card draws itself again with element. */
export class InnerTile {
  element?: TileCard;
  private _config?: Config;
  private _hass?: HomeAssistant;
  private _preview?: boolean;
  private _layout?: string;
  private _features?: string;
  private _turn = 0;
  private _loading = false;

  constructor(private _ready: () => void) {}

  /**
   * Configure the tile card. Home Assistant reuses its feature elements by
   * place, and each keeps the feature it made first, whatever it is given
   * later. So when the features or their position change (another view, an
   * edit), the tile card is first given none, which removes those elements,
   * and then the features. Both happen before the page is drawn again, so
   * nothing flickers.
   */
  configure(config: Config): void {
    this._config = config;
    const tile = this.element;
    if (!tile) {
      void this._load();
      return;
    }
    const features = keyOf([config.entity, config.features, config.features_position]);
    const turn = ++this._turn;
    if (features === this._features) {
      tile.setConfig(config);
      return;
    }
    this._features = features;
    tile.setConfig({ ...config, features: [] });
    void Promise.resolve(tile.updateComplete).then(() => {
      if (turn === this._turn) tile.setConfig(config);
    });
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
    this._features = keyOf([config.entity, config.features, config.features_position]);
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
