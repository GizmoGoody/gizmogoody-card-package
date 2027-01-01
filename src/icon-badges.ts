// The badges on the corners of a card's icon: the connection at the bottom
// right, needs attention at the top right, the mode at the bottom left.
import { css, html, nothing, type TemplateResult } from "lit";
import { styleMap } from "lit/directives/style-map.js";
import { ifDefined } from "lit/directives/if-defined.js";
import { readableOn } from "./contrast.js";
import type { Config, HassEntity, HomeAssistant } from "./ha.js";
import { menuField } from "./menus.js";
import type { OptionSpec } from "./options.js";

export type BadgeKind = "connection" | "attention" | "mode";

export interface IconBadge {
  /** A letter or number, in a colored circle; or an icon, colored, without a circle. */
  text?: string;
  icon?: string;
  /** An entity's own icon, as Home Assistant shows it (its state's or the integration's too), in place of icon. */
  entity?: { hass: HomeAssistant; stateObj: HassEntity };
  /** Any CSS color. */
  color: string;
  /** What it says, for a pointer resting on it and for assistive technology. */
  label: string;
  /** The color of the letter or number; without it, white or black, whichever reads better on the color. */
  textColor?: string;
}

/** What is behind the icon, for the halo that keeps an icon badge readable: the theme's card, or a dark or light finish. */
export type BadgeSurface = "theme" | "dark" | "light";

// Where each badge's middle is, from the icon's
const CORNERS: Record<BadgeKind, [x: number, y: number]> = {
  connection: [1, 1],
  attention: [1, -1],
  mode: [-1, 1],
};

export const iconBadgeStyles = css`
  .icon-badge {
    --icon-badge-halo: var(--ha-card-background, var(--card-background-color, #fff));
    position: absolute;
    z-index: 3;
    box-sizing: border-box;
    width: 18px;
    height: 18px;
    margin: -9px 0 0 -9px;
    display: grid;
    place-items: center;
    pointer-events: none;
    line-height: 1;
  }
  .icon-badge:not([data-placed]) {
    visibility: hidden;
  }
  /* The ring is in the card's color: a card with a finish gives the finish's as --icon-badge-ring */
  .icon-badge.text {
    border: 2px solid var(--icon-badge-ring, var(--icon-badge-halo));
    border-radius: 50%;
    background: var(--icon-badge-color);
    color: #fff;
    font: 700 10px/1 var(--ha-font-family-body, inherit);
    text-shadow: none;
  }
  .icon-badge.icon {
    color: var(--icon-badge-color);
    filter: drop-shadow(0 0 1px var(--icon-badge-halo)) drop-shadow(0 0 2px var(--icon-badge-halo));
  }
  /* A badge is outside the tile card, so without this its gray would be the
     theme's, which disappears on a light finish in a dark theme */
  .icon-badge.dark {
    --secondary-text-color: #dadada;
    --icon-badge-halo: rgba(0, 0, 0, 0.9);
  }
  .icon-badge.light {
    --secondary-text-color: #3c434b;
    --icon-badge-halo: rgba(255, 255, 255, 0.95);
  }
  .icon-badge ha-icon,
  .icon-badge ha-state-icon {
    --mdc-icon-size: 16px;
    display: flex;
    width: 16px;
    height: 16px;
  }
`;

/** A badge on the icon, or nothing without one. Call placeIconBadges after it is drawn. */
export const iconBadge = (
  kind: BadgeKind,
  badge: IconBadge | undefined,
  surface: BadgeSurface = "theme",
): TemplateResult | typeof nothing =>
  badge
    ? html`<span
        class="icon-badge ${badge.entity || badge.icon ? "icon" : "text"} ${surface}"
        data-badge=${kind}
        data-text-color=${ifDefined(badge.textColor)}
        role="img"
        title=${badge.label}
        aria-label=${badge.label}
        style=${styleMap({ "--icon-badge-color": badge.color })}
        >${badge.entity
          ? html`<ha-state-icon aria-hidden="true" .hass=${badge.entity.hass} .stateObj=${badge.entity.stateObj}></ha-state-icon>`
          : badge.icon
            ? html`<ha-icon aria-hidden="true" .icon=${badge.icon}></ha-icon>`
            : badge.text}</span
      >`
    : nothing;

/**
 * Put the badges on the edge of the icon. frame is the element they are
 * placed in (position: relative), and icon the picture they sit on; edge is
 * the size of what shows of it (1: all of it).
 */
export function placeIconBadges(frame: HTMLElement, icon: Element | null | undefined, edge = 1): void {
  const badges = frame.querySelectorAll<HTMLElement>(".icon-badge");
  const box = icon?.getBoundingClientRect();
  if (!badges.length || !box?.width) return;
  const outer = frame.getBoundingClientRect();
  // A card can be drawn at another scale (as in the card picker)
  const scale = outer.width / frame.offsetWidth || 1;
  const x = (box.left - outer.left + box.width / 2) / scale - frame.clientLeft;
  const y = (box.top - outer.top + box.height / 2) / scale - frame.clientTop;
  // Home Assistant pads its icon for a larger tap area, which does not show
  const { paddingLeft, paddingRight } = getComputedStyle(icon!);
  const width = box.width / scale - (parseFloat(paddingLeft) || 0) - (parseFloat(paddingRight) || 0);
  const away = (width / 2) * edge * Math.SQRT1_2;
  for (const badge of badges) {
    const [right, down] = CORNERS[badge.dataset.badge as BadgeKind];
    badge.style.left = `${x + right * away}px`;
    badge.style.top = `${y + down * away}px`;
    if (badge.classList.contains("text"))
      badge.style.color = badge.dataset.textColor ?? readableOn(getComputedStyle(badge).backgroundColor);
    badge.dataset.placed = "";
  }
}

/** The kind of connection, as an icon and the same one crossed out. entity gives the icon while connected, where the integration has one for each kind. */
export interface ConnectionIcons {
  icon?: string;
  entity?: IconBadge["entity"];
  off: string;
}

/** What the Connection badge shows, the same on every card: blue while connected, gray (the theme's, or one that suits the finish) and "Not connected" while not. label is for while connected. */
export const connectionLook = (connected: boolean, { icon, entity, off }: ConnectionIcons, label = "Connected"): IconBadge =>
  connected
    ? { ...(entity ? { entity } : { icon }), color: "var(--blue-color, #2196f3)", label }
    : { icon: off, color: "var(--secondary-text-color)", label: "Not connected" };

// The Connection badge option (badges.connection)
export const CONNECTION_BADGE: [boolean | "disconnected", string][] = [
  [true, "Show"],
  ["disconnected", "Show only when not connected"],
  [false, "Hide"],
];
export const connectionBadgeOption: OptionSpec = { choices: CONNECTION_BADGE, default: true };

/** Whether the Connection badge shows. */
export const showsConnection = (option: unknown, connected: boolean): boolean =>
  option === true || (option === "disconnected" && !connected);

/** The Connection badge menu. thing is what connects (such as printer); help replaces a choice's own help. */
export const connectionBadgeField = (chosen: unknown, thing: string, help: Record<string, string> = {}): Config =>
  menuField({
    name: "connection",
    label: "Connection badge",
    choices: CONNECTION_BADGE,
    chosen,
    lead: "Shown at the bottom right of the card's icon.",
    help: {
      true: `Show: whether the ${thing} is connected.`,
      disconnected: `Show only when not connected: only while the ${thing} is not connected.`,
      false: "Hide: never shown.",
      ...help,
    },
  });
