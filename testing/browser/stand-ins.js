/**
 * Stand-ins for the parts of Home Assistant's frontend that the cards use,
 * for testing a card in a plain browser page. They use Home Assistant's
 * element names and structure.
 *
 * A card's own page adds its devices with makeHassFrom (see the example in
 * this package's tests/browser/devices.js).
 */

// What the card prints to the console when it loads (its badge)
window.consoleLines = [];
for (const name of ["info", "log", "groupCollapsed", "group"]) {
  const original = console[name].bind(console);
  console[name] = (...args) => {
    window.consoleLines.push(args.map(String).join(" "));
    original(...args);
  };
}

// The headless browser the tests run in draws no frames, so its
// ResizeObserver never reports. This one reports each observed element's
// new size on a timer, as the browser does after a frame.
window.ResizeObserver = class {
  constructor(callback) {
    this._callback = callback;
    this._sizes = new Map();
  }

  observe(el) {
    this._sizes.set(el, undefined);
    this._timer ??= setInterval(() => {
      const entries = [];
      for (const [target, size] of this._sizes) {
        const now = `${target.clientWidth}x${target.clientHeight}`;
        if (now !== size) {
          this._sizes.set(target, now);
          entries.push({ target, contentRect: target.getBoundingClientRect() });
        }
      }
      if (entries.length) this._callback(entries, this);
    }, 10);
  }

  unobserve(el) {
    this._sizes.delete(el);
  }

  disconnect() {
    this._sizes.clear();
    clearInterval(this._timer);
    this._timer = undefined;
  }
};

// It runs no animation frames either: these come on a timer, as a browser
// drawing at 60 frames a second gives them
window.requestAnimationFrame = (callback) => setTimeout(() => callback(performance.now()), 16);
window.cancelAnimationFrame = (id) => clearTimeout(id);

// Reduced motion, as the person's system sets it (a page sets window.reduceMotion)
const matchMedia = window.matchMedia.bind(window);
window.matchMedia = (query) => (/prefers-reduced-motion/.test(query) ? { matches: !!window.reduceMotion, media: query, addEventListener() {}, removeEventListener() {} } : matchMedia(query));

/**
 * Home Assistant's hass object with a card's devices. devices: { device_id:
 * { name, model, via, identifiers, platform, entities } }, each entity a
 * list [entity_id, translation_key, state, attributes]. changes: {
 * entity_id: state } or { entity_id: { state, attributes } }. names: each
 * translation key's name. calls lists the actions performed.
 */
window.makeHassFrom = (devices, changes = {}, { names = {} } = {}) => {
  const hass = {
    states: {},
    entities: {},
    devices: Object.fromEntries(
      Object.entries(devices).map(([id, d]) => [
        id,
        {
          id,
          name: d.name ?? id,
          name_by_user: null,
          model: d.model ?? null,
          via_device_id: d.via ?? null,
          identifiers: d.identifiers ?? [[d.platform, id]],
        },
      ]),
    ),
    themes: { darkMode: true },
    locale: { language: "en", time_format: "language", time_zone: "local" },
    connected: true,
    calls: [],
    // The state as Home Assistant shows it: here with its unit
    formatEntityState(stateObj, state = stateObj.state) {
      const unit = stateObj.attributes.unit_of_measurement;
      return unit ? `${state} ${unit}` : state;
    },
    formatEntityName(stateObj, item) {
      const entry = hass.entities[stateObj.entity_id];
      if (item?.type === "device") return hass.devices[entry?.device_id]?.name ?? "";
      if (item?.type === "entity") return names[entry?.translation_key] ?? "";
      throw new Error(`formatEntityName stand-in: ${JSON.stringify(item)}`);
    },
    callWS(message) {
      return Promise.reject(new Error(`callWS stand-in: ${JSON.stringify(message)}`));
    },
    // A call's target is recorded with its data, as one entity_id
    callService(domain, service, data, target) {
      hass.calls.push({ domain, service, data: { ...(data ?? {}), ...(target ?? {}) } });
      return Promise.resolve();
    },
  };
  for (const [device_id, { platform, entities }] of Object.entries(devices)) {
    for (const [entity_id, translation_key, state, attributes = {}] of entities) {
      hass.entities[entity_id] = { entity_id, device_id, platform, translation_key: translation_key ?? undefined };
      hass.states[entity_id] = {
        entity_id,
        state,
        attributes: { friendly_name: entity_id, ...attributes },
        last_changed: new Date(Date.now() - 728000).toISOString(),
      };
    }
  }
  hass.connection = { hass };
  return Object.keys(changes).length ? changed(hass, changes) : hass;
};

