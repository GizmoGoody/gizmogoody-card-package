import { afterEach, describe, expect, it, vi } from "vitest";
import {
  CardMemory, cardActionFrom, cardActionOf, checkInteractions, doesAny, featuresIn, fromInteractions, inCompact, latestOf,
  menuName, minimalInteractions, minimalTile, nextView, noteFeatures, setCompact, toInteractions, VIEW_ACTIONS, VIEW_DEFAULTS,
  withCardActions, withInteractions, withoutOptions, type Config, type Interactions,
} from "../../src/index";

const SPEC: Interactions = {
  actions: { ...VIEW_ACTIONS, "toggle-connection": { label: "Toggle connection", help: "Connects or disconnects.", hidden: true } },
  defaults: VIEW_DEFAULTS,
};
const action = (name: string) => ({ name, selector: { ui_action: {} } });
const SCHEMA: Config[] = [
  { name: "entity" },
  { name: "content", type: "expandable", schema: [{ name: "name" }, { name: "", type: "grid", schema: [{ name: "icon" }, { name: "color" }] }] },
  {
    name: "interactions", type: "expandable", schema: [
      action("tap_action"), { name: "", type: "divider" }, action("icon_tap_action"),
      { name: "", type: "optional_actions", schema: ["hold_action", "icon_hold_action", "double_tap_action", "icon_double_tap_action"].map(action) },
    ],
  },
];
const interactionsOf = (config: Config, spec = SPEC) => withInteractions(SCHEMA, config, spec)[2].schema as Config[];
const named = (items: Config[], name: string) => items.find((s) => s.name === name);
// An edit in the form: what it was given, changed, and what is then saved
const edit = (config: Config, changes: Config) => fromInteractions({ ...toInteractions(config, SPEC).form, ...changes }, config, SPEC);

describe("interactions", () => {
  it("do the card's defaults, or what is set", () => {
    expect(cardActionOf({}, "tap_action", SPEC)).toBe("view-compact");
    expect(cardActionOf({ tap_action: { action: "more-info" } }, "tap_action", SPEC)).toBeUndefined();
    expect(cardActionOf({ hold_action: { action: "view-cycle" } }, "hold_action", SPEC)).toBe("view-cycle");
    expect(doesAny({ tap_action: { action: "none" }, double_tap_action: { action: "none" } }, Object.keys(VIEW_ACTIONS), SPEC)).toBe(false);
  });

  it("reach the card through the tile card", () => {
    const tile = withCardActions({ type: "tile", hold_action: { action: "toggle" } }, { hold_action: { action: "toggle" } }, SPEC);
    expect(tile.hold_action).toEqual({ action: "toggle" });
    expect(cardActionFrom({ detail: tile.tap_action } as CustomEvent, SPEC)).toBe("view-compact");
    expect(cardActionFrom({ detail: { action: "fire-dom-event" } } as CustomEvent, SPEC)).toBeUndefined();
  });

  it("refuse a misspelled action of the card's, naming those there are", () => {
    expect(() => checkInteractions({ tap_action: { action: "view-expnded" } }, SPEC)).toThrow("Unknown tap_action.action: view-expnded. Use view-compact, view-expanded, view-cycle or toggle-connection, or a Home Assistant action");
    // A part without views, such as a member of a group
    expect(() => checkInteractions({ tap_action: { action: "view-compact" } }, { actions: { "toggle-connection": SPEC.actions["toggle-connection"] }, defaults: {} }, "members[0]"))
      .toThrow("Unknown members[0].tap_action.action: view-compact. Use toggle-connection, or a Home Assistant action");
    expect(() => checkInteractions({ tap_action: { action: "toggle" }, hold_action: { action: "perform-action" } }, SPEC)).not.toThrow();
  });
});

describe("interaction menus", () => {
  it("show those with a default, and the others under Add interaction", () => {
    const items = interactionsOf({});
    expect(items.filter((s) => s.selector).map((s) => s.label)).toEqual(["Tap behavior", "Double tap behavior"]);
    const optional = items.find((s) => s.type === "optional_actions")!;
    expect(optional.schema.map((s: Config) => s.name)).toEqual(["icon_tap_action", "hold_action", "icon_hold_action", "icon_double_tap_action"]);
  });

  it("show Home Assistant's picker only for Home Assistant action, and only the chosen action's help", () => {
    const own = interactionsOf({});
    expect(named(own, "tap_action")).toBeUndefined();
    expect(named(own, menuName("tap_action"))!.helper).toBe(VIEW_ACTIONS["view-compact"].help);
    const ha = interactionsOf({ tap_action: { action: "toggle" } });
    expect(named(ha, "tap_action")!.label).toBe("Home Assistant tap action");
  });

  it("offer a hidden action only where it is chosen", () => {
    const offered = (config: Config) => named(interactionsOf(config), menuName("tap_action"))!.selector.select.options.map((o: Config) => o.value);
    expect(offered({})).not.toContain("toggle-connection");
    expect(offered({ tap_action: { action: "toggle-connection" } })).toContain("toggle-connection");
  });

  it("leave out the tile card's options that the card replaces", () => {
    const names = JSON.stringify(withoutOptions(SCHEMA, ["entity", "icon"]));
    expect(names).not.toContain('"entity"');
    expect(names).not.toContain('"icon"');
    expect(names).toContain('"color"');
  });
});

