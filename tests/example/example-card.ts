// A small card made of the package's parts, for the package's own tests. It
// also shows how a card uses them.
import { css, html, LitElement, nothing, type TemplateResult } from "lit";
import {
  amongFeatures, boxIn, cardActionFrom, cardLoadField, cardLoadOption, CardMemory, clampCorners, checkInteractions, checkOptions,
  cardNotice, compactNote, connectionLook, consoleKeyStyles, connectionBadgeField, connectionBadgeOption, createTileEditor, define, deviceField, disabledText, DEFAULT_FEATURES_STYLE,
  doesAny, editorStyles, evenColumns, featureSwitches, fullWidth, isAway, noticeStyles, shownView, sizeOptions, faceOf, featuresIn, featuresStyleField, featuresStyleOption, fieldHelper, fieldLabel, fillKeys, fire, fromForm,
  groupOf, hideFeature, iconBadge, iconBadgeStyles, InnerTile, innerSection, menuField, minimalFeatures, minimalInteractions,
  minimalOptions, minimalTile, nextView, noteFeatures, latestOf, optionsOf, placeIconBadges, printBadge, productSection, ProgressBorder, progressOptions, progressStyles, showField,
  showOption, showsConnection, StatesProvider, toForm, VIEW_ACTIONS, VIEW_DEFAULTS, withCardActions,
  type Config, type HomeAssistant, type Interactions, type OptionGroup, type OptionGroups, type TileEditor, type View,
} from "../../src/index";

const TYPE = "example-card";
const KEYS_TYPE = "example-keys";
const KEYS_EDITOR_TYPE = "example-keys-editor";
const DOMAIN = "demo";

// The card's options, described once
const FINISHES: [string, string][] = [["none", "None (theme)"], ["night", "Night"], ["snow", "Snow"]];
const GROUPS: OptionGroups = {
  style: { finish: { choices: FINISHES, default: "none" } },
  features_options: { style: { ...featuresStyleOption, needs: (c) => (c.style?.finish ?? "none") !== "none" } },
  badges: { connection: connectionBadgeOption },
  views: { card_load: cardLoadOption },
};
const KEYS: OptionGroup = { show: showOption("both") };
const SETTINGS = { [`custom:${KEYS_TYPE}`]: KEYS };
const INTERACTIONS: Interactions = {
  actions: { ...VIEW_ACTIONS, "toggle-light": { label: "Toggle light", help: "Turns the light on or off." } },
  defaults: VIEW_DEFAULTS,
};

const lightOf = (hass: HomeAssistant | undefined, device: string): string | undefined =>
  Object.values(hass?.entities ?? {}).find((e) => e.device_id === device && e.entity_id.startsWith("light."))?.entity_id;
const sensorOf = (hass: HomeAssistant | undefined, entity: string): string | undefined => {
  const device = hass?.entities?.[entity]?.device_id;
  return Object.values(hass?.entities ?? {}).find((e) => e.device_id === device && e.entity_id.startsWith("binary_sensor."))?.entity_id;
};
const tileConfig = (config: Config): Config => {
  const tile: Config = { ...config, type: "tile" };
  for (const group of Object.keys(GROUPS)) delete tile[group];
  return tile;
};
const minimal = (config: Config): Config => {
  const out = minimalTile(minimalInteractions(minimalOptions(config, GROUPS), INTERACTIONS));
  if (out.features) out.features = minimalFeatures(out.features, SETTINGS);
  return out;
};

class ExampleCard extends LitElement {
  static override styles = [
    iconBadgeStyles,
    noticeStyles,
    css`
      :host { display: block; height: 100%; }
      .frame { position: relative; height: 100%; border-radius: var(--ha-card-border-radius, 12px); }
      /* Drawn as a layer of its own behind the tile card, as the real cards draw their finishes */
      .night { isolation: isolate; --icon-badge-ring: #10141c; --ha-card-background: transparent; --primary-text-color: #fff; --secondary-text-color: #c5cad3; }
      .night::before { content: ""; position: absolute; inset: 0; z-index: -1; border-radius: var(--ha-card-border-radius, 12px); background: linear-gradient(#10141c, #1b2130); }
      .snow { --ha-card-background: #fafafa; --primary-text-color: #111; --secondary-text-color: #444; }
    `,
  ];

  private _hass?: HomeAssistant;
  private _config?: Config;
  private _view: View = "collapsed";
  private _tile = new InnerTile(() => this.requestUpdate());
  private _tapAt?: { x: number; y: number };
  private _preview = false;

  static getConfigElement(): HTMLElement {
    return document.createElement(`${TYPE}-editor`);
  }