/** The same hass with some states changed (a new object, as Home Assistant sends). */
window.changed = (hass, changes) => {
  const next = { ...hass, states: { ...hass.states } };
  for (const [entityId, change] of Object.entries(changes)) {
    const value = typeof change === "string" ? { state: change } : change;
    const before = hass.states[entityId];
    next.states[entityId] = { ...before, ...value, attributes: { ...before?.attributes, ...(value.attributes ?? {}) } };
  }
  return next;
};

// Home Assistant's history graph card: holds its configuration and hass
customElements.define(
  "hui-history-graph-card",
  class extends HTMLElement {
    setConfig(config) {
      this.config = config;
    }

    // Home Assistant's chart takes the width it has when it is first drawn: the feature's place (grid column) by then
    connectedCallback() {
      const feature = this.getRootNode().host;
      const wrap = feature?.parentElement?.closest("hui-card-feature") ?? feature?.getRootNode().host;
      this.drawnColumn ??= wrap?.style.gridColumn ?? "";
    }
  },
);

// Home Assistant's named theme colors, and the card variables a theme sets
document.documentElement.style.cssText = [
  "--primary-color: #03a9f4", "--red-color: #f44336", "--green-color: #4caf50", "--yellow-color: #ffeb3b",
  "--amber-color: #ffc107", "--blue-color: #2196f3", "--orange-color: #ff9800", "--purple-color: #926bc7", "--info-color: #039be5", "--success-color: #43a047", "--error-color: #db4437",
  "--cyan-color: #00bcd4", "--indigo-color: #3f51b5", "--teal-color: #009688", "--grey-color: #9e9e9e",
  "--warning-color: #ffa600", "--primary-text-color: #e1e1e1", "--secondary-text-color: #9b9b9b",
  "--card-background-color: #1c1c1c", "--ha-card-border-radius: 12px",
].join(";");

// hui-timestamp-display: Home Assistant's timestamp display (the tile card loads it)
customElements.define("hui-timestamp-display", class extends HTMLElement {});

// hui-image: Home Assistant's image element (its picture cards load it); a
// page can leave it out (window.noHuiImage) to check that the card loads it
// As Home Assistant's, it fetches its picture only while it is on screen
// (not hidden), and again each time it comes back on screen; loads counts
// the pictures it fetched.
const PIXEL = "data:image/gif;base64,R0lGODlhAQABAAAAACH5BAEKAAEALAAAAAABAAEAAAICTAEAOw==";
window.defineHuiImage = () =>
  customElements.define(
    "hui-image",
    class extends HTMLElement {
      constructor() {
        super();
        this.attachShadow({ mode: "open" }).innerHTML =
          '<div><img alt="" style="display:block;width:100%;aspect-ratio:4/3"></div>';
        const img = this.shadowRoot.querySelector("img");
        this.loads = 0;
        Object.defineProperty(img, "naturalWidth", { get: () => (this.loads ? 400 : 0) });
        Object.defineProperty(img, "naturalHeight", { get: () => (this.loads ? 300 : 0) });
        this.updateComplete = Promise.resolve();
        // Counted before anyone else hears the picture load
        this.shadowRoot.addEventListener("load", () => (this.loads += 1), true);
        this._img = img;
      }

      // Home Assistant's uses an IntersectionObserver; the test browser runs on
      // virtual time, where those are late, so this checks the layout instead
      connectedCallback() {
        const look = () => {
          if (!this.isConnected) return;
          const visible = this.checkVisibility();
          if (visible && !this._visible) this._img.src = `${PIXEL}#${this.loads + 1}`;
          this._visible = visible;
          this._look = setTimeout(look, 10);
        };
        look();
      }

      disconnectedCallback() {
        clearTimeout(this._look);
      }
    },
  );
if (!window.noHuiImage) window.defineHuiImage();

// hui-select-options-card-feature: Home Assistant's select options feature
// (it brings Home Assistant's segmented control, as its module does)
customElements.define(
  "hui-select-options-card-feature",
  class extends HTMLElement {
    connectedCallback() {
      this.style.cssText = "display:block;height:42px";
      if (!customElements.get("ha-control-select")) setTimeout(() => window.defineControlSelect(), 10);
    }
  },
);

// ha-control-select: Home Assistant's segmented control. choose(value) is a
// tap on an option, which sends value-changed as Home Assistant's does
window.defineControlSelect = () =>
  customElements.get("ha-control-select") ||
  customElements.define(
    "ha-control-select",
    class extends HTMLElement {
      connectedCallback() {
        this.style.cssText = "display:block;height:42px";
      }

      choose(value) {
        if (this.disabled) return;
        this.dispatchEvent(new CustomEvent("value-changed", { detail: { value } }));
      }
    },
  );