describe("saving interactions", () => {
  it("saves nothing for an edit elsewhere", () => {
    expect(edit({ entity: "a.b" }, { name: "New" })).toEqual({ entity: "a.b", name: "New" });
    const set = { entity: "a.b", tap_action: { action: "view-cycle" }, hold_action: { action: "toggle" } };
    expect(edit(set, {})).toEqual(set);
  });

  it("saves the card's action by its name, and not its default", () => {
    expect(edit({}, { [menuName("tap_action")]: "view-expanded" })).toEqual({ tap_action: { action: "view-expanded" } });
    expect(edit({ tap_action: { action: "view-expanded" } }, { [menuName("tap_action")]: "view-compact" })).toEqual({});
    expect(minimalInteractions({ tap_action: { action: "view-compact" }, hold_action: { action: "view-compact" } }, SPEC)).toEqual({ hold_action: { action: "view-compact" } });
  });

  it("saves Home Assistant's default for Home Assistant action with nothing chosen", () => {
    expect(edit({}, { [menuName("tap_action")]: "action" })).toEqual({ tap_action: { action: "more-info" } });
    expect(edit({}, { [menuName("double_tap_action")]: "action" })).toEqual({ double_tap_action: { action: "none" } });
    expect(edit({ hold_action: { action: "view-cycle" } }, { [menuName("hold_action")]: "action" })).toEqual({});
  });

  it("keeps an interaction with an action of the card's in Add interaction, but out of the tile card's check", () => {
    const { tile, form } = toInteractions({ hold_action: { action: "view-cycle" } }, SPEC);
    expect("hold_action" in tile).toBe(false);
    expect("hold_action" in form).toBe(true);
  });

  it("keeps the card's actions when the menus are not there", () => {
    const before = { tap_action: { action: "view-cycle" } };
    expect(fromInteractions({ name: "New" }, before, SPEC)).toEqual({ name: "New", ...before });
  });
});

describe("the tile card's options", () => {
  it("are left out at their defaults, or at the card's own", () => {
    expect(minimalTile({ vertical: false, features_position: "bottom", features: [], name: "x" })).toEqual({ name: "x" });
    expect(minimalTile({ features_position: "bottom" }, { features_position: "inline" })).toEqual({ features_position: "bottom" });
    expect(minimalTile({ features_position: "inline", vertical: true }, { features_position: "inline" })).toEqual({ vertical: true });
  });
});

describe("views", () => {
  afterEach(() => vi.unstubAllGlobals());
  const storage = () => {
    const kept = new Map<string, string>();
    vi.stubGlobal("window", { localStorage: { getItem: (k: string) => kept.get(k) ?? null, setItem: (k: string, v: string) => void kept.set(k, v) } });
    return kept;
  };

  it("follow the actions, and the same action again collapses the card", () => {
    expect([nextView("collapsed", "view-compact"), nextView("compact", "view-compact"), nextView("expanded", "view-compact")]).toEqual(["compact", "collapsed", "compact"]);
    expect([nextView("collapsed", "view-expanded"), nextView("expanded", "view-expanded")]).toEqual(["expanded", "collapsed"]);
    expect(["collapsed", "compact", "expanded"].map((v) => nextView(v as never, "view-cycle"))).toEqual(["compact", "expanded", "collapsed"]);
    expect(nextView("compact", "toggle-connection")).toBeUndefined();
  });

  it("show the features of each view", () => {
    const features = [{ type: "a", views: { compact: true } }, { type: "b" }];
    expect(featuresIn("collapsed", features)).toEqual([]);
    expect(featuresIn("compact", features)).toEqual([features[0]]);
    expect(featuresIn("expanded", features)).toEqual(features);
    expect(setCompact({ type: "b" }, true)).toEqual({ type: "b", views: { compact: true } });
    expect(setCompact(features[0], false)).toEqual({ type: "a" });
    expect(inCompact(undefined)).toBe(false);
  });

  it("are remembered for each card, with what else the card keeps", () => {
    storage();
    const memory = new CardMemory<{ job: boolean }>("x-card", "a.b");
    expect(memory.load("collapsed", true)).toBe("collapsed");
    memory.write({ job: true });
    memory.write({ view: "expanded" });
    expect(memory.read()).toEqual({ job: true, view: "expanded" });
    expect(memory.load("collapsed", true)).toBe("expanded");
    expect(memory.load("collapsed", false)).toBe("collapsed");
    expect(new CardMemory("x-card", "c.d").read()).toEqual({});
  });

  it("work without storage, and with something else stored", () => {
    storage().set("x-card:a.b", "null");
    expect(new CardMemory("x-card", "a.b").read()).toEqual({});
    vi.stubGlobal("window", { get localStorage() { throw new Error("blocked"); } });
    const memory = new CardMemory("x-card", "a.b");
    expect(() => memory.write({ view: "compact" })).not.toThrow();
    expect(memory.load("collapsed", true)).toBe("collapsed");
  });
});

describe("an open feature's settings", () => {
  it("take the latest from the card's YAML", () => {
    noteFeatures([{ type: "a", x: 1 }], [{ type: "a", x: 2 }]);
    noteFeatures([{ type: "a", x: 2 }], [{ type: "a", x: 3 }]);
    expect(latestOf({ x: 1, type: "a" })).toEqual({ type: "a", x: 3 });
    expect(latestOf({ type: "a", x: 3 })).toBeUndefined();
  });
});
