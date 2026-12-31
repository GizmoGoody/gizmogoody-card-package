/**
 * Helpers for a card's page tests, which run in Home Assistant's own page
 * with its real frontend. A card's file registers tests, and pictures for
 * the gallery:
 *
 *   cardUi.standard({ config, ... });               // the tests every card takes
 *   cardUi.test("K-1 name", async () => { ... });   // on every run
 *   cardUi.test("K-2 name", async () => { ... }, { detailed: true });  // only in the detailed test
 *   cardUi.gallery(() => [{ name: "Night", config: { ... } }]);
 *
 * A test acts as a person does, or as the editor's form does (the same
 * events), and throws when something is wrong. driver.mjs runs them.
 */
(() => {
  const TYPE = window.cardUiOptions.type;
  const LEVEL = window.cardUiOptions.level;
  const tests = [];
  let pictures = () => [];

  const hass = () => document.querySelector("home-assistant").hass;
  const sleep = (ms) => new Promise((resolve) => setTimeout(resolve, ms));
  async function until(check, what, ms = 10000) {
    const end = Date.now() + ms;
    let last;
    while (Date.now() < end) {
      try {
        const value = await check();
        if (value) return value;
      } catch (err) {
        last = err;
      }
      await sleep(50);
    }
    throw new Error(`Timed out waiting for ${what}${last ? ` (${last})` : ""}`);
  }

  // The same values: an object's keys in any order (the saved YAML keeps no order that matters), a list's in its own
  const sorted = (value) =>
    Array.isArray(value)
      ? value.map(sorted)
      : value && typeof value === "object"
        ? Object.fromEntries(Object.keys(value).sort().map((key) => [key, sorted(value[key])]))
        : value;
  const same = (a, b) => JSON.stringify(sorted(a)) === JSON.stringify(sorted(b));
  function expect(ok, message) {
    if (!ok) throw new Error(message);
  }
  function expectEqual(actual, expected, what) {
    expect(same(actual, expected), `${what}: expected ${JSON.stringify(expected)}, got ${JSON.stringify(actual)}`);
  }

  /** Every element matching a selector inside an element and its shadow trees. */
  const deep = (root, selector, found = []) => {
    for (const el of [...(root.shadowRoot ? root.shadowRoot.querySelectorAll("*") : []), ...root.querySelectorAll("*")]) {
      if (el.matches(selector)) found.push(el);
      if (el.shadowRoot) deepIn(el.shadowRoot, selector, found);
    }
    return found;
  };
  const deepIn = (root, selector, found) => {
    for (const el of root.querySelectorAll("*")) {
      if (el.matches(selector)) found.push(el);
      if (el.shadowRoot) deepIn(el.shadowRoot, selector, found);
    }
  };
  const isShown = (el) => el.getClientRects().length > 0 && getComputedStyle(el).visibility !== "hidden";

  function stage() {
    // Inside Home Assistant's own element, which gives everything in it its states, texts and formats
    const home = document.querySelector("home-assistant").shadowRoot;
    let el = home.getElementById("card-stage");
    if (!el) {
      el = document.createElement("div");
      el.id = "card-stage";
      Object.assign(el.style, {
        position: "absolute", left: "0", top: "0", width: "460px", padding: "16px", zIndex: "10000",
        display: "grid", gap: "12px", boxSizing: "border-box",
        background: "var(--primary-background-color)", color: "var(--primary-text-color)",
      });
      home.append(el);
    }
    return el;
  }

  /** The dashboard's lovelace object, which the dashboard gives every editor. */
  const lovelace = () => deep(document, "hui-root")[0]?.lovelace;

  const tileOf = (card) => deep(card, "hui-tile-card")[0];
  // A feature's element has no box of its own: what it draws does
  /** The features the card shows now: its own, not Home Assistant's features inside one of them. */
  const featuresShown = (card) => {
    const all = deep(tileOf(card), "hui-card-feature");
    const inner = new Set(all.flatMap((el) => deep(el, "hui-card-feature").filter((other) => other !== el)));
    return all.filter((el) => !inner.has(el) && (isShown(el) || deep(el, "*").some(isShown)));
  };

  /** Show the card, once its tile card has drawn. */
  async function show(config, { type = TYPE, states } = {}) {
    const card = document.createElement(type);
    card.setConfig({ type: `custom:${type}`, ...config });
    card.hass = states ? { ...hass(), states } : hass();
    stage().append(card);
    await until(() => tileOf(card)?.shadowRoot?.querySelector("ha-tile-icon"), "the tile card");
    return card;
  }

  /**
   * An editor as the dashboard hosts it: hass and lovelace set, and every
   * saved configuration handed back to it (and kept in saved).
   */
  function host(editor, config) {
    editor.hass = hass();
    if (lovelace()) editor.lovelace = lovelace();
    const saved = [];
    editor.addEventListener("config-changed", (ev) => {
      saved.push(ev.detail.config);
      editor.setConfig(ev.detail.config);
    });
    stage().append(editor);
    editor.setConfig(config);
    return { editor, saved };
  }
  const tileEditorIn = (editor) =>
    until(
      () => deep(editor, "*").find((el) => /tile(-card)?-editor$/.test(el.localName)),
      "the tile card's editor",
    ).then(async (el) => {
      await until(() => el.shadowRoot?.querySelector("ha-form"), "the tile card editor's form");
      return el;
    });
  const formOf = (tileEditor) => tileEditor.shadowRoot.querySelector("ha-form");
  /** An edit in a form, as the form sends it. */
  const setForm = (form, changes) =>
    form.dispatchEvent(new CustomEvent("value-changed", { bubbles: true, composed: true, detail: { value: { ...form.data, ...changes } } }));

  /** A real mouse click on an element (the driver clicks). count 2: a double click. */
  const realClick = (el, count = 1) =>
    new Promise((resolve) => {
      const box = el.getBoundingClientRect();
      const id = Math.random().toString(36).slice(2);
      (window.__cardClicks ??= {})[id] = resolve;
      window.__cardClickDone ??= (done) => {
        window.__cardClicks[done]?.();
        delete window.__cardClicks[done];
      };
      window.cardRealClick(JSON.stringify({ id, count, x: box.left + box.width / 2, y: box.top + box.height / 2 }));
    });

  /** The tests every card takes. config: a card with two features, the first in the compact view, no option at its default. */
  function standard({ config }) {
    const full = { type: `custom:${TYPE}`, ...config };

    // Home Assistant's own editor, hosted the same way: its page errors are not the card's
    test("control: Home Assistant's tile card editor, hosted the same way", async () => {
      expect(lovelace(), "no lovelace object found on the dashboard");
      const helpers = await window.loadCardHelpers();
      helpers.createCardElement({ type: "tile", entity: config.entity });
      await customElements.whenDefined("hui-tile-card");
      const { editor } = host(await customElements.get("hui-tile-card").getConfigElement(), { type: "tile", entity: config.entity });
      await until(() => editor.shadowRoot?.querySelector("ha-form"), "the tile card's editor");
      await sleep(500);
    }, { control: true });

    test("STD-5 views: collapsed, compact on a tap, expanded on a double tap, and remembered", async () => {
      localStorage.clear();
      const card = await show(config);
      const count = (n, what) => until(() => featuresShown(card).length === n, `${what} (${featuresShown(card).length} features show)`);
      const name = () => tileOf(card).shadowRoot.querySelector("ha-tile-info");
      await count(0, "the collapsed view at load");
      let heard = 0;
      card.addEventListener("ll-custom", () => heard++, true);
      await realClick(name());
      await until(() => heard, "the tile card to pass the tap on");
      await count(1, "the compact view after a tap");
      await sleep(400);
      await realClick(name(), 2);
      await count(config.features.length, "the expanded view after a double tap");
      const again = await show(config);
      await until(() => featuresShown(again).length === config.features.length, "the view it was left in");
      localStorage.clear();
    });

    test("STD-6 to STD-9 editor: opens without saving, and its menus save", async () => {
      const { editor, saved } = host(await customElements.get(TYPE).getConfigElement(), full);
      const tile = await tileEditorIn(editor);
      await sleep(500);
      expect(!saved.length, `opening the editor saved ${JSON.stringify(saved[0])}`);
      const menus = deep(tile, "ha-form, ha-form-optional_actions, ha-form-expandable");
      expect(menus.length, "the tile card's form is not there");
      expect("card_tap_action" in formOf(tile).data, "the card's interaction menus are not in the tile card's form");
      const schema = JSON.stringify(formOf(tile).schema);
      expect(schema.includes("card_tap_action") && schema.includes("Tap behavior"), "Tap behavior is not in Interactions");
      setForm(formOf(tile), { card_tap_action: "view-expanded" });
      await until(() => saved.length, "a save");
      expectEqual(saved.at(-1), { ...full, tap_action: { action: "view-expanded" } }, "Expanded view chosen");
      setForm(formOf(tile), { card_tap_action: "action" });
      await until(() => same(saved.at(-1).tap_action, { action: "more-info" }), "Home Assistant action");
      setForm(formOf(tile), { card_tap_action: "view-compact" });
      await until(() => !saved.at(-1).tap_action, "the default again");
      expectEqual(saved.at(-1), full, "back at the default");
      await until(() => deep(editor, "ha-domain-icon")[0], "the product's section with its brand icon");
      const field = deep(editor, "ha-form").find((form) => form.schema?.some((s) => s.selector?.device));
      expect(field?.data?.device, "the device field shows no device");
      expect(await until(() => deep(field, "ha-device-picker")[0], "Home Assistant's device picker"), "no device picker");
    });
  }

  function test(name, run, { detailed = false, control = false } = {}) {
    if (!detailed || LEVEL === "detailed") tests.push({ name, run, control });
  }

  async function runTests() {
    const results = [];
    // Page errors (an element that throws while drawing) are recorded with the test they happen in, and fail it
    let errors = [];
    const onError = (ev) => errors.push(String(ev.error?.stack ?? ev.error ?? ev.message ?? ev.reason?.stack ?? ev.reason));
    window.addEventListener("error", onError);
    window.addEventListener("unhandledrejection", onError);
    const firstLine = (text) => text.split("\n")[0];
    let known = new Set();
    for (const { name, run, control } of tests) {
      errors = [];
      try {
        await run();
        await sleep(200);
        if (control) known = new Set(errors.map(firstLine));
        const ours = errors.filter((error) => !known.has(firstLine(error)));
        if (ours.length) throw new Error(`page errors:\n${ours.join("\n---\n")}`);
        results.push({ name, ok: true, detail: control && known.size ? `its own page errors: ${[...known].join("; ")}` : undefined });
      } catch (err) {
        results.push({ name, ok: false, detail: String(err?.stack ?? err) });
      }
      stage().replaceChildren();
    }
    window.removeEventListener("error", onError);
    window.removeEventListener("unhandledrejection", onError);
    return results;
  }

  // ---------------------------------------------------------------------
  // The gallery: a picture of each look, and whether its text can be read
  // ---------------------------------------------------------------------

  /** Show the gallery's cards; returns the area to capture, and each card's place in it. */
  async function drawGallery() {
    const box = stage();
    box.replaceChildren();
    const cards = [];
    for (const { name, config, states, unmeasured } of await pictures()) {
      if (unmeasured && !(unmeasured.selector && unmeasured.reason)) throw new Error(`${name}: unmeasured needs a selector and a reason`);
      localStorage.clear();
      cards.push({ name, unmeasured, el: await show({ ...config, views: { card_load: "expanded", ...config.views } }, { states }) });
    }
    await sleep(1500);
    const place = (el) => {
      const r = el.getBoundingClientRect();
      return { x: Math.floor(r.left + scrollX), y: Math.floor(r.top + scrollY), width: Math.ceil(r.width), height: Math.ceil(r.height) };
    };
    window.__galleryCards = cards;
    return { ...place(box), cards: cards.map(({ name, el }) => ({ name, ...place(el) })) };
  }

  const canvas = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
  const rgba = (color) => {
    canvas.clearRect(0, 0, 1, 1);
    canvas.fillStyle = color;
    canvas.fillRect(0, 0, 1, 1);
    const [r, g, b, a] = canvas.getImageData(0, 0, 1, 1).data;
    return [r, g, b, a / 255];
  };
  const over = ([r, g, b, a], under) => [r, g, b].map((v, i) => v * a + under[i] * (1 - a));
  const light = (rgb) => {
    const [r, g, b] = rgb.map((v) => ((v /= 255) <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4));
    return 0.2126 * r + 0.7152 * g + 0.0722 * b;
  };
  /** What is behind an element: each background around it, from the page inward. (A layer or a picture beside it is not seen: the gallery's readability test sees those.) */
  const behind = (el) => {
    const layers = [];
    for (let n = el; n; n = n.assignedSlot ?? n.parentElement ?? n.getRootNode()?.host) layers.unshift(rgba(getComputedStyle(n).backgroundColor));
    return layers.reduce((under, layer) => over(layer, under), [255, 255, 255]);
  };
  const contrast = (el) => {
    const back = behind(el);
    const [hi, lo] = [light(over(rgba(getComputedStyle(el).color), back)), light(back)].sort((a, b) => b - a);
    return (hi + 0.05) / (lo + 0.05);
  };

  /** How much of an element shows: its opacity, times that of everything around it. */
  const opacity = (el) => {
    let value = 1;
    for (let n = el; n; n = n.assignedSlot ?? n.parentElement ?? n.getRootNode()?.host) value *= Number(getComputedStyle(n).opacity);
    return value;
  };

  /**
   * Each gallery card's text, a field's value included: its color and where it
   * is. Then hides it, so that a picture shows only what is behind it.
   *
   * unmeasured: { selector, reason } on a gallery card names the texts its
   * owner chose to keep below 4.5:1. They are left out, and the result says so;
   * a selector that finds no text fails, so that it does not outlive its reason.
   */
  function hideTexts() {
    window.__galleryTexts = (window.__galleryCards ?? []).map(({ name, el, unmeasured }) => {
      const texts = [];
      const left = [];
      const leftOut = (n) => {
        for (let up = n; unmeasured && up && up !== el; up = up.assignedSlot ?? up.parentElement ?? up.getRootNode()?.host) if (up.matches(unmeasured.selector)) return true;
        return false;
      };
      for (const n of deep(el, "*")) {
        if (!isShown(n) || n.closest("[aria-disabled=true], [disabled]") || ["STYLE", "SCRIPT"].includes(n.tagName)) continue;
        const nodes = [...n.childNodes].filter((c) => c.nodeType === 3 && c.textContent.trim());
        const field = n.localName === "input" && !["range", "checkbox", "radio", "hidden"].includes(n.type) && n.value;
        const shows = opacity(n);
        if ((!nodes.length && !field) || !shows) continue;
        const rects = field ? [n.getBoundingClientRect()] : nodes.flatMap((node) => {
          const range = document.createRange();
          range.selectNodeContents(node);
          return [...range.getClientRects()];
        });
        const [r, g, b, a] = rgba(getComputedStyle(n).color);
        (leftOut(n) ? left : texts).push({
          el: n, text: (field || nodes.map((node) => node.textContent.trim()).join(" ")).slice(0, 40), color: [r, g, b, a * shows],
          rects: rects.map((q) => ({ x: q.left + scrollX, y: q.top + scrollY, width: q.width, height: q.height })),
        });
      }
      return { name, texts, left, reason: unmeasured?.reason };
    });
    // Only the letters: an icon in the text's color stays
    for (const { texts, left } of window.__galleryTexts)
      for (const { el } of [...texts, ...left])
        for (const [property, value] of [["transition", "none"], ["-webkit-text-fill-color", "transparent"], ["text-shadow", "none"]])
          el.style.setProperty(property, value, "important");
  }

  /**
   * Each gallery card's text with less than 4.5:1 contrast to the picture
   * behind it (base64, of the area at x, y). The least readable tenth of what is
   * behind a text counts, so a line that crosses its corner does not.
   */
  async function readability(picture, { x, y }) {
    const image = new Image();
    image.src = `data:image/png;base64,${picture}`;
    await image.decode();
    const area = document.createElement("canvas").getContext("2d", { willReadFrequently: true });
    [area.canvas.width, area.canvas.height] = [image.width, image.height];
    area.drawImage(image, 0, 0);
    const least = ({ color, rects }) => {
      const found = [];
      for (const rect of rects) {
        const [w, h] = [Math.round(rect.width), Math.round(rect.height)];
        if (!w || !h) continue;
        const { data } = area.getImageData(Math.round(rect.x - x), Math.round(rect.y - y), w, h);
        for (let i = 0; i < data.length; i += 4) {
          if (!data[i + 3]) continue; // outside the picture
          const back = [data[i], data[i + 1], data[i + 2]];
          const [hi, lo] = [light(over(color, back)), light(back)].sort((a, b) => b - a);
          found.push((hi + 0.05) / (lo + 0.05));
        }
      }
      return found.sort((a, b) => a - b)[Math.floor(found.length / 10)];
    };
    return window.__galleryTexts.map(({ name, texts, left, reason }) => {
      const measured = texts.map(({ text, ...rest }) => ({ text, ratio: least(rest) })).filter(({ ratio }) => ratio);
      const hard = measured.filter(({ ratio }) => ratio < 4.5).map(({ text, ratio }) => `${text} (${ratio.toFixed(2)}:1)`);
      const missing = !!reason && !left.length;
      const detail = [
        hard.length ? `below 4.5:1: ${hard.join(", ")}` : `${measured.length} texts`,
        ...(missing ? ["unmeasured finds no text: remove it, or correct its selector"] : []),
        ...(left.length ? [`not measured (${reason}): ${left.map(({ text }) => text).join(", ")}`] : []),
      ].join("; ");
      return { name: `readability: ${name}`, ok: !hard.length && !missing && measured.length + left.length > 0, detail };
    });
  }

  /** The animations of the card's own that run although the person asks for reduced motion. */
  function motion() {
    const running = document.getAnimations().filter((a) => a.playState === "running" && a.effect?.getTiming().iterations === Infinity);
    const ours = running.filter((a) => (window.__galleryCards ?? []).some(({ el }) => {
      for (let n = a.effect.target; n; n = n.parentNode ?? n.host) if (n === el) return true;
      return false;
    }));
    return { name: "reduced motion", ok: !ours.length, detail: ours.map((a) => a.animationName ?? a.effect.target.localName).join(", ") || "nothing keeps moving" };
  }

  window.cardUi = {
    level: LEVEL, hass, sleep, until, same, expect, expectEqual, deep, isShown, stage, lovelace, tileOf, featuresShown, show, host,
    tileEditorIn, formOf, setForm, realClick, contrast, standard, test, gallery: (list) => (pictures = list),
    runTests, drawGallery, hideTexts, readability, motion,
  };
})();