  static getStubConfig(hass: HomeAssistant): Config {
    return { entity: Object.keys(hass.states).find((id) => id.startsWith("light.")) ?? "", features: [{ type: `custom:${KEYS_TYPE}` }] };
  }

  constructor() {
    super();
    this.addEventListener("pointerdown", (ev) => (this._tapAt = { x: ev.clientX, y: ev.clientY }), true);
    this.addEventListener("ll-custom", (ev) => {
      const action = cardActionFrom(ev, INTERACTIONS);
      if (!action) return;
      ev.stopPropagation();
      const at = this._tapAt;
      this._tapAt = undefined;
      const view = nextView(this._view, action);
      if (view && isAway(this._state)) return;
      if (!view) void this._hass!.callService("light", "toggle", { entity_id: this._config!.entity });
      else if (!at || !amongFeatures(this._tile.element, at)) this._setView(view);
    });
  }

  setConfig(config: Config): void {
    if (!config?.entity) throw new Error("Choose a light");
    checkOptions(config, GROUPS, { prefixes: ["finish"] });
    checkInteractions(config, INTERACTIONS);
    this._config = config;
    this._view = this._memory.load(
      optionsOf(config, "views", GROUPS).card_load,
      doesAny(config, Object.keys(VIEW_ACTIONS), INTERACTIONS),
    );
    this._configure();
  }

  set hass(hass: HomeAssistant) {
    const away = isAway(this._state);
    this._hass = hass;
    this._tile.hass = hass;
    if (this._config && isAway(this._state) !== away) this._configure();
    this.requestUpdate();
  }

  // A dashboard gives its cards the layout of their view (grid in a section)
  set layout(layout: string) {
    this._tile.layout = layout;
  }

  set preview(preview: boolean) {
    this._preview = preview;
    this.requestUpdate();
  }

  private get _state() {
    return this._hass?.states[this._config?.entity];
  }

  private get _memory(): CardMemory {
    return new CardMemory(TYPE, this._config!.entity);
  }

  private _setView(view: View): void {
    this._view = view;
    this._memory.write({ view });
    this._configure();
  }

  private _configure(): void {
    const config = this._config!;
    this._tile.configure({
      ...withCardActions(tileConfig(config), config, INTERACTIONS),
      features: featuresIn(shownView(this._view, this._state), config.features),
    });
    this.requestUpdate();
  }

  getCardSize(): number {
    return 1 + (this._config?.features?.length ?? 0);
  }

  getGridOptions(): Config {
    return { ...sizeOptions(this._tile.element?.getGridOptions?.(), fullWidth(this._config, "bottom")), rows: "auto", min_rows: undefined };
  }

  protected override render(): TemplateResult | typeof nothing {
    const config = this._config, hass = this._hass;
    if (!config || !hass) return nothing;
    const finish: string = optionsOf(config, "style", GROUPS).finish;
    const surface = finish === "night" ? "dark" : finish === "snow" ? "light" : "theme";
    const connected = hass.states[sensorOf(hass, config.entity) ?? ""]?.state === "on";
    const opens = optionsOf(config, "views", GROUPS).card_load === "compact" || doesAny(config, ["view-compact", "view-cycle"], INTERACTIONS);
    const note = this._preview ? compactNote(config, opens, "Example") : "";
    this.toggleAttribute("noted", !!note);
    return html`${cardNotice([note])}<div class="frame ${finish}">
      ${this._tile.element}
      ${iconBadge(
        "connection",
        showsConnection(optionsOf(config, "badges", GROUPS).connection, connected)
          ? connectionLook(connected, { entity: { hass, stateObj: hass.states[sensorOf(hass, config.entity)!] }, off: "mdi:wifi-off" })
          : undefined,
        surface,
      )}
      ${iconBadge("mode", { text: "A", color: "var(--green-color, #4caf50)", label: "Mode: Automatic" }, surface)}
    </div>`;
  }

  protected override updated(): void {
    const tile = this._tile.element;
    if (!tile) return;
    void Promise.resolve(tile.updateComplete).then(() => {
      const frame = this.renderRoot.querySelector<HTMLElement>(".frame");
      if (!frame) return;
      clampCorners(frame, tile);
      evenColumns(tile);
      const finish = optionsOf(this._config, "style", GROUPS).finish;
      disabledText(tile, finish === "night" ? "dark" : finish === "snow" ? "light" : undefined);
      placeIconBadges(frame, tile.shadowRoot?.querySelector("ha-tile-icon"));
    });
  }
}

