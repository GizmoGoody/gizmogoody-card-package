// The tile card's own editor, with the options a card sets itself left out
// and the card's menus in its Interactions. It is a subclass of the tile
// card's editor, so it keeps every change Home Assistant makes to it; if an
// update renames its form layout, it still works, and shows Home
// Assistant's own fields.
import { fromInteractions, toInteractions, withInteractions, type Interactions } from "../interactions.js";
import type { Config, HomeAssistant } from "../ha.js";

export type TileEditor = HTMLElement & {
  hass?: HomeAssistant;
  lovelace?: unknown;
  setConfig(config: Config): void;
  /** The card's actions and defaults; without them, Home Assistant's own fields show. */
  cardInteractions?: Interactions;
};

type Base = new () => HTMLElement & {
  _schema?: unknown;
  _computeLabelCallback?: unknown;
  _computeHelperCallback?: unknown;
  _config?: Config;
  setConfig(config: Config): void;
};

/** Options every card replaces: the entity is chosen as a device above, and the card draws the icon. */
export const HIDDEN_TILE_OPTIONS = ["entity", "icon", "show_entity_picture"];

export const withoutOptions = (schema: Config[], hidden: string[]): Config[] =>
  schema
    .filter((item) => !hidden.includes(item.name))
    .map((item) => (Array.isArray(item.schema) ? { ...item, schema: withoutOptions(item.schema, hidden) } : item));

function define(type: string, hidden: string[]): boolean {
  if (customElements.get(type)) return true;
  const TileCardEditor = customElements.get("hui-tile-card-editor") as Base | undefined;
  if (!TileCardEditor) return false;
  customElements.define(
    type,
    class extends TileCardEditor {
      private _cardSpec?: Interactions;
      // The configuration as it was handed over
      private _cardConfig?: Config;

      constructor() {
        super();
        // First to hear its own change, so everyone else gets the configuration to save
        this.addEventListener("config-changed", (ev) => {
          const detail = (ev as CustomEvent).detail;
          if (this._cardSpec) detail.config = fromInteractions(detail.config, this._cardConfig ?? {}, this._cardSpec);
        });
        // The menus, and the pickers below them, carry their own label and help
        for (const [name, key] of [
          ["_computeLabelCallback", "label"],
          ["_computeHelperCallback", "helper"],
        ] as const) {
          const original = this[name];
          if (typeof original === "function")
            this[name] = (item: Config, ...rest: unknown[]) => item?.[key] ?? original.call(this, item, ...rest);
        }
        const original = this._schema;
        if (typeof original !== "function") return;
        let lastIn: unknown, lastKey: string | undefined, lastOut: unknown;
        this._schema = (...args: unknown[]) => {
          const schema = original.apply(this, args);
          const { _cardSpec: spec, _cardConfig: config } = this;
          const key = JSON.stringify([spec, config]);
          // The same form while nothing changed, so its fields are not drawn again
          if (schema !== lastIn || key !== lastKey) {
            lastIn = schema;
            lastKey = key;
            const shown = Array.isArray(schema) ? withoutOptions(schema, hidden) : schema;
            lastOut = Array.isArray(shown) && spec && config ? withInteractions(shown, config, spec) : shown;
          }
          return lastOut;
        };
      }

      get cardInteractions(): Interactions | undefined {
        return this._cardSpec;
      }

      set cardInteractions(spec: Interactions | undefined) {
        if (JSON.stringify(spec) === JSON.stringify(this._cardSpec)) return;
        this._cardSpec = spec;
        if (this._cardConfig) this.setConfig(this._cardConfig);
      }

      // The tile card's own check sees only its own options; the form also gets the menus' choices
      override setConfig(config: Config): void {
        this._cardConfig = config;
        if (!this._cardSpec) {
          super.setConfig(config);
          return;
        }
        const { tile, form } = toInteractions(config, this._cardSpec);
        super.setConfig(tile);
        this._config = form;
      }
    },
  );
  return true;
}

export interface TileEditorOptions {
  /** The editor's element name, the card's own (such as prusa-connect-tile-card-editor): two cards can use two versions of this package. */
  type: string;
  /** An entity for the tile card, as the card has it. */
  entity: string;
  interactions?: Interactions;
  /** The tile card's options to leave out (see HIDDEN_TILE_OPTIONS). */
  hidden?: string[];
}

/**
 * The tile card's editor, once Home Assistant has loaded it: the card
 * helpers load the tile card on demand, and the tile card its editor. Its
 * config-changed carries the configuration to save. Hand each saved
 * configuration back with setConfig, as Home Assistant does.
 */
export async function createTileEditor({
  type,
  entity,
  interactions,
  hidden = HIDDEN_TILE_OPTIONS,
}: TileEditorOptions): Promise<TileEditor> {
  const helpers = await window.loadCardHelpers!();
  helpers.createCardElement({ type: "tile", entity });
  await customElements.whenDefined("hui-tile-card");
  const tileCard = customElements.get("hui-tile-card") as unknown as { getConfigElement(): Promise<TileEditor> };
  const original = await tileCard.getConfigElement();
  const editor = define(type, hidden) ? (document.createElement(type) as TileEditor) : original;
  editor.cardInteractions = interactions;
  return editor;
}
