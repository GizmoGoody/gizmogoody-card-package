// Menus and their help, and the menus every card has.
import { select, type Config } from "./ha.js";
import type { Choice, OptionSpec } from "./options.js";

/** A menu's help: what the field is for, then only the chosen option's help. */
export const choiceHelp = (lead: string, chosen: unknown, help: Record<string, string>): string =>
  [lead, help[String(chosen)]].filter(Boolean).join(" ");

export interface Menu {
  name: string;
  label: string;
  choices: readonly Choice[];
  /** The option chosen now. */
  chosen: unknown;
  /** What the field is for. */
  lead?: string;
  /** Each choice's help, by its value. */
  help?: Record<string, string>;
}

/** A menu for a form (its values are text: see toForm and fromForm). */
export const menuField = ({ name, label, choices, chosen, lead = "", help = {} }: Menu): Config => ({
  name,
  label,
  required: true,
  helper: choiceHelp(lead, chosen, help),
  selector: select(choices.map(([value, text]) => [String(value), text])),
});

/** A form's label and help, from each field's own. */
export const fieldLabel = (field: Config): string => field.label ?? field.title ?? field.name;
export const fieldHelper = (field: Config): string | undefined => field.helper;

// Features style: how a feature's controls sit on a product's finish
export const FEATURES_STYLES: [string, string][] = [
  ["match", "Match style"],
  ["flat", "Flat"],
  ["console", "Console"],
];
export const DEFAULT_FEATURES_STYLE = "console";
export const featuresStyleOption: OptionSpec = { choices: FEATURES_STYLES, default: DEFAULT_FEATURES_STYLE };

/** The Features style menu. surface is what the controls sit on (such as frame or finish). */
export const featuresStyleField = (chosen: unknown, surface: string): Config =>
  menuField({
    name: "style",
    label: "Features style",
    choices: FEATURES_STYLES,
    chosen,
    lead: `How the features' controls sit on the ${surface}.`,
    help: {
      match: `Match style: the controls sit directly on the ${surface}.`,
      flat: `Flat: each control sits on a plain patch in the ${surface}'s color.`,
      console: `Console: each control sits in a channel pressed into the ${surface}.`,
    },
  });

// Show: what a feature's keys show
export const SHOWS: [string, string][] = [
  ["icons", "Icons"],
  ["names", "Names"],
  ["both", "Icons and names"],
];
export const showOption = (fallback: OptionSpec["default"]): OptionSpec => ({ choices: SHOWS, default: fallback });

/** The Show menu of a feature with keys. */
export const showField = (chosen: unknown): Config =>
  menuField({
    name: "show",
    label: "Show",
    choices: SHOWS,
    chosen,
    lead: "What each key shows.",
    help: {
      icons: "Icons: each key shows its icon.",
      names: "Names: each key shows its name.",
      both: "Icons and names: each key shows its icon and its name.",
    },
  });

/**
 * What a key shows: its icon unless Names is chosen, its name unless Icons
 * is chosen; a key without an icon shows its name, and one without a name
 * (named: false) its icon. alwaysNamed is for text that says more than the
 * key's name, such as a reading, which shows with Icons too. A key without
 * its name showing still needs it as aria-label and title.
 */
export function faceOf(
  show: unknown,
  icon?: string,
  { named = true, alwaysNamed = false }: { named?: boolean; alwaysNamed?: boolean } = {},
): { icon: boolean; name: boolean } {
  const hasIcon = !!icon && (show !== "names" || !named);
  return { icon: hasIcon, name: named && (show !== "icons" || !hasIcon || alwaysNamed) };
}