class ExampleCardEditor extends LitElement {
  static override styles = editorStyles;

  private _hass?: HomeAssistant;
  private _config?: Config;
  private _lovelace?: unknown;
  private _tileEditor?: TileEditor;
  private _loading?: Promise<void>;
  private _states = new StatesProvider(this);

  set hass(hass: HomeAssistant) {
    this._hass = hass;
    this._states.states = hass.states;
    if (this._tileEditor) this._tileEditor.hass = hass;
    this.requestUpdate();
  }

  set lovelace(lovelace: unknown) {
    this._lovelace = lovelace;
    if (this._tileEditor) this._tileEditor.lovelace = lovelace;
  }

  setConfig(config: Config): void {
    noteFeatures(this._config?.features, config.features);
    this._config = config;
    this._loading ??= this._load();
    this._tileEditor?.setConfig(tileConfig(config));
    this.requestUpdate();
  }

  private async _load(): Promise<void> {
    const editor = await createTileEditor({ type: `${TYPE}-tile-editor`, entity: this._config!.entity, interactions: INTERACTIONS });
    editor.addEventListener("config-changed", (ev) => {
      ev.stopPropagation();
      const own = Object.fromEntries(Object.keys(GROUPS).filter((k) => k in this._config!).map((k) => [k, this._config![k]]));
      this._save({ ...(ev as CustomEvent).detail.config, ...own, type: this._config!.type });
    });
    if (this._lovelace) editor.lovelace = this._lovelace;
    if (this._hass) editor.hass = this._hass;
    editor.setConfig(tileConfig(this._config!));
    this._tileEditor = editor;
    this.requestUpdate();
  }

  private _save(config: Config): void {
    this._config = minimal(config);
    fire(this, "config-changed", { config: this._config });
    this.requestUpdate();
  }

  private _group(name: string, field: Config): TemplateResult {
    return html`<ha-form
      id=${name}
      .hass=${this._hass}
      .schema=${[field]}
      .data=${toForm(optionsOf(this._config, name, GROUPS), GROUPS[name])}
      .computeLabel=${fieldLabel}
      .computeHelper=${fieldHelper}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        this._save({ ...this._config, [name]: { ...groupOf(this._config, name), ...fromForm(ev.detail.value, GROUPS[name]) } });
      }}
    ></ha-form>`;
  }

  protected override render(): TemplateResult | typeof nothing {
    const config = this._config, hass = this._hass;
    if (!config || !hass) return nothing;
    const finish = optionsOf(config, "style", GROUPS).finish;
    return html`
      ${deviceField({
        hass,
        label: "Example",
        filter: { entity: [{ domain: "light" }] },
        entity: config.entity,
        entityOf: (device) => lightOf(this._hass, device),
        picked: (entity) => this._save({ ...this._config, entity }),
      })}
      ${this._tileEditor}
      ${productSection(hass, DOMAIN, "Example", html`
        ${innerSection("Style", this._group("style", menuField({
          name: "finish", label: "Finish", choices: FINISHES, chosen: finish,
          help: { none: "None (theme): the card looks as the theme has it.", night: "Night: a dark card.", snow: "Snow: a light card." },
        })))}
        ${finish === "none" ? nothing
          : innerSection("Features", this._group("features_options", featuresStyleField(optionsOf(config, "features_options", GROUPS).style ?? DEFAULT_FEATURES_STYLE, "card")))}
        ${innerSection("Badges", this._group("badges", connectionBadgeField(optionsOf(config, "badges", GROUPS).connection, "light")))}
        ${innerSection("Views", html`${this._group("views", cardLoadField(optionsOf(config, "views", GROUPS).card_load))}
          ${featureSwitches({ hass, features: config.features, changed: (features) => this._save({ ...this._config, features }) })}`)}
      `)}`;
  }
}

class ExampleKeys extends LitElement {
  static override styles = css`
    div { display: flex; gap: 8px; height: var(--feature-height, 42px); }
    button { flex: 1; border: 0; border-radius: var(--feature-border-radius, 12px); background: color-mix(in srgb, var(--primary-text-color, #141414) 15%, var(--ha-card-background, var(--card-background-color, #fff))); color: var(--primary-text-color); font: inherit; position: relative; isolation: isolate; overflow: hidden; }
    /* The fill is a layer that fades in slowly over an opaque key, which the standard checks have to wait for (STD-12) */
    button::before { content: ""; position: absolute; inset: 0; z-index: -1; opacity: 0; transition: opacity 600ms; }
    button[aria-pressed="true"]::before { background: var(--key-fill, var(--info-color, #039be5)); opacity: 1; }
    button[aria-pressed="true"] { color: var(--key-text, #fff); }
  `;
  static override properties = { hass: { attribute: false } };
  declare hass?: HomeAssistant;
  context?: { entity_id?: string };
  private _config?: Config;

