// The parts of a card's editor around the tile card's options: the device
// field above them, and the product's section below them.
import { css, html, type TemplateResult } from "lit";
import { ifDefined } from "lit/directives/if-defined.js";
import { memo, type Config, type HomeAssistant } from "../ha.js";
import { fieldHelper, fieldLabel } from "../menus.js";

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
