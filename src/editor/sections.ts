// The parts of a card's editor around the tile card's options: the device
// field above them, and the product's section below them.
import { css, html, nothing, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { memo, type Config, type HomeAssistant } from "../ha.js";
import { fieldHelper, fieldLabel } from "../menus.js";
import { inCompact, setCompact } from "../views.js";

export const editorStyles = css`
  .device-field {
    display: block;
    margin-bottom: 24px;
  }
  ha-expansion-panel {
    display: block;
    --expansion-panel-content-padding: 0;
    border-radius: var(--ha-border-radius-md, 8px);
    --ha-card-border-radius: var(--ha-border-radius-md, 8px);
  }
  ha-expansion-panel.product {
    margin-top: 24px;
  }
  ha-expansion-panel > [slot="header"] {
    margin: 0;
    font-size: inherit;
    font-weight: inherit;
  }
  .section-content {
    padding: 12px;
    display: grid;
    gap: 16px;
  }
  .feature-switches > div {
    color: var(--primary-text-color);
  }
  .feature-switches > p {
    margin: 8px 0;
    color: var(--secondary-text-color);
    font-size: var(--ha-font-size-s, 12px);
  }
`;

export interface DeviceField {
  hass?: HomeAssistant;
  /** What the device is (Printer, Subwoofer, Laser). */
  label: string;
  /** Which devices to offer: the filters of Home Assistant's device picker (such as integration and entity). */
  filter: Config;
  /** The card's entity: its device is the one shown. */
  entity?: string;
  helper?: string;
  /** The entity the card saves for a device. */
  entityOf: (device: string) => string | undefined;
  picked: (entity: string) => void;
}

/** Home Assistant's device picker, for a card that saves an entity: the editor translates the device to its entity. */
export function deviceField({ hass, label, filter, entity, helper, entityOf, picked }: DeviceField): TemplateResult {
  const schema = memo([{ name: "device", label, required: true, ...(helper ? { helper } : {}), selector: { device: filter } }]);
  return html`<ha-form
    class="device-field"
    .hass=${hass}
    .schema=${schema}
    .data=${{ device: entity ? hass?.entities?.[entity]?.device_id : undefined }}
    .computeLabel=${fieldLabel}
    .computeHelper=${fieldHelper}
    @value-changed=${(ev: CustomEvent) => {
      ev.stopPropagation();
      const device = ev.detail.value?.device;
      const next = device ? entityOf(device) : undefined;
      if (next && next !== entity) picked(next);
    }}
  ></ha-form>`;
}

/** The one outer section with the card's own options, named for the product, with its brand icon in color. */
export const productSection = (hass: HomeAssistant | undefined, domain: string, title: string, content: unknown): TemplateResult =>
  html`<ha-expansion-panel class="product" outlined expanded>
    <ha-domain-icon slot="leading-icon" .hass=${hass} .domain=${domain} brand-fallback></ha-domain-icon>
    <div slot="header" role="heading" aria-level="3">${title}</div>
    <div class="section-content">${content}</div>
  </ha-expansion-panel>`;

/** A section inside the product's, for content a form cannot hold. (In a form, use a field of type expandable.) */
export const innerSection = (title: string, content: unknown, { expanded = false, id }: { expanded?: boolean; id?: string } = {}): TemplateResult =>
  html`<ha-expansion-panel id=${ifDefined(id)} outlined .expanded=${expanded}>
    <div slot="header" role="heading" aria-level="4">${title}</div>
    <div class="section-content">${content}</div>
  </ha-expansion-panel>`;

/** A feature's name, as Home Assistant's list of features has it. */
export function featureName(hass: HomeAssistant | undefined, type: string): string {
  const custom = window.customCardFeatures?.find((feature) => `custom:${feature.type}` === type);
  const localize = hass?.localize as ((key: string) => string) | undefined;
  return (custom?.name as string | undefined) || localize?.(`ui.panel.lovelace.editor.features.types.${type}.label`) || type;
}

export interface FeatureSwitches {
  hass?: HomeAssistant;
  features: unknown;
  /** The list with a feature's switch turned over. */
  changed: (features: Config[]) => void;
  label?: string;
  help?: string;
  isOn?: (feature: Config) => boolean;
  turn?: (feature: Config, on: boolean) => Config;
}

/**
 * Show in the compact view, for the Views section: a switch for each
 * feature, by its name, Home Assistant's own included. Each is saved in its
 * feature. A card with more than one such choice gives each list a label,
 * and what its switches read and set.
 */
export function featureSwitches({
  hass, features, changed, label = "Show in the compact view",
  help = "On: the feature also shows in the compact view. Off: only in the expanded view.", isOn = inCompact, turn = setCompact,
}: FeatureSwitches): TemplateResult | typeof nothing {
  const all: Config[] = Array.isArray(features) ? features : [];
  if (!all.length) return nothing;
  const schema = all.map((feature, i) => ({ name: String(i), label: featureName(hass, String(feature?.type)), selector: { boolean: {} } }));
  const data = Object.fromEntries(all.map((feature, i) => [String(i), isOn(feature)]));
  return html`<div class="feature-switches" role="group" aria-label=${label}>
    <div>${label}</div>
    <p>${help}</p>
    <ha-form .hass=${hass} .schema=${memo(schema)} .data=${data} .computeLabel=${fieldLabel} .computeHelper=${fieldHelper}
      @value-changed=${(ev: CustomEvent) => {
        ev.stopPropagation();
        const next = ev.detail.value;
        if (all.some((_, i) => next[i] !== data[i])) changed(all.map((feature, i) => (next[i] !== data[i] ? turn(feature, next[i] === true) : feature)));
      }}></ha-form>
  </div>`;
}
