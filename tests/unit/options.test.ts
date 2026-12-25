import { describe, expect, it } from "vitest";
import {
  checkGroup, checkOptions, choiceHelp, connectionBadgeField, connectionBadgeOption, faceOf, featuresStyleOption, fromForm,
  minimalFeatures, minimalOptions, optionsOf, orList, readableOn, same, showOption, showsConnection, toForm,
  type OptionGroup, type OptionGroups,
} from "../../src/index";

const GROUPS: OptionGroups = {
  style: {
    finish: { choices: [["none", "None (theme)"], ["ash", "Ash"], ["oak", "Oak"]], default: "none" },
    pattern: { type: "number", default: 1, needs: (c) => (c.style?.finish ?? "none") !== "none" },
  },
  features_options: { style: featuresStyleOption },
  badges: {
    connection: connectionBadgeOption,
    status: { choices: [["tool", "Tool"], ["update", "Update"]], list: true, default: ["tool", "update"] },
  },
};
const error = (config: object, options = {}) => {
  try {
    checkOptions(config, GROUPS, options);
    return undefined;
  } catch (err) {
    return (err as Error).message;
  }
};

describe("errors", () => {
  it("name the values an option takes", () => {
    expect(error({ style: { finish: "blck_ash" } })).toBe("Unknown style.finish: blck_ash. Use none, ash or oak");
    expect(error({ badges: { connection: "off" } })).toBe("Unknown badges.connection: off. Use true, disconnected or false");
    expect(error({ badges: { status: ["tool", "x"] } })).toBe("Unknown badges.status: x. Use a list of tool or update");
    expect(error({ style: { pattern: "7" } })).toBe("Unknown style.pattern: 7. Use a number");
  });

  it("name the options a group has", () => {
    expect(error({ style: { finsh: "ash" } })).toBe("Unknown option: style.finsh. Use finish or pattern");
    expect(error({ style: "ash" })).toBe("style must be a group with finish or pattern");
    expect(error({ style: { constructor: 1 } })).toContain("Unknown option: style.constructor");
  });

  it("say where the part with the wrong option is", () => {
    expect(error({ badges: { x: 1 } }, { where: "members[1]" })).toContain("members[1].badges.x");
  });

  it("find the card's own names outside the groups, and leave the tile card's alone", () => {
    expect(error({ finish: "ash" }, { prefixes: ["finish"] })).toBe("Unknown option: finish. Use style, features_options or badges");
    expect(error({ finish: "ash", vertical: true, name: "x" })).toBeUndefined();
  });

  it("check a feature's settings", () => {
    const settings: OptionGroup = { show: showOption("icons") };
    expect(() => checkGroup({ type: "custom:x", show: "names" }, settings, "", ["type"])).not.toThrow();
    expect(() => checkGroup({ show: "all" }, settings)).toThrow("Unknown show: all. Use icons, names or both");
    expect(() => checkGroup(undefined, settings, "views")).not.toThrow();
    for (const wrong of ["both", null, ["show"]])
      expect(() => checkGroup(wrong, settings, "views")).toThrow(/^views must be a group with /);
  });
});

describe("defaults", () => {
  it("are filled in for the card", () => {
    expect(optionsOf({ badges: { connection: false } }, "badges", GROUPS)).toEqual({ connection: false, status: ["tool", "update"] });
    expect(optionsOf(undefined, "features_options", GROUPS)).toEqual({ style: "console" });
  });

  it("are left out when saving, with options that do nothing and empty groups", () => {
    const config = { entity: "a.b", style: { finish: "none", pattern: 7 }, features_options: { style: "console" }, badges: { connection: "disconnected", status: ["tool", "update"] } };
    expect(minimalOptions(config, GROUPS)).toEqual({ entity: "a.b", badges: { connection: "disconnected" } });
    expect(minimalOptions({ style: { finish: "ash", pattern: 7 } }, GROUPS)).toEqual({ style: { finish: "ash", pattern: 7 } });
  });

  it("are left out of features, also a default that depends on another setting", () => {
    const settings = { "custom:keys": { style: { default: "buttons" }, show: showOption((c) => (c.style === "cycle" ? "both" : "icons")) } };
    expect(minimalFeatures([{ type: "custom:keys", style: "buttons", show: "icons" }, { type: "custom:keys", style: "cycle", show: "icons" }, { type: "toggle", show: "icons" }], settings))
      .toEqual([{ type: "custom:keys" }, { type: "custom:keys", style: "cycle", show: "icons" }, { type: "toggle", show: "icons" }]);
  });

  it("compare values without regard to key order", () => {
    expect(same({ a: 1, b: { c: 2, d: 3 } }, { b: { d: 3, c: 2 }, a: 1 })).toBe(true);
    expect(same([1, 2], [2, 1])).toBe(false);
  });
});

describe("menus", () => {
  it("explain the field and only the chosen option", () => {
    expect(choiceHelp("Lead.", "b", { a: "A.", b: "B." })).toBe("Lead. B.");
    const field = connectionBadgeField("disconnected", "printer");
    expect(field.helper).toContain("only while the printer is not connected");
    expect(field.helper).not.toContain("never shown");
  });

  it("hold text for values that are not text", () => {
    const group = GROUPS.badges;
    const form = toForm({ connection: false, status: ["tool"] }, group);
    expect(form).toEqual({ connection: "false", status: ["tool"] });
    expect(fromForm(form, group)).toEqual({ connection: false, status: ["tool"] });
  });

  it("list names", () => {
    expect([orList(["a"]), orList(["a", "b"]), orList(["a", "b", "c"])]).toEqual(["a", "a or b", "a, b or c"]);
  });

  it("show a key's name when it has no icon", () => {
    expect(faceOf("icons", "mdi:x")).toEqual({ icon: true, name: false });
    expect(faceOf("icons")).toEqual({ icon: false, name: true });
    expect(faceOf("both", "mdi:x")).toEqual({ icon: true, name: true });
    expect(faceOf("names", "mdi:x", { named: false })).toEqual({ icon: true, name: false });
    expect(faceOf("icons", "mdi:x", { alwaysNamed: true })).toEqual({ icon: true, name: true });
  });
});

describe("icon badges", () => {
  it("show the connection as chosen", () => {
    expect([true, "disconnected", false].map((o) => [showsConnection(o, true), showsConnection(o, false)]))
      .toEqual([[true, true], [false, true], [false, false]]);
  });

  it("keep a letter readable on its color", () => {
    expect(readableOn("rgb(0, 0, 0)")).toBe("#fff");
    expect(readableOn("rgb(97, 97, 97)")).toBe("#fff");
    expect(readableOn("rgb(255, 235, 59)")).toBe("#000");
    expect(readableOn("color(srgb 1 0.92 0.23)")).toBe("#000");
  });
});