  static getConfigElement(): HTMLElement {
    return document.createElement(KEYS_EDITOR_TYPE);
  }
  static getStubConfig(): Config {
    return { type: `custom:${KEYS_TYPE}` };
  }
  setConfig(config: Config): void {
    this._config = config;
    this.requestUpdate();
  }
  protected override updated(): void {
    this.fillKeys();
  }
  fillKeys(): void {
    fillKeys(this.renderRoot, "::before");
  }
  protected override render(): TemplateResult {
    const state = this.hass?.states[this.context?.entity_id ?? ""]?.state;
    const key = (name: string, icon: string, action: string) => {
      const face = faceOf(this._config?.show ?? "both", icon);
      return html`<button
        aria-label=${name}
        title=${name}
        aria-pressed=${String(state === name.toLowerCase())}
        @click=${() => this.hass?.callService("light", action, { entity_id: this.context?.entity_id })}
      >${face.icon ? html`<ha-icon .icon=${icon}></ha-icon>` : nothing} ${face.name ? name : nothing}</button>`;
    };
    return html`<div>${key("On", "mdi:lightbulb-on", "turn_on")}${key("Off", "mdi:lightbulb-off", "turn_off")}</div>`;
  }
}

class ExampleKeysEditor extends LitElement {
  hass?: HomeAssistant;
  private _config?: Config;
  setConfig(config: Config): void {
    const latest = latestOf(config);
    this._config = latest ?? config;
    if (latest) fire(this, "config-changed", { config: latest });
    this.requestUpdate();
  }
  protected override render(): TemplateResult {
    const show = this._config?.show ?? "both";
    return html`<ha-form
      .hass=${this.hass}
      .schema=${[showField(show)]}
      .data=${{ show }}
      .computeLabel=${fieldLabel}
      .computeHelper=${fieldHelper}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        [this._config] = minimalFeatures([{ ...this._config, ...ev.detail.value }], SETTINGS) as Config[];
        fire(this, "config-changed", { config: this._config });
        this.requestUpdate();
      }}
    ></ha-form>`;
  }
}

/** The progress bar on its own, shown while its entity is at work (state: working). */
class ExampleBar extends LitElement {
  static override styles = [progressStyles, css`
    :host { display: block; }
    .box { position: relative; height: 60px; border-radius: 12px; }
  `];
  private _progress = new ProgressBorder(this, () => this.renderRoot.querySelector<HTMLElement>(".box"));
  hass?: HomeAssistant;
  entity = "";
  protected override render(): TemplateResult {
    this._progress.watch([{ condition: "state", entity: this.entity, state: "working" }], this.hass);
    return html`<div class="box">${this._progress.render({ options: progressOptions({ enabled: true }), percent: 40, color: "#fa6831" })}</div>`;
  }
}

/** A key that is always filled, as a warning is; it takes no place without a warning. Its box is measured in its own pixels. */
class ExampleWarning extends LitElement {
  static override styles = [css`
    :host { display: block; }
    .key { position: relative; width: 100px; height: 42px; border: 0; color: var(--key-text, #fff); background-color: #333; }
    .key::before { content: ""; position: absolute; inset: 0; background: var(--key-fill, #ffa600); }
    .key > * { position: relative; }
  `, consoleKeyStyles];
  set warning(on: boolean) {
    hideFeature(this, !on);
  }
  get box() {
    return boxIn(this, this.renderRoot.querySelector(".key")!);
  }
  protected override updated(): void {
    fillKeys(this.renderRoot, "::before");
  }
  protected override render(): TemplateResult {
    return html`<button class="key" data-filled><span>Lid open</span></button>`;
  }
}

define("example-warning", ExampleWarning);
define("example-bar", ExampleBar);
define(TYPE, ExampleCard);
define(`${TYPE}-editor`, ExampleCardEditor);
define(KEYS_TYPE, ExampleKeys);
define(KEYS_EDITOR_TYPE, ExampleKeysEditor);
(window.customCards ??= []).push({ type: TYPE, name: "Example", description: "An example.", preview: true });
(window.customCardFeatures ??= []).push({ type: KEYS_TYPE, name: "Example keys", isSupported: () => true, configurable: true });
printBadge({ icon: "🧪", name: "Example card", version: "0.0.0", description: "The package's example.", repo: "gizmogoody-card-package" });