// Home Assistant's fan and numeric input features: a 42 px block. The
// numeric input feature brings Home Assistant's number buttons, as its
// module does
for (const name of ["fan-preset-modes", "fan-speed", "numeric-input"]) {
  customElements.define(
    `hui-${name}-card-feature`,
    class extends HTMLElement {
      connectedCallback() {
        this.style.cssText = "display:block;height:42px";
        if (name === "numeric-input" && !customElements.get("ha-control-number-buttons"))
          setTimeout(() => window.defineNumberButtons(), 10);
        if (name === "fan-speed" && !customElements.get("ha-control-select"))
          setTimeout(() => window.defineControlSelect(), 10);
      }
    },
  );
}

// ha-control-number-buttons: Home Assistant's number buttons. press(n) is a
// tap on + (n > 0) or - (n < 0), which sends value-changed as Home Assistant's does
window.defineNumberButtons = () =>
  customElements.get("ha-control-number-buttons") ||
  customElements.define(
    "ha-control-number-buttons",
    class extends HTMLElement {
      connectedCallback() {
        this.style.cssText = "display:block;height:42px";
      }

      press(n) {
        const value = Math.round((this.value + n * this.step) * 1000) / 1000;
        this.dispatchEvent(
          new CustomEvent("value-changed", {
            detail: { value: Math.min(this.max, Math.max(this.min, value)) },
          }),
        );
      }
    },
  );

// ha-input: Home Assistant's input (its number entity row loads it)
window.defineInput = () =>
  customElements.get("ha-input") || customElements.define("ha-input", class extends HTMLElement {});

// hui-light-brightness-card-feature: Home Assistant's light brightness
// feature. As Home Assistant's, its slider (min 1) sends value-changed,
// which the feature keeps to itself and sets the brightness with;
// slide(value) is a slide to that value
customElements.define(
  "hui-light-brightness-card-feature",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = '<div class="slider" style="height:42px"></div>';
      this._slider = this.shadowRoot.firstElementChild;
      this._slider.min = 1;
      this._slider.addEventListener("value-changed", (ev) => {
        ev.stopPropagation();
        this.hass.callService("light", "turn_on", {
          entity_id: this.context.entity_id,
          brightness_pct: ev.detail.value,
        });
      });
    }

    connectedCallback() {
      this.style.cssText = "display:block;height:42px";
    }

    slide(value) {
      this._slider.dispatchEvent(
        new CustomEvent("value-changed", { bubbles: true, composed: true, detail: { value } }),
      );
    }
  },
);

// ha-state-icon: Home Assistant's state icon, the entity's own icon (shown
// here as the entity_id and state it was given)
customElements.define(
  "ha-state-icon",
  class extends HTMLElement {
    connectedCallback() {
      Object.assign(this.style, { display: "inline-block", width: "24px", height: "24px" });
    }

    set stateObj(stateObj) {
      this._stateObj = stateObj;
      this.setAttribute("entity", stateObj?.entity_id ?? "");
    }

    get stateObj() {
      return this._stateObj;
    }

    // An icon given in place of the entity's
    set icon(icon) {
      this._icon = icon;
      if (icon) this.setAttribute("icon", icon);
      else this.removeAttribute("icon");
    }

    get icon() {
      return this._icon;
    }
  },
);

// ha-tile-icon: Home Assistant's tile icon, with its icon in the icon slot,
// or the entity's picture (an img that stays while its picture changes, as
// Lit keeps it). Interactive, a tap sends an action event, as Home
// Assistant's action handler does; otherwise the tap is the card's
customElements.define(
  "ha-tile-icon",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host { display: block; width: 36px; height: 36px; border-radius: 50%; }
      img { width: 36px; height: 36px; display: block; border-radius: 50%; }
    </style><slot></slot><slot name="icon"></slot>`;
      this.addEventListener("click", (ev) => {
        if (!this.interactive) return;
        ev.stopPropagation();
        this.dispatchEvent(new CustomEvent("action", { bubbles: true, composed: true, detail: { action: "tap" } }));
      });
    }

    set imageUrl(url) {
      let img = this.shadowRoot.querySelector("img");
      if (!url) {
        img?.remove();
        return;
      }
      if (!img) this.shadowRoot.append((img = document.createElement("img")));
      if (img.getAttribute("src") !== url) img.src = url;
    }
  },
);

// ha-icon: shows its icon name
customElements.define(
  "ha-icon",
  class extends HTMLElement {
    connectedCallback() {
      // Only its own size: like Home Assistant's, it keeps what the card sets (such as --spin)
      Object.assign(this.style, { display: "inline-block", width: "22px", height: "22px" });
    }
  },
);

// ha-control-switch: Home Assistant's toggle
customElements.define(
  "ha-control-switch",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host { display: block; height: var(--feature-height, 42px); }
      .switch { position: relative; height: 100%; border-radius: var(--feature-border-radius, 12px); padding: var(--control-switch-padding, 4px); }
      .switch .background { position: absolute; inset: 0; border-radius: inherit; background: #888; opacity: .2; }
      .switch .button { width: 50%; height: 100%; border-radius: 8px; background: #888; }
    </style><div class="switch"><div class="background"></div><div class="button"><ha-svg-icon></ha-svg-icon></div></div>`;
    }
  },
);

