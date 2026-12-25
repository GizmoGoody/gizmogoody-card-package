// A card's own options, described once: their choices and defaults. The
// card checks them, its editor leaves out those at their defaults, and
// each feature's settings use the same description.
import { keyOf, same, type Config } from "./ha.js";

/** An option's value, as saved, and its label. */
export type Choice = readonly [value: unknown, label: string];

export interface OptionSpec {
  /** The values it takes. Any value without them, or a value of the type. */
  choices?: readonly Choice[];
  type?: "boolean" | "number" | "text";
  /** The option is a list of its choices. */
  list?: boolean;
  /** What it is when it is not set; a function when that depends on the other options. */
  default?: unknown | ((config: Config) => unknown);
  /** Whether the option does anything now. One that does nothing is not saved. */
  needs?: (config: Config) => boolean;
}
/** A group's options, by name (such as finish and pattern in style). */
export type OptionGroup = Record<string, OptionSpec>;
/** A card's groups, by name (style, features_options, badges, views). */
export type OptionGroups = Record<string, OptionGroup>;

export const isGroup = (value: unknown): value is Config =>
  !!value && typeof value === "object" && !Array.isArray(value);

/** A group as given: empty when it is not set. */
export const groupOf = (config: Config | undefined, name: string): Config =>
  isGroup(config?.[name]) ? config![name] : {};

const defaultOf = (spec: OptionSpec, config: Config): unknown =>
  typeof spec.default === "function" ? spec.default(config) : spec.default;

/** Options with the defaults filled in. config is what a default that depends on other options reads. */
export function withDefaults(given: Config, group: OptionGroup, config: Config = given): Config {
  const out: Config = { ...given };
  for (const [name, spec] of Object.entries(group)) if (out[name] === undefined) out[name] = defaultOf(spec, config);
  return out;
}

/** A card's group with the defaults filled in. */
export const optionsOf = (config: Config | undefined, name: string, groups: OptionGroups): Config =>
  withDefaults(groupOf(config, name), groups[name], config ?? {});

/** Names as text: "a", "a or b", "a, b or c". */
export const orList = (names: readonly unknown[]): string =>
  names.length < 2 ? String(names[0] ?? "") : `${names.slice(0, -1).join(", ")} or ${names.at(-1)}`;

const textOf = (value: unknown): string => (typeof value === "string" ? value : keyOf(value));

function expected(spec: OptionSpec): string | undefined {
  if (spec.choices) return `${spec.list ? "a list of " : ""}${orList(spec.choices.map(([value]) => value))}`;
  if (spec.type === "boolean") return "true or false";
  return spec.type === "number" ? "a number" : spec.type === "text" ? "text" : undefined;
}

function wrongPart(value: unknown, spec: OptionSpec): { value: unknown } | undefined {
  if (spec.choices) {
    const fits = (v: unknown) => spec.choices!.some(([choice]) => choice === v);
    if (!spec.list) return fits(value) ? undefined : { value };
    if (!Array.isArray(value)) return { value };
    const wrong = value.find((v) => !fits(v));
    return wrong === undefined ? undefined : { value: wrong };
  }
  const fits =
    spec.type === "boolean" ? typeof value === "boolean"
    : spec.type === "number" ? Number.isFinite(value)
    : spec.type === "text" ? typeof value === "string"
    : true;
  return fits ? undefined : { value };
}

/**
 * Check a set of options; a wrong one throws, naming what it can be.
 * path is where they are (such as style, or members[1].style); known are
 * other names allowed there (such as a feature's type). A group that is not
 * set is fine; anything else that is not a group throws too.
 */
export function checkGroup(given: unknown, group: OptionGroup, path = "", known: string[] = []): void {
  if (given === undefined) return;
  if (!isGroup(given)) throw new Error(`${path || "The options"} must be a group with ${orList(Object.keys(group))}`);
  const at = (name: string) => (path ? `${path}.${name}` : name);
  for (const [name, value] of Object.entries(given)) {
    if (known.includes(name)) continue;
    const spec = Object.hasOwn(group, name) ? group[name] : undefined;
    if (!spec) throw new Error(`Unknown option: ${at(name)}. Use ${orList(Object.keys(group))}`);
    if (value === undefined) continue;
    const wrong = wrongPart(value, spec);
    if (wrong) throw new Error(`Unknown ${at(name)}: ${textOf(wrong.value)}. Use ${expected(spec)}`);
  }
}

/**
 * Check a card's groups; a wrong option or value throws, naming what it can
 * be. where is the part of the card it checks (such as members[1]), and
 * prefixes the starts of names that can only be the card's own: an option
 * outside the groups that starts so, and is not in known, is an error. (Any
 * other name can be the tile card's, which has its own check.)
 */
export function checkOptions(
  config: Config,
  groups: OptionGroups,
  { where = "", prefixes = [], known = [] }: { where?: string; prefixes?: string[]; known?: string[] } = {},
): void {
  const at = (name: string) => (where ? `${where}.${name}` : name);
  const names = [...Object.keys(groups), ...known];
  for (const name of Object.keys(config))
    if (!names.includes(name) && prefixes.some((prefix) => name.startsWith(prefix)))
      throw new Error(`Unknown option: ${at(name)}. Use ${orList(names)}`);
  for (const [name, group] of Object.entries(groups)) checkGroup(config[name], group, at(name));
}

/** Options without those at their defaults and those that do nothing. */
export function minimalGroup(given: Config, group: OptionGroup, config: Config = given): Config {
  return Object.fromEntries(
    Object.entries(given).filter(([name, value]) => {
      if (value === undefined) return false;
      const spec = Object.hasOwn(group, name) ? group[name] : undefined;
      if (!spec) return true;
      return !(spec.needs && !spec.needs(config)) && !same(value, defaultOf(spec, config));
    }),
  );
}

/** A card's configuration as its editor saves it: no option at its default, none that does nothing, no empty group. */
export function minimalOptions(config: Config, groups: OptionGroups): Config {
  const out: Config = { ...config };
  for (const [name, group] of Object.entries(groups)) {
    const kept = minimalGroup(groupOf(config, name), group, config);
    if (Object.keys(kept).length) out[name] = kept;
    else delete out[name];
  }
  return out;
}

/** Features without their settings at their defaults, by feature type (custom:…); any other feature as it is. */
export function minimalFeatures(features: unknown, settings: Record<string, OptionGroup>): unknown {
  if (!Array.isArray(features)) return features;
  return features.map((feature) => {
    const group = isGroup(feature) && Object.hasOwn(settings, feature.type) ? settings[feature.type] : undefined;
    return group ? minimalGroup(feature, group) : feature;
  });
}

/** Options as a form holds them: a menu's values are text, so true and false become "true" and "false". */
export function toForm(values: Config, group: OptionGroup): Config {
  const out: Config = { ...values };
  for (const [name, spec] of Object.entries(group))
    if (spec.choices && !spec.list && out[name] !== undefined) out[name] = String(out[name]);
  return out;
}

/** Options from a form's values: each menu's text as the value it stands for. */
export function fromForm(values: Config, group: OptionGroup): Config {
  const out: Config = { ...values };
  for (const [name, spec] of Object.entries(group)) {
    const choice = spec.list ? undefined : spec.choices?.find(([value]) => String(value) === out[name]);
    if (choice) out[name] = choice[0];
  }
  return out;
}
