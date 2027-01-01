// The note above a card while the dashboard is edited.
import { css, html, nothing, type TemplateResult } from "lit";
import type { Config } from "./ha.js";
import { inCompact } from "./views.js";

/** For a card whose host has the noted attribute while it shows a note, and whose element with the class frame is the card. */
export const noticeStyles = css`
  :host([noted]) { display: flex; flex-direction: column; }
  :host([noted]) > .frame { flex: 1; min-height: 0; height: auto; }
  ha-alert { display: block; margin-bottom: 8px; }
`;

let alertLoaded = false;

/** One of Home Assistant's alerts with every text there is, or nothing. */
export function cardNotice(texts: string[]): TemplateResult | typeof nothing {
  const said = texts.filter(Boolean);
  if (!said.length) return nothing;
  if (!alertLoaded && !customElements.get("ha-alert")) {
    // Home Assistant loads its alert with the markdown card
    alertLoaded = true;
    void window.loadCardHelpers?.().then((helpers) => helpers.createCardElement({ type: "markdown", content: "" }));
  }
  return html`<ha-alert alert-type="info">${said.join(" ")}</ha-alert>`;
}

/**
 * The note on a card that can show its compact view (opens), and has
 * features, but none turned on for it. section is the product's section in
 * the editor; compact says which features show in the compact view.
 */
export function compactNote(config: Config, opens: boolean, section: string, compact: (feature: Config) => boolean = inCompact): string {
  const features: Config[] = Array.isArray(config.features) ? config.features : [];
  return opens && features.length && !features.some(compact)
    ? `The compact view shows no feature yet. To choose one, open this card's editor, open Views under ${section}, turn on a feature under Show in the compact view, and select Save.`
    : "";
}
