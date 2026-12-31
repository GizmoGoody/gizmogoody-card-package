// The six interactions (tap, icon tap, hold, icon hold, double tap, icon
// double tap). Each has a menu in the tile card's Interactions with the
// card's own actions and Home Assistant action, which shows Home
// Assistant's own action picker below it. The card supplies its actions and
// its defaults. The functions here have no page to work on, so unit tests
// can check them.
import { same, select, type Config } from "./ha.js";
import { orList } from "./options.js";

/** One of a card's own actions, by the name it is saved under. */
export interface CardAction {
  /** Its name in the menus (such as Expanded view). */
  label: string;
  /** What it does, shown under the menu when it is chosen. */
  help: string;
  /** Not offered now (such as Toggle connection without a connection). It still shows where it is already chosen. */
  hidden?: boolean;
}

export interface Interactions {
  /** The card's own actions, by saved name (such as view-expanded), in the order the menus list them. */
  actions: Record<string, CardAction>;
  /** The card's default for an interaction, by its key (such as tap_action: "view-compact"). */
  defaults: Record<string, string>;
}

/** The interactions, by the keys the tile card saves them under, in the order its editor shows them. */
export const INTERACTIONS = [
  "tap_action",
  "icon_tap_action",
  "hold_action",
  "icon_hold_action",
  "double_tap_action",
  "icon_double_tap_action",
] as const;

// Each interaction's menu label, and the label of Home Assistant's picker below it
const LABELS: Record<string, [menu: string, picker: string]> = {
  tap_action: ["Tap behavior", "Home Assistant tap action"],
  icon_tap_action: ["Icon tap behavior", "Home Assistant icon tap action"],
  hold_action: ["Hold behavior", "Home Assistant hold action"],
  icon_hold_action: ["Icon hold behavior", "Home Assistant icon hold action"],
  double_tap_action: ["Double tap behavior", "Home Assistant double tap action"],
  icon_double_tap_action: ["Icon double tap behavior", "Home Assistant icon double tap action"],
};
// The menu choice that is not one of the card's actions
const HOME_ASSISTANT = "action";
// The key an action of the card has in the event the tile card fires for it
const EVENT_KEY = "gizmogoody_action";

/** An interaction's menu's name in the tile editor's form (never saved). */
export const menuName = (interaction: string): string => `card_${interaction}`;

/** The card's own action an interaction does, if any: as set, or by default. */
export function cardActionOf(config: Config | undefined, interaction: string, spec: Interactions): string | undefined {
  const action = config?.[interaction] ? config[interaction].action : spec.defaults[interaction];
  return typeof action === "string" && Object.hasOwn(spec.actions, action) ? action : undefined;
}

/** Whether any interaction does one of these actions of the card. */
export const doesAny = (config: Config | undefined, actions: string[], spec: Interactions): boolean =>
  INTERACTIONS.some((i) => actions.includes(cardActionOf(config, i, spec) ?? ""));

/** Check the interactions; one of the card's actions misspelled (view-… or toggle-…) throws, naming those there are. */
export function checkInteractions(config: Config, spec: Interactions, where = ""): void {
  const names = Object.keys(spec.actions);
  // The views' actions are always a card's own: a part without views (such as a member) refuses them
  const starts = [...new Set(["view-", ...names.map((name) => name.slice(0, name.indexOf("-") + 1)).filter(Boolean)])];
  for (const i of INTERACTIONS) {
    const action = config[i]?.action;
    if (typeof action === "string" && !names.includes(action) && starts.some((start) => action.startsWith(start)))
      throw new Error(
        `Unknown ${where ? `${where}.` : ""}${i}.action: ${action}. Use ${orList(names)}, or a Home Assistant action`,
      );
  }
}

/**
 * The tile card's configuration with the card's own actions as actions the
 * tile card can do: it fires ll-custom for them (see cardActionFrom).
 */
export function withCardActions(tile: Config, config: Config, spec: Interactions): Config {
  const out = { ...tile };
  for (const i of INTERACTIONS) {
    const action = cardActionOf(config, i, spec);
    if (action) out[i] = { action: "fire-dom-event", [EVENT_KEY]: action };
  }
  return out;
}

/** The card's own action an ll-custom event from its tile card asks for, if it is one. */
export function cardActionFrom(event: Event, spec: Interactions): string | undefined {
  const action = (event as CustomEvent).detail?.[EVENT_KEY];
  return typeof action === "string" && Object.hasOwn(spec.actions, action) ? action : undefined;
}