// hui-card-feature: one feature, with Home Assistant's properties (feature,
// context, hass, color). The feature's element is made from its type, as
// Home Assistant does, and given hass, the context, the color and its configuration
customElements.define(
  "hui-card-feature",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
    }

    // The tile card stand-in sets everything at once
    set setup({ config, hass, entityId }) {
      this.feature = config;
      this.context = { entity_id: entityId };
      this.hass = hass;
    }

    set feature(feature) {
      this._feature = feature;
      this._render();
    }

    get feature() {
      return this._feature;
    }

    set context(context) {
      this._context = context;
      if (this.element) this.element.context = context;
      this._render();
    }

    get context() {
      return this._context;
    }

    set hass(hass) {
      this._hass = hass;
      if (this.element) this.element.hass = hass;
      this._render();
    }

    get hass() {
      return this._hass;
    }

    _render() {
      if (this.element || !this._feature || !this._context || !this._hass) return;
      if (this._feature.type === "toggle") {
        this.shadowRoot.innerHTML = "<ha-control-switch></ha-control-switch>";
        this.element = this.shadowRoot.firstElementChild;
        return;
      }
      const type = this._feature.type;
      const element = document.createElement(
        type.startsWith("custom:") ? type.slice(7) : `hui-${type}-card-feature`,
      );
      element.setConfig?.(this._feature);
      element.hass = this._hass;
      element.context = this._context;
      element.color = this.color;
      this.element = element;
      this.shadowRoot.replaceChildren(element);
    }
  },
);

