import { describe, expect, it } from "vitest";
import { featurePlaces, statesWith, type HassEntity } from "../../src/index";

const small = { tall: false, full: false, height: 36 };
const picture = { tall: true, full: false, height: 200 };

describe("the features' places in two columns", () => {
  it("alternates left and right, and stretches a last feature alone in its row", () => {
    expect(featurePlaces([small, small, small], 12, true).places).toEqual([
      { column: "1", row: "1", columns: 2 },
      { column: "2", row: "1", columns: 2 },
      { column: "1 / -1", row: "2", columns: 1 },
    ]);
  });

  it("leaves a last feature alone in one column when it is not to stretch", () => {
    expect(featurePlaces([small, small, small], 12, false).places[2]).toEqual({ column: "1", row: "2", columns: 2 });
  });

  it("fills the column beside a tall feature, one feature per row", () => {
    const { places, rows } = featurePlaces([picture, small, small], 12, true);
    expect(places).toEqual([
      { column: "1", row: "1 / span 2", columns: 2 },
      { column: "2", row: "1", columns: 2 },
      { column: "2", row: "2", columns: 2 },
    ]);
    expect(rows).toEqual(["auto", "1fr"]);
  });

  it("gives a full feature both columns, and never leaves an empty half before it", () => {
    const { places } = featurePlaces([small, { ...picture, full: true }], 12, false);
    expect(places.map((place) => place.column)).toEqual(["1 / -1", "1 / -1"]);
  });
});

describe("states with one state in place of the entity's", () => {
  const states = { "light.a": { state: "on" }, "light.b": { state: "off" } } as unknown as Record<string, HassEntity>;
  const given = { state: "changed" } as HassEntity;
  const seen = statesWith(states, "light.a", given);

  it("reads the others through, and copies nothing", () => {
    expect(seen["light.a"]).toBe(given);
    expect(seen["light.b"]).toBe(states["light.b"]);
    expect(states["light.a"].state).toBe("on");
  });

  it("lists every entity, also when it is spread", () => {
    expect({ ...seen }).toEqual({ "light.a": given, "light.b": states["light.b"] });
  });
});
