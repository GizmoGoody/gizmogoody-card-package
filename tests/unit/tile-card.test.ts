import { describe, expect, it } from "vitest";
import { InnerTile, type TileCard } from "../../src/tile-card.js";

// A tile card as Home Assistant's: it draws after it is given a
// configuration, its features' holder draws after that, and each feature
// element is kept by its place and keeps the feature it was made from
function makeTile() {
  let given: string[] = [];
  let tileDrawn = Promise.resolve();
  let groupDrawn = Promise.resolve();
  let waiting = false;
  const elements: { made: string }[] = [];
  const draw = () => {
    given.forEach((name, i) => (elements[i] ??= { made: name }));
    elements.splice(given.length);
  };
  const group = { get updateComplete() { return groupDrawn; } };
  const tile = {
    shadowRoot: { querySelectorAll: () => [group] },
    get updateComplete() { return tileDrawn; },
    setConfig(config: { features?: { type: string }[] }) {
      const next = (config.features ?? []).map((f) => f.type);
      given = next;
      if (waiting) return;
      waiting = true;
      tileDrawn = Promise.resolve().then(() => {
        waiting = false;
        groupDrawn = Promise.resolve().then(() => undefined).then(draw);
      });
    },
  };
  return { tile: tile as unknown as TileCard, elements, names: () => elements.map((el) => el.made) };
}
const list = (names: string, extra = {}) => ({ type: "tile", entity: "light.a", features: [...names].map((type) => ({ type })), ...extra });
const drawn = () => new Promise((done) => setTimeout(done, 5));
async function start(names: string) {
  const { tile, elements, names: shown } = makeTile();
  const inner = new InnerTile(() => {});
  inner.element = tile;
  inner.configure(list(names));
  await drawn();
  expect(shown().join("")).toBe(names);
  return { inner, elements, shown: () => shown().join("") };
}

describe("InnerTile", () => {
  it("gives each place its own feature, whatever was there", async () => {
    const { inner, shown } = await start("abc");
    for (const names of ["xyz", "ab", "b", "", "abc", "acb"]) {
      inner.configure(list(names));
      await drawn();
      expect(shown()).toBe(names);
    }
  });

  it("keeps the elements of the features at the start that stay, so a key held there is not lost", async () => {
    const { inner, elements, shown } = await start("abcd");
    const [a, b] = elements;
    for (const names of ["abd", "ab", "abxy"]) {
      inner.configure(list(names));
      await drawn();
      expect(shown()).toBe(names);
      expect(elements[0]).toBe(a);
      expect(elements[1]).toBe(b);
    }
  });

  it("makes them again for another entity or position", async () => {
    const { inner, elements } = await start("ab");
    const before = elements[0];
    inner.configure(list("ab", { features_position: "inline" }));
    await drawn();
    expect(elements[0]).not.toBe(before);
    const then = elements[0];
    inner.configure(list("ab", { features_position: "inline", entity: "light.b" }));
    await drawn();
    expect(elements[0]).not.toBe(then);
  });

  it("is right when a change comes before the last one is drawn, at any moment", async () => {
    for (let ticks = 0; ticks < 16; ticks++)
      for (const [second, third] of [["ac", "ab"], ["a", "ac"], ["xb", "ab"], ["ab", "ac"], ["abc", "axc"]]) {
        const { inner, shown } = await start("ab");
        inner.configure(list(second));
        for (let i = 0; i < ticks; i++) await Promise.resolve();
        inner.configure(list(third));
        await drawn();
        expect(`${ticks} ${second}: ${shown()}`).toBe(`${ticks} ${second}: ${third}`);
      }
  });
});