// hui-card-features: a group of features
customElements.define(
  "hui-card-features",
  class extends HTMLElement {
    constructor() {
      super();
      // Home Assistant's styles (hui-card-features): a grid, a second
      // column with a divider before each feature in it, and a last feature
      // alone in its row across both columns (wide)
      this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host {
        --feature-height: 42px; --feature-columns: 1; --feature-border-radius: var(--ha-card-features-border-radius, 12px);
        --feature-button-spacing: 12px;
        --feature-column-gap: var(--ha-card-feature-column-gap, var(--ha-card-feature-gap, 12px));
        --feature-divider-inset: var(--ha-card-feature-divider-inset, 0px);
        position: relative; width: 100%; display: grid; grid-template-columns: minmax(0, 1fr);
        gap: var(--ha-card-feature-gap, 12px) var(--feature-column-gap); box-sizing: border-box; align-content: space-evenly;
      }
      :host([columns="2"]) { grid-template-columns: repeat(2, minmax(0, 1fr)); }
      :host([columns="2"]) hui-card-feature:not(.wide) { --feature-columns: 2; }
      .wide { grid-column: 1 / -1; }
      .divided {
        box-sizing: border-box; margin-inline-start: calc(-1 * var(--feature-divider-inset));
        padding-inline-start: var(--feature-divider-inset); border-inline-start: var(--ha-card-feature-divider, 1px solid #f0f);
      }
    </style>`;
    }

    // Like Home Assistant's (a map of the features, without keys): each hui-card-feature is kept by its place and given
    // the feature now there, and it keeps the feature element it made first
    set setup({ features, hass, entityId, columns }) {
      this.columns = columns;
      this.items ??= [];
      features.forEach((config, index) => {
        let item = this.items[index];
        if (item) {
          item.feature = config;
        } else {
          item = document.createElement("hui-card-feature");
          this.items.push(item);
          this.shadowRoot.append(item);
          item.setup = { config, hass, entityId };
        }
      });
      for (const item of this.items.splice(features.length)) item.remove();
      this.place();
    }

    // How many columns the features take: a card can set it too
    get columns() {
      return this._columns ?? 1;
    }
    set columns(columns) {
      this._columns = columns;
      if (columns > 1) this.setAttribute("columns", String(columns));
      else this.removeAttribute("columns");
      this.place();
    }

    place() {
      const items = this.items ?? [];
      items.forEach((item, index) => {
        const column = index % this.columns;
        item.classList.toggle("divided", column > 0);
        item.classList.toggle("wide", this.columns > 1 && column === 0 && index === items.length - 1);
      });
    }

    set hass(hass) {
      for (const item of this.items ?? []) item.hass = hass;
    }
  },
);

// ha-tile-container: Home Assistant's tile layout, its structure and styles
// as they are (the title row's content, the feature beside it, the features
// below), so the card's layout is measured against the real one
customElements.define(
  "ha-tile-container",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" }).innerHTML = `<style>
      :host { height: 100%; width: 100%; display: flex; flex-direction: column; justify-content: space-between; --ha-ripple-hover-opacity: 0.04; }
      .container { margin: calc(-1 * var(--ha-card-border-width, 1px)); display: flex; flex-direction: column; flex: 1; }
      .row { display: flex; flex-direction: column; flex: 1; min-width: 0; }
      .container.inline .row { flex-direction: row; }
      .content {
        position: relative; display: flex; flex-direction: row; align-items: center; padding: 0 10px;
        min-height: var(--row-height, 56px); flex: 1; min-width: 0; box-sizing: border-box; gap: 10px;
      }
      .vertical { flex-direction: column; text-align: center; justify-content: center; padding: 10px var(--ha-space-2, 8px); }
      .info { display: flex; width: 100%; min-width: 0; }
      .vertical .info, .vertical ::slotted([slot="info"]) { width: 100%; flex: none; }
      ::slotted([slot="icon"]) { position: relative; padding: 6px; margin: -6px; }
      ::slotted([slot="info"]) { position: relative; min-width: 0; box-sizing: border-box; }
      ::slotted([slot="features"]) { padding: 0 var(--ha-space-3, 12px) var(--ha-space-3, 12px) var(--ha-space-3, 12px); }
      .container.inline ::slotted([slot="features-inline"]) {
        width: calc(50% - var(--column-gap, 0px) / 2 - var(--ha-space-3, 12px)); --feature-columns: 2; flex: none;
        padding: 0 var(--ha-space-3, 12px); padding-inline-start: 0;
      }
      .container.inline:not(.has-features-below) ::slotted([slot="features-inline"]),
      .container.inline:not(.fixed-height) ::slotted([slot="features-inline"]) { --feature-height: var(--ha-space-9, 36px); }
      .container.inline.has-features-below ::slotted([slot="features"]) {
        --ha-card-feature-column-gap: calc(var(--column-gap, 0px) + var(--ha-space-3, 12px) * 2);
        --ha-card-feature-divider: 1px solid var(--ha-color-border-neutral-quiet, #888);
        --ha-card-feature-divider-inset: calc(var(--ha-space-3, 12px) + var(--column-gap, 0px) / 2);
      }
    </style><div class="container"><div class="row"><div class="content"><slot name="icon"></slot>
      <div class="info" id="info"><slot name="info"></slot></div></div><slot name="features-inline"></slot></div>
      <slot name="features"></slot></div>`;
    }

    /** featurePosition, vertical and whether features show below, as Home Assistant sets them. */
    set layout({ featurePosition, vertical, below, fixed }) {
      this.shadowRoot.querySelector(".container").classList.toggle("fixed-height", !!fixed);
      const container = this.shadowRoot.querySelector(".container");
      container.classList.toggle("inline", featurePosition === "inline");
      container.classList.toggle("has-features-below", featurePosition === "inline" && below);
      this.shadowRoot.querySelector(".content").classList.toggle("vertical", !!vertical);
    }
  },
);

// Home Assistant's action handling (handle-action) for the tile card:
// fire-dom-event sends ll-custom from the card with the action's
// configuration, and perform-action performs it
function performTileAction(card, action) {
  window.actions.push(action);
  if (action.action === "fire-dom-event") {
    card.dispatchEvent(new CustomEvent("ll-custom", { bubbles: true, composed: true, detail: action }));
  } else if (action.action === "perform-action") {
    const [domain, service] = action.perform_action.split(".");
    card.hass.callService(domain, service, action.data, action.target);
  }
}

// hui-tile-card: the tile card, in Home Assistant's tile layout
// (ha-tile-container). perform(interaction) does what that interaction does
customElements.define(
  "hui-tile-card",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.updateComplete = Promise.resolve();
    }

    static async getConfigElement() {
      return document.createElement("hui-tile-card-editor");
    }

    setConfig(config) {
      this.config = config;
      this.render();
    }

    set hass(hass) {
      this._hass = hass;
      this.render();
    }

    get hass() {
      return this._hass;
    }

    perform(interaction) {
      const fallback = interaction === "tap_action" ? "more-info" : "none";
      performTileAction(this, this.config[interaction] ?? { action: fallback });
    }

    render() {
      if (!this.config || !this._hass) return;
      const stateObj = this._hass.states[this.config.entity] ?? { state: "unavailable", attributes: {} };
      const picture = this.config.show_entity_picture ? stateObj.attributes.entity_picture : null;
      if (!this.built) {
        this.built = true;
        this.shadowRoot.innerHTML = `<style>
        :host { display: block; height: 100%; }
        ha-card { display: block; height: 100%; box-sizing: border-box; position: relative;
          background: var(--ha-card-background, var(--card-background-color, #222));
          border: 1px solid var(--ha-card-border-color, #444); border-radius: var(--ha-card-border-radius, 12px); }
        ha-tile-icon { display: block; width: 36px; height: 36px; border-radius: 50%; flex: none; }
        ha-tile-info { display: block; color: var(--primary-text-color, #fff); }
        .primary { font-size: 14px; line-height: 20px; font-weight: 500; }
        .secondary { font-size: 12px; line-height: 16px; }
      </style><ha-card><ha-tile-container><ha-tile-icon slot="icon"></ha-tile-icon>
        <ha-tile-info slot="info"><div class="primary"></div><div class="secondary"></div></ha-tile-info></ha-tile-container></ha-card>`;
        this.groups = {};
        const icon = this.shadowRoot.querySelector("ha-tile-icon");
        this.shadowRoot.querySelector("ha-card").addEventListener("click", () => this.perform("tap_action"));
        icon.addEventListener("action", (ev) => {
          ev.stopPropagation();
          this.perform("icon_tap_action");
        });
      }
      {
        // Like the tile card: features below, or with "inline" the first one beside the title. A group is kept while it
        // has features (Home Assistant renders it again with the new list), and removed when it has none
        const features = this.config.features ?? [];
        // Home Assistant's computeCardFeatureLayout: with "inline" the first beside the title, the rest below in up to two columns
        const inline = this.config.features_position === "inline";
        const beside = inline ? features.slice(0, 1) : [];
        const below = inline ? features.slice(1) : features;
        const container = this.shadowRoot.querySelector("ha-tile-container");
        container.layout = {
          featurePosition: this.config.features_position,
          vertical: this.config.vertical,
          below: below.length > 0,
          // In a dashboard's section, where the card has a number of rows
          fixed: this.layout === "grid" && this.config.grid_options?.rows !== "auto",
        };
        for (const [list, slot] of [
          [beside, "features-inline"],
          [below, "features"],
        ]) {
          if (!list.length) {
            this.groups[slot]?.remove();
            delete this.groups[slot];
            continue;
          }
          let group = this.groups[slot];
          if (!group) {
            group = this.groups[slot] = document.createElement("hui-card-features");
            group.slot = slot;
            container.append(group);
          }
          group.setup = {
            features: list,
            hass: this._hass,
            entityId: this.config.entity,
            columns: slot === "features" && inline ? Math.min(list.length, 2) : 1,
          };
        }
      }
      const icon = this.shadowRoot.querySelector("ha-tile-icon");
      icon.imageUrl = picture;
      icon.interactive = !!this.config.icon_tap_action && this.config.icon_tap_action.action !== "none";
      // The name: as text, or Home Assistant's name items (the entity's name, its device's)
      const { name } = this.config;
      this.shadowRoot.querySelector(".primary").textContent =
        typeof name === "string"
          ? name
          : name
            ? [].concat(name).map((item) => this._hass.formatEntityName(stateObj, item)).join(" ")
            : (stateObj.attributes.friendly_name ?? this.config.entity);
      // The state content: the state (with its unit) and the attributes chosen
      this.shadowRoot.querySelector(".secondary").textContent = []
        .concat(this.config.state_content ?? ["state"])
        .map((key) => (key === "state" ? this._hass.formatEntityState(stateObj) : stateObj.attributes[key]))
        .filter((value) => value !== undefined && value !== "")
        .join(" · ");
      for (const group of Object.values(this.groups ?? {})) group.hass = this._hass;
    }

    // Home Assistant's: one for the title (two when vertical), and one for each feature
    getCardSize() {
      return 1 + (this.config?.vertical ? 1 : 0) + (this.config?.features?.length ?? 0);
    }

    // Home Assistant's: a row for the title (two when vertical) and one for each feature below
    getGridOptions() {
      const features = this.config?.features ?? [];
      const inline = this.config?.features_position === "inline";
      const below = inline ? features.length - 1 : features.length;
      const rows =
        1 +
        Math.ceil(below / (inline ? Math.max(Math.min(below, 2), 1) : 1)) +
        (this.config?.vertical ? 1 : 0);
      return {
        columns: 6,
        rows,
        min_columns: this.config?.vertical
          ? 3
          : features.length && this.config?.features_position === "inline"
            ? 12
            : 6,
        min_rows: rows,
      };
    }
  },
);

// hui-tile-card-editor: the tile card's editor, with its form layout in _schema (Interactions as in Home Assistant
// 2026.12), its configuration in _config, and its label and help callbacks
const uiAction = (name, defaultAction) => ({
  name,
  selector: { ui_action: { default_action: defaultAction } },
});
customElements.define(
  "hui-tile-card-editor",
  class extends HTMLElement {
    constructor() {
      super();
      this._schema = () => [
        { name: "entity", selector: { entity: {} } },
        {
          name: "content",
          type: "expandable",
          flatten: true,
          schema: [
            { name: "name", selector: { entity_name: {} } },
            {
              name: "",
              type: "grid",
              schema: [
                { name: "icon" },
                { name: "color" },
                { name: "show_entity_picture" },
                { name: "hide_state" },
              ],
            },
            { name: "state_content", selector: { ui_state_content: {} } },
          ],
        },
        {
          name: "interactions",
          type: "expandable",
          flatten: true,
          schema: [
            uiAction("tap_action", "more-info"),
            { name: "", type: "divider" },
            uiAction("icon_tap_action", "none"),
            {
              name: "",
              type: "optional_actions",
              flatten: true,
              schema: ["hold_action", "icon_hold_action", "double_tap_action", "icon_double_tap_action"].map(
                (n) => uiAction(n, "none"),
              ),
            },
          ],
        },
      ];
      this._computeLabelCallback = (schema) => `generic.${schema.name}`;
      this._computeHelperCallback = () => undefined;
      this.attachShadow({ mode: "open" }).innerHTML = "<ha-form></ha-form>";
    }

    // The State content picker asks for the states, as Home Assistant's does (Lit context)
    connectedCallback() {
      const request = new Event("context-request", { bubbles: true, composed: true });
      Object.assign(request, { context: "states", subscribe: true, callback: (states) => (this.contextStates = states) });
      this.shadowRoot.firstElementChild.dispatchEvent(request);
    }

    // Like Home Assistant's, it refuses options it does not know
    setConfig(config) {
      const known = [
        "type",
        "view_layout",
        "layout_options",
        "grid_options",
        "visibility",
        "entity",
        "name",
        "icon",
        "color",
        "show_entity_picture",
        "hide_state",
        "state_content",
        "vertical",
        "tap_action",
        "hold_action",
        "double_tap_action",
        "icon_tap_action",
        "icon_hold_action",
        "icon_double_tap_action",
        "features",
        "features_position",
        "time_format",
      ];
      const unknown = Object.keys(config).find((key) => !known.includes(key));
      if (unknown) throw new Error(`At path: ${unknown} -- Expected a value of type \`never\``);
      this._config = config;
    }

    get config() {
      return this._config;
    }

    /** The form's layout, as ha-form's schema. */
    get schema() {
      return this._schema();
    }

    /** The fields its form shows, those in groups included. */
    get fields() {
      const walk = (list) => list.flatMap((s) => (Array.isArray(s.schema) ? walk(s.schema) : [s]));
      return walk(this._schema()).filter((s) => s.name);
    }

    field(name) {
      return this.fields.find((s) => s.name === name);
    }

    labelFor(name) {
      return this._computeLabelCallback(this.field(name) ?? { name });
    }

    helperFor(name) {
      return this._computeHelperCallback(this.field(name) ?? { name });
    }

    /** Opening a feature's settings (its edit button), as Home Assistant's editor does. */
    openFeature(index) {
      const config = this._config.features[index];
      this.dispatchEvent(
        new CustomEvent("edit-sub-element", {
          bubbles: true,
          composed: true,
          detail: { config, saveConfig: () => {}, context: { entity_id: this._config.entity }, type: "feature" },
        }),
      );
      return config;
    }

    /** Change the form's values, as its ha-form does: the whole configuration goes out in config-changed. */
    change(value) {
      this.dispatchEvent(
        new CustomEvent("config-changed", {
          // With any change, Home Assistant's form also sends these defaults of its own
          detail: { config: { vertical: false, features_position: "bottom", ...this._config, ...value } },
          bubbles: true,
          composed: true,
        }),
      );
    }
  },
);

// ha-control-select-menu: Home Assistant's select menu, as its select
// feature shows one: the option in use, and wa-select with the item chosen
customElements.define(
  "ha-control-select-menu",
  class extends HTMLElement {
    constructor() {
      super();
      this.attachShadow({ mode: "open" });
      this.options = [];
    }

    set value(value) {
      this._value = value;
      queueMicrotask(() => this._render());
    }

    get value() {
      return this._value;
    }

    _render() {
      const option = (this.options ?? []).find((o) => o.value === this._value);
      this.shadowRoot.innerHTML = `<button ${this.disabled ? "disabled" : ""}><slot name="icon"></slot><span class="value"></span></button>`;
      this.shadowRoot.querySelector(".value").textContent = option?.label ?? "";
    }

    /** Choose an option, as a tap on it in the list does. */
    choose(value) {
      this.dispatchEvent(
        new CustomEvent("wa-select", { detail: { item: { value } }, bubbles: true, composed: true }),
      );
    }
  },
);

// ha-form: holds what it is given; edit(value) is an edit in the form,
// which sends value-changed with the whole value, as Home Assistant's does
customElements.define("ha-form", class extends HTMLElement {
  edit(changes) {
    const value = { ...(this.data ?? {}), ...changes };
    this.dispatchEvent(new CustomEvent("value-changed", { bubbles: true, composed: true, detail: { value } }));
  }

  /** The names of the fields it shows. */
  get fields() {
    const names = [];
    const walk = (list) => (list ?? []).forEach((s) => (Array.isArray(s.schema) ? walk(s.schema) : names.push(s.name)));
    walk(this.schema);
    return names;
  }

  field(name) {
    let found;
    const walk = (list) => (list ?? []).forEach((s) => (Array.isArray(s.schema) ? walk(s.schema) : s.name === name && (found = s)));
    walk(this.schema);
    return found;
  }

  label(name) {
    const s = this.field(name);
    return s && (this.computeLabel ? this.computeLabel(s) : s.label ?? s.name);
  }

  helper(name) {
    const s = this.field(name);
    return s && (this.computeHelper ? this.computeHelper(s) : s.helper);
  }
});
customElements.define("ha-expansion-panel", class extends HTMLElement {});
// Its domain can be set as an attribute or a property, as on Home Assistant's
customElements.define("ha-domain-icon", class extends HTMLElement {
  static observedAttributes = ["domain"];
  attributeChangedCallback(_name, _old, value) {
    this.domain = value ?? undefined;
  }
});
customElements.define("ha-button", class extends HTMLElement {
  connectedCallback() {
    this.setAttribute("role", "button");
  }
});
customElements.define("ha-icon-button", class extends HTMLElement {
  connectedCallback() {
    this.setAttribute("role", "button");
  }

  set label(label) {
    this._label = label;
    this.setAttribute("aria-label", label);
  }

  get label() {
    return this._label;
  }

  set disabled(disabled) {
    this._disabled = disabled;
    this.toggleAttribute("disabled", !!disabled);
  }

  get disabled() {
    return !!this._disabled;
  }

  click() {
    if (!this._disabled) super.click();
  }
});

// Home Assistant's conditional card: hidden (its hidden attribute) while its
// state conditions are not met, set only when that changes; its editor brings
// the conditions editor, which holds the conditions it is given
window.defineConditional = () => {
  if (customElements.get("hui-conditional-card")) return;
  customElements.define(
    "hui-conditional-card",
    class extends HTMLElement {
      static async getConfigElement() {
        if (!customElements.get("ha-card-conditions-editor"))
          customElements.define("ha-card-conditions-editor", class extends HTMLElement {});
        return document.createElement("div");
      }
      setConfig(config) {
        this._config = config;
      }
      get updateComplete() {
        return Promise.resolve(true);
      }
      set hass(hass) {
        this._hass = hass;
        const met = (this._config?.conditions ?? []).every(
          (c) => c.condition !== "state" || [].concat(c.state).includes(hass.states[c.entity]?.state),
        );
        if (this.hidden !== !met) this.toggleAttribute("hidden", !met);
      }
      get hass() {
        return this._hass;
      }
    },
  );
};

window.cardHelperCalls = [];
window.loadCardHelpers = async () => ({
  createCardElement: (config) => {
    window.cardHelperCalls.push(config);
    // A picture card brings hui-image with it, as in Home Assistant
    if (config.type === "picture-entity" && !customElements.get("hui-image"))
      setTimeout(() => window.defineHuiImage(), 10);
    // Loaded on demand, as in Home Assistant: the first one is an element without its class yet
    if (config.type === "conditional") {
      const card = document.createElement("hui-conditional-card");
      if (customElements.get("hui-conditional-card")) {
        card.setConfig(config);
        return card;
      }
      setTimeout(() => window.defineConditional(), 10);
      customElements.whenDefined("hui-conditional-card").then(() => {
        const { hass } = card;
        delete card.hass;
        customElements.upgrade(card);
        card.setConfig(config);
        if (hass) card.hass = hass;
      });
      return card;
    }
    return document.createElement(
      config.type === "tile"
        ? "hui-tile-card"
        : config.type === "history-graph"
          ? "hui-history-graph-card"
          : "div",
    );
  },
  // An entity row: a number row brings Home Assistant's input with it
  createRowElement: (config) => {
    window.cardHelperCalls.push({ row: config });
    if (!customElements.get("ha-input")) setTimeout(() => window.defineInput(), 10);
    return document.createElement("div");
  },
});

// Home Assistant's action handling (its action mixin and handle-action): a
// hass-action with a confirmation waits for an answer (window.confirming,
// answered with window.confirming.answer(true or false)); one without is
// performed at once, with the hass of the element that sent it
window.actions = [];
window.confirming = null;
document.addEventListener("hass-action", (ev) => {
  const action = ev.detail.config.tap_action;
  const sender = ev.composedPath()[0];
  const hass = sender._hass ?? sender.hass;
  window.actions.push(ev.detail);
  // Other actions (more-info, navigate, url) are only recorded
  if (action.action !== "perform-action") return;
  const perform = () => {
    const [domain, service] = action.perform_action.split(".");
    hass.callService(domain, service, action.data, action.target);
  };
  if (!action.confirmation) {
    perform();
    return;
  }
  window.confirming = {
    ...action.confirmation,
    answer: (ok) => {
      window.confirming = null;
      if (ok) perform();
    },
  };
});