/** The configuration without the interactions that are at the card's default. */
export function minimalInteractions(config: Config, spec: Interactions): Config {
  const out = { ...config };
  for (const [i, action] of Object.entries(spec.defaults)) if (same(out[i], { action })) delete out[i];
  return out;
}

const chosenFor = (config: Config, spec: Interactions): Record<string, string> =>
  Object.fromEntries(INTERACTIONS.map((i) => [i, cardActionOf(config, i, spec) ?? HOME_ASSISTANT]));

/** An interaction's menu, and Home Assistant's picker for it only for Home Assistant action. */
function menuItems(i: string, picker: Config | undefined, chosen: string, spec: Interactions): Config[] {
  const offered = Object.entries(spec.actions).filter(([name, action]) => !action.hidden || name === chosen);
  return [
    {
      name: menuName(i),
      label: LABELS[i][0],
      helper: spec.actions[chosen]?.help ?? "Runs the Home Assistant action chosen below.",
      required: true,
      selector: select([
        ...offered.map(([name, action]): [string, string] => [name, action.label]),
        [HOME_ASSISTANT, "Home Assistant action"],
      ]),
    },
    ...(picker && chosen === HOME_ASSISTANT ? [{ ...picker, label: LABELS[i][1] }] : []),
  ];
}

/**
 * The tile editor's form with the menus in place of Home Assistant's
 * pickers in Interactions: those with a default of the card's are shown,
 * and the others are under Add interaction, each as one item named as its
 * key (as Add interaction finds it) with its menu and its picker.
 */
export function withInteractions(schema: Config[], config: Config, spec: Interactions): Config[] {
  const chosen = chosenFor(config, spec);
  return schema.map((item) => {
    if (!Array.isArray(item.schema)) return item;
    if (item.name !== "interactions") return { ...item, schema: withInteractions(item.schema, config, spec) };
    const pickers = new Map<string, Config>();
    const collect = (items: Config[]): void =>
      items.forEach((s) => (Array.isArray(s.schema) ? collect(s.schema) : s.name && pickers.set(s.name, s)));
    collect(item.schema);
    const shown = INTERACTIONS.filter((i) => i in spec.defaults);
    const added = INTERACTIONS.filter((i) => !(i in spec.defaults));
    const others = item.schema.filter((s: Config) => s.name && !(s.name in LABELS));
    return {
      ...item,
      schema: [
        ...shown.flatMap((i, at) => [
          ...(at ? [{ name: "", type: "divider" }] : []),
          ...menuItems(i, pickers.get(i), chosen[i], spec),
        ]),
        ...others,
        {
          name: "",
          type: "optional_actions",
          flatten: true,
          schema: added.map((i) => ({
            name: i,
            label: LABELS[i][0],
            type: "grid",
            flatten: true,
            column_min_width: "100%",
            schema: menuItems(i, pickers.get(i), chosen[i], spec),
          })),
        },
      ],
    };
  });
}

/**
 * What the tile editor gets: tile, without the card's own actions, which
 * the tile card's check does not know; and form, what its form shows, with
 * each menu's choice. An interaction set to one of the card's actions keeps
 * its key there, so Add interaction shows it.
 */
export function toInteractions(config: Config, spec: Interactions): { tile: Config; form: Config } {
  const chosen = chosenFor(config, spec);
  const tile = { ...config };
  const kept: Config = {};
  for (const i of INTERACTIONS)
    if (chosen[i] !== HOME_ASSISTANT && i in tile) {
      delete tile[i];
      kept[i] = undefined;
    }
  const menus = Object.fromEntries(INTERACTIONS.map((i) => [menuName(i), chosen[i]]));
  return { tile, form: { ...tile, ...kept, ...menus } };
}

/**
 * The configuration to save, from the tile editor's form. before is the
 * configuration the editor was given. Home Assistant action with nothing
 * chosen, for an interaction with a default of the card's, is saved as Home
 * Assistant's own default: leaving it out would mean the card's.
 */
export function fromInteractions(form: Config, before: Config, spec: Interactions): Config {
  const out = { ...form };
  for (const i of INTERACTIONS) {
    const menu = out[menuName(i)];
    delete out[menuName(i)];
    if (menu === undefined) {
      // No menu: the card's own action stays as it was written
      if (before[i] && cardActionOf(before, i, spec)) out[i] ??= before[i];
    } else if (menu !== HOME_ASSISTANT) {
      if (spec.defaults[i] === menu) delete out[i];
      else out[i] = { action: menu };
    } else if (out[i] === undefined && spec.defaults[i]) {
      out[i] = { action: i === "tap_action" ? "more-info" : "none" };
    }
    if (out[i] === undefined) delete out[i];
  }
  return out;
}
