/**
 * The checks every card takes: what custom-card-standard.md asks of all of
 * them. A page calls standardChecks inside runChecks:
 *
 *   await standardChecks({
 *     product: "Example",            // the product's section, and how its features' names start
 *     featureNames: "Example",       // how the features' names start, when not with product
 *     device: "Example",             // the device field's label
 *     domain: "example",             // the brand icon's integration
 *     config: { entity, features },  // a card with two features, the first in the compact view, no option at its default
 *     hass: makeHass(),
 *     options: { style: ["finish"], badges: ["connection"] },  // every group, and its options that take a set of values
 *     shown: ["tap_action", "double_tap_action"],              // the interactions with a default (these, unless given)
 *     ownColors: ".heater",         // controls whose icon and text colors have a meaning (a selector), left out of STD-12
 *     finishes: { dark: { style: { finish: "night" } }, light: { style: { finish: "snow" } } },  // a dark and a light finish, for STD-17; and none, the theme's, if that is not the default
 *     skip: { "STD-5": "why this one does not apply" },  // neither its checks nor its actions run
 *   });
 */
window.INTERACTION_KEYS = [
  "tap_action",
  "icon_tap_action",
  "hold_action",
  "icon_hold_action",
  "double_tap_action",
  "icon_double_tap_action",
];

/** Every text a form's fields show: labels, titles, help, and menus' choices. */
const fieldTexts = (fields = []) =>
  fields.flatMap((field) => [
    field.label,
    field.title,
    field.helper,
    ...(field.selector?.select?.options ?? []).map((option) => option.label),
    ...fieldTexts(field.schema),
  ]);

/** Every text of the card's own in an editor. */
window.editorTexts = (editor) => {
  const tile = tileEditorOf(editor);
  return [
    ...deep(editor, "ha-form").flatMap((form) => fieldTexts(form.schema)),
    ...(tile ? fieldTexts(tile._schema()) : []),
    ...deep(editor, "p, [slot=header], ha-button, button").map(textOf),
  ].filter(Boolean);
};

// Words no person using a card should see
const UNWANTED = [
  [/\b\w+(?:n['’]t|['’](?:re|ve|ll|d|m))\b|\b(?:it|that|there|what|who|let)['’]s\b/i, "a contraction"],
  [/\bgesture/i, "gestures (say interactions)"],
  [/\bHACS\b/, "HACS (say Marketplace)"],
  [/\bprototype\b/i, "a development name"],
];

window.standardChecks = async ({ product, featureNames = product, device, domain, config, hass, options = {}, shown: withDefault = ["tap_action", "double_tap_action"], ownColors, finishes, skip = {} }) => {
  const type = window.cardType;
  const full = { type: `custom:${type}`, ...config };
  const std = (title, ok, message) => {
    const id = title.split(" ")[0];
    if (skip[id]) return;
    check(title, ok, message);
  };
  const thrown = (changes) => {
    try {
      document.createElement(type).setConfig({ ...full, ...changes });
      return "";
    } catch (err) {
      return err.message;
    }
  };

  // STD-1: one picker entry, without "card" in its name
  const entries = (window.customCards ?? []).filter((c) => c.type === type);
  std("STD-1 picker", entries.length === 1 && !/\bcard\b/i.test(entries[0].name), `one entry, named without "card" (${entries.map((c) => c.name).join(", ")})`);

  // STD-2: features are named product first
  const features = window.customCardFeatures ?? [];
  std("STD-2 feature names", features.every((f) => f.name.startsWith(featureNames)), `starting with ${featureNames} (${features.map((f) => f.name).join(", ")})`);

  // STD-3: the console badge
  std("STD-3 console badge", window.consoleLines.some((line) => /by GizmoGoody/.test(line)), "the card prints its name and version");

  // STD-4: a wrong option or value is an error that names the allowed ones
  for (const [group, names] of Object.entries(options)) {
    const option = thrown({ [group]: { nonsense: 1 } });
    std("STD-4 errors", option.includes(`${group}.nonsense`) && /\bUse .+/.test(option), `an unknown option in ${group} (${option || "no error"})`);
    for (const name of names) {
      const value = thrown({ [group]: { [name]: "nonsense" } });
      std("STD-4 errors", value.includes(`${group}.${name}`) && value.includes("nonsense") && /\bUse .+/.test(value), `an unknown value of ${group}.${name} (${value || "no error"})`);
    }
  }

  // STD-5: the views, and that this browser remembers them
  if (!skip["STD-5"]) {
    window.localStorage.clear();
    const card = placeCard("standard: views", config, hass);
    await until(() => tileOf(card));
    await wait(50);
    const count = async (n) => {
      await until(() => featuresShown(card).length === n, 1000);
      return featuresShown(card).length;
    };
    const all = config.features.length;
    std("STD-5 views", (await count(0)) === 0, `collapsed when it loads (${featuresShown(card).length} features)`);
    tileOf(card).perform("tap_action");
    std("STD-5 views", (await count(1)) === 1, `a tap shows the compact view (${featuresShown(card).length} of ${all} features)`);
    tileOf(card).perform("tap_action");
    std("STD-5 views", (await count(0)) === 0, "another tap collapses it");
    tileOf(card).perform("double_tap_action");
    std("STD-5 views", (await count(all)) === all, `a double tap expands it (${featuresShown(card).length} of ${all} features)`);
    const again = placeCard("standard: remembered", config, hass);
    std("STD-5 views", await until(() => featuresShown(again).length === all), "loaded again, it is as it was left");
    window.localStorage.clear();
  }

  // STD-13: the card's corners are the same in every view, also with a theme rounder than the collapsed card can show
  if (!skip["STD-13"]) {
    const theme = document.documentElement.style;
    const before = theme.getPropertyValue("--ha-card-border-radius");
    for (const [radius, expected] of [["60px", "28px"], ["12px", "12px"], ["24px 8px", "24px 8px"]]) {
      theme.setProperty("--ha-card-border-radius", radius);
      const found = [];
      for (const [card_load, count] of [["collapsed", 0], ["expanded", config.features.length]]) {
        window.localStorage.clear();
        const card = placeCard(`standard: corners ${radius}, ${card_load}`, { ...config, views: { ...config.views, card_load } }, hass);
        await until(() => tileOf(card) && featuresShown(card).length === count, 1000);
        const corners = () => getComputedStyle(deep(card, "ha-card")[0]).borderRadius;
        await until(() => corners() === expected, 1000);
        found.push(corners());
      }
      std("STD-13 corners", found.every((corner) => corner === expected), `a theme's ${radius}: ${found.join(" collapsed, ")} expanded`);
    }
    theme.setProperty("--ha-card-border-radius", before);
    window.localStorage.clear();
  }

  // STD-14: no line between two columns of features, and the same space between them, whatever is set
  if (!skip["STD-14"]) {
    const four = { ...config, features_position: "inline", features: [...config.features, ...config.features].slice(0, 4), views: { ...config.views, card_load: "expanded" } };
    const beside = { features_options: { ...config.features_options, title_row: true } };
    const variants = [["as it is by default", {}], ...(thrown({ ...four, ...beside }) ? [] : [["with a feature in the title row", beside]])];
    for (const [name, changes] of variants) {
      window.localStorage.clear();
      const card = placeCard(`standard: columns, ${name}`, { ...four, ...changes }, hass);
      await until(() => tileOf(card) && featuresShown(card).length === four.features.length, 1000);
      // As in a dashboard's section, where Home Assistant makes the feature beside the title taller
      card.layout = "grid";
      card.setConfig({ ...full, ...four, ...changes });
      await until(() => featuresShown(card).length === four.features.length, 1000);
      const layout = () => {
        const boxes = featuresShown(card).map((el) => ({ el, r: el.getBoundingClientRect(), line: parseFloat(getComputedStyle(el).borderInlineStartWidth) || 0 }));
        const gaps = boxes.flatMap((a) => boxes.filter((b) => b.r.left > a.r.left && Math.abs(a.r.top - b.r.top) < 1).map((b) => Math.round((b.r.left - a.r.right) * 10) / 10));
        const rights = [...new Set(boxes.filter((b) => boxes.some((a) => a.r.left < b.r.left - 1)).map((b) => Math.round(b.r.left)))];
        return { lines: boxes.filter((b) => b.line).length, gaps, rights };
      };
      const good = () => { const { lines, gaps, rights } = layout(); return !lines && gaps.length > 0 && gaps.every((gap) => Math.abs(gap - 12) < 0.6) && rights.length === 1; };
      await until(good, 1000);
      const { lines, gaps, rights } = layout();
      const beside = deep(tileOf(card), 'hui-card-features[slot="features-inline"]')[0];
      if (beside) await until(() => getComputedStyle(beside).getPropertyValue("--feature-height").trim() === "36px", 1000);
      if (beside) std("STD-14 columns", getComputedStyle(beside).getPropertyValue("--feature-height").trim() === "36px", `the feature beside the title is as high as on a single row (${getComputedStyle(beside).getPropertyValue("--feature-height")})`);
      std("STD-14 columns", good(), `${name}: ${lines} lines, ${gaps.join(" and ")} px between them, the second column at ${rights.join(" and ")} px`);
    }
    window.localStorage.clear();
  }

  // STD-15: no narrower than the section while the features are inline, in any view
  if (!skip["STD-15"]) {
    for (const card_load of ["collapsed", "compact", "expanded"]) {
      window.localStorage.clear();
      const card = placeCard(`standard: width, ${card_load}`, { ...config, features_position: "inline", views: { ...config.views, card_load } }, hass);
      await until(() => tileOf(card), 1000);
      const { columns, min_columns } = card.getGridOptions();
      std("STD-15 width", columns === 12 && min_columns === 12, `${card_load}: ${columns} columns, and at least ${min_columns}`);
    }
  }

  // STD-16: collapsed while the device is unavailable, and back to its view after
  if (!skip["STD-16"]) {
    window.localStorage.clear();
    const all = config.features.length;
    const gone = { ...hass, states: { ...hass.states, [config.entity]: { ...hass.states[config.entity], state: "unavailable" } } };
    const card = placeCard("standard: unavailable", { ...config, views: { ...config.views, card_load: "expanded" } }, hass);
    const count = async (n) => {
      await until(() => tileOf(card) && featuresShown(card).length === n, 1000);
      return featuresShown(card).length;
    };
    await count(all);
    card.hass = gone;
    std("STD-16 unavailable", (await count(0)) === 0, `collapsed while the device is unavailable (${featuresShown(card).length} features)`);
    tileOf(card).perform("tap_action");
    await wait(50);
    std("STD-16 unavailable", featuresShown(card).length === 0, "a tap does not open it");
    card.hass = hass;
    std("STD-16 unavailable", (await count(all)) === all, `its view is back with the device (${featuresShown(card).length} of ${all} features)`);
    window.localStorage.clear();
  }

  // STD-17: on a finish, disabled text is faded the same on dark and light, in Home Assistant's menus too, and no background or slider changes
  if (!skip["STD-17"]) {
    std("STD-17 disabled", !!finishes, "the page gives a dark and a light finish");
    const colors = { dark: [255, 255, 255, 0.38], light: [0, 0, 0, 0.38], none: [] }; // none: the theme's
    const read = (el, name) => (getComputedStyle(el).getPropertyValue(name).match(/[\d.]+/g) ?? []).map(Number);
    for (const [tone, changes] of Object.entries(finishes ? { none: { style: undefined }, ...finishes } : {})) {
      window.localStorage.clear();
      const features = [...config.features, { type: "select-options" }];
      const finished = tone !== "none";
      const card = placeCard(`standard: disabled text, ${tone}`, { ...config, ...changes, features, views: { ...config.views, card_load: "expanded" } }, hass);
      await until(() => tileOf(card) && featuresShown(card).length === features.length, 1000);
      // Home Assistant's menu, as one of its features shows it
      const last = featuresShown(card).at(-1);
      let menu = deep(last, "ha-control-select-menu")[0];
      if (!menu) (last.shadowRoot ?? last).append((menu = document.createElement("ha-control-select-menu")));
      card.hass = { ...hass };
      // The menu's background, which Home Assistant gives the same color, stays the theme's
      card.style.setProperty("--disabled-color", "rgb(1, 2, 3)");
      const background = () => read(menu, "--control-select-menu-background-color");
      const good = () =>
        (!finished || same(background(), [1, 2, 3])) && same(read(menu, "--disabled-color"), finished ? colors[tone] : [1, 2, 3]) && (!finished || same(read(last, "--disabled-text-color"), colors[tone])) && same(read(last, "--disabled-color"), [1, 2, 3]);
      await until(good, 1000);
      std("STD-17 disabled", good(), `${tone}: text ${getComputedStyle(last).getPropertyValue("--disabled-text-color") || "the theme's"}, a menu's ${getComputedStyle(menu).getPropertyValue("--disabled-color")} on ${background().join(", ") || "the theme's"}`);
    }
    window.localStorage.clear();
  }

  // The editor
  const editor = placeEditor(await customElements.get(type).getConfigElement(), full, hass);
  await until(() => tileEditorOf(editor));
  await wait(100);
  const tile = tileEditorOf(editor);

  // STD-6: opening the editor saves nothing
  std("STD-6 opening", editor.sent.length === 0, `opening the editor saves nothing (${JSON.stringify(editor.sent[0] ?? "nothing")})`);

  // STD-7: the device field, the tile card's options, then the product's section with its brand icon
  const field = deep(editor, "ha-form").find((form) => form.schema?.some((s) => s.selector?.device));
  const icon = deep(editor, "ha-domain-icon")[0];
  const section = icon?.closest("ha-expansion-panel");
  const before = (a, b) => !!a && !!b && !!(a.compareDocumentPosition(b) & Node.DOCUMENT_POSITION_FOLLOWING);
  std("STD-7 layout", field?.schema[0].label === device, `the device field is named ${device} (${field?.schema[0].label})`);
  std("STD-7 layout", before(field, tile) && before(tile, section), "the device, the tile card's options, then the product's section");
  std("STD-7 layout", icon?.domain === domain && icon.hasAttribute("brand-fallback") && textOf(section.querySelector(":scope > [slot=header]")) === product, `the section is named ${product}, with its brand icon`);
  std("STD-7 layout", !["entity", "icon", "show_entity_picture"].some((name) => tile.field(name)), "the options the card replaces are left out");

  // The sections inside the product's: the same names and order on every card, with the product's own after Style
  const SECTIONS = ["Style", "Features", "Badges", "Progress edge", "Views", "Member subwoofers"];
  const titles = [...(section?.querySelectorAll(":scope > .section-content > *") ?? [])].flatMap((el) =>
    el.localName === "ha-form" ? (el.schema ?? []).filter((s) => s.type === "expandable").map((s) => s.title) : el.localName === "ha-expansion-panel" ? [textOf(el.querySelector(":scope > [slot=header]"))] : []);
  const known = titles.filter((title) => SECTIONS.includes(title));
  const firstOwn = titles.findIndex((title) => !SECTIONS.includes(title)), after = titles.findIndex((title) => SECTIONS.indexOf(title) > 0);
  std("STD-7 layout", same(known, SECTIONS.filter((title) => known.includes(title))) && !titles.includes("Features options") && (firstOwn < 0 || after < 0 || titles.every((title, i) => SECTIONS.includes(title) || i < after)), `the sections inside it are in order (${titles.join(", ")})`);

  // STD-8: a menu for each interaction, with Home Assistant's picker only for Home Assistant action
  if (!skip["STD-8"]) {
    const list = tile._schema().find((s) => s.name === "interactions")?.schema ?? [];
    const added = list.find((s) => s.type === "optional_actions")?.schema ?? [];
    const menus = list.filter((s) => s.name && s.selector?.select).map((s) => s.name.replace(/^card_/, ""));
    std("STD-8 interactions", same(menus, INTERACTION_KEYS.filter((key) => withDefault.includes(key))), `those with a default are shown (${menus.join(", ")})`);
    std("STD-8 interactions", same(added.map((s) => s.name), INTERACTION_KEYS.filter((key) => !withDefault.includes(key))), `the others are under Add interaction (${added.map((s) => s.name).join(", ")})`);
    std("STD-8 interactions", !list.some((s) => s.name === "tap_action"), "Home Assistant's picker is hidden while the card's own action is chosen");
    tile.change({ card_tap_action: "action" });
    await wait(50);
    std("STD-8 interactions", same(editor.sent.at(-1)?.tap_action, { action: "more-info" }) && !!tileEditorOf(editor).field("tap_action"), `Home Assistant action shows its picker, and is saved (${JSON.stringify(editor.sent.at(-1)?.tap_action)})`);
    tileEditorOf(editor).change({ card_tap_action: "view-compact" });
    await wait(50);
    std("STD-8 interactions", same(editor.sent.at(-1), full), `back at the default, nothing of it is saved (${JSON.stringify(editor.sent.at(-1))})`);
  }

  // STD-9: an edit of the tile card's options adds nothing else
  if (!skip["STD-9"]) {
    tileEditorOf(editor).change({ name: "Renamed" });
    await wait(50);
    std("STD-9 saving", same(editor.sent.at(-1), { ...full, name: "Renamed" }), `only the change is saved (${JSON.stringify(editor.sent.at(-1))})`);
  }

  // STD-10: the words
  const texts = editorTexts(editor);
  for (const [pattern, what] of UNWANTED) {
    const found = texts.filter((text) => pattern.test(text));
    std("STD-10 words", found.length === 0, `the editor's text has no ${what} (${found.join(" | ") || `${texts.length} texts`})`);
  }

  // STD-11: every key has a name for assistive technology
  if (!skip["STD-11"]) {
    const expanded = placeCard("standard: names", { ...config, views: { ...config.views, card_load: "expanded" } }, hass);
    await until(() => tileOf(expanded) && featuresShown(expanded).length === config.features.length, 1000);
    await wait(50);
    const unnamed = deep(expanded, "button, [role=button], [role=slider]").filter((el) => shown(el) && !el.getAttribute("aria-label") && !el.getAttribute("aria-labelledby") && !textOf(el));
    std("STD-11 names", unnamed.length === 0, `every key has a name (${unnamed.map((el) => el.outerHTML.slice(0, 80)).join(" | ") || "all named"})`);
  }

  // STD-12: in a feature, the icons and text of keys and read-outs have one color; those of a filled key (selected, or a warning) are white, or dark on a yellow, orange or pale fill, and read on it.
  // A feature's element has a fillKeys method (see the package's fillKeys), which is called after its keys are turned over
  if (!skip["STD-12"]) {
    const expanded = placeCard("standard: colors", { ...config, views: { ...config.views, card_load: "expanded" } }, hass);
    await until(() => tileOf(expanded) && featuresShown(expanded).length === config.features.length, 1000);
    await wait(50);
    const off = ":disabled, .disabled, [aria-disabled=true]";
    const controls = (feature) =>
      deep(feature, "button, [role=button], [role=radio]").filter((el) => shown(el) && !el.matches(off) && !(ownColors && el.matches(ownColors)));
    const colors = (el) => {
      const parts = [el, ...el.querySelectorAll("*")];
      const colored = parts.filter((part) => /^ha-(state-|svg-)?icon$/.test(part.localName) || [...part.childNodes].some((n) => n.nodeType === Node.TEXT_NODE && n.data.trim()));
      return colored.map((part) => getComputedStyle(part).color);
    };
    // A filled key's fill, on the key or on a layer of its own
    const FILLED = '[aria-pressed="true"], [aria-checked="true"], [data-filled]';
    const fillOf = (el) => {
      for (const layer of ["::before", "::after", undefined]) {
        const style = getComputedStyle(el, layer);
        if ((!layer || style.content !== "none") && style.opacity === "1" && /^rgb\(|^color\(srgb [^/]*\)$/.test(style.backgroundColor)) return style.backgroundColor;
      }
      return undefined;
    };
    let checked = 0;
    const wrong = [];
    // The colors count once they have stopped changing, and a fill may fade in. The browser's animation clock can lag behind wait() in these tests,
    // so the fades are ended here instead of waited for. Endless animations go on.
    const settled = (state) =>
      until(() => {
        const fades = featuresShown(expanded).flatMap(controls).flatMap((el) => el.getAnimations({ subtree: true }))
          .filter((a) => a.playState !== "finished" && Number.isFinite(Number(a.effect?.getComputedTiming().endTime)));
        for (const fade of fades) fade.finish();
        return !fades.length;
      }).then((ended) => ended || wrong.push(`${state}: the keys do not stop changing`));
    // The standard's color on a fill (the package's keyColors): white where the fill carries it, or else dark
    const inkOn = (fill) => (contrast("#fff", fill) >= 2.5 ? "rgb(255, 255, 255)" : "rgb(20, 20, 20)");
    const nameOf = (el) => el.getAttribute("aria-label") ?? textOf(el);
    const compare = (state) => {
      for (const feature of featuresShown(expanded)) {
        const all = controls(feature);
        // The keys that are not filled, and the read-outs: the card's text color
        const plain = all.filter((el) => !el.matches(FILLED)).flatMap((el) => colors(el).map((color) => [el, color]));
        const different = [...new Set(plain.map(([, color]) => color))];
        if (different.length > 1) wrong.push(`${state}: ${different.map((color) => `${color} (${nameOf(plain.find(([, c]) => c === color)[0])})`).join(", ")}`);
        checked += plain.length;
        for (const el of all.filter((key) => key.matches(FILLED))) {
          const own = [...new Set(colors(el))];
          const fill = fillOf(el);
          checked += own.length;
          if (own.length > 1) wrong.push(`${state}: ${nameOf(el)} has ${own.join(" and ")}`);
          else if (own.length && fill && contrast(own[0], fill) < 4.5) wrong.push(`${state}: ${nameOf(el)} has ${own[0]} on ${fill}, ${contrast(own[0], fill).toFixed(1)}:1`);
          else if (own.length && fill && own[0] !== inkOn(fill)) wrong.push(`${state}: ${nameOf(el)} has ${own[0]} on ${fill}, where the standard has ${inkOn(fill)}`);
        }
      }
    };
    await settled("as it is");
    compare("as it is");
    // Every key the other way around, so that each one is seen selected and not
    const keys = featuresShown(expanded).flatMap(controls);
    for (const name of ["aria-pressed", "aria-checked"])
      for (const key of keys) if (key.hasAttribute(name)) key.setAttribute(name, String(key.getAttribute(name) !== "true"));
    for (const element of new Set(keys.map((key) => key.getRootNode().host))) element?.fillKeys?.();
    await wait(50);
    await settled("the other way around");
    compare("the other way around");
    std("STD-12 colors", checked > 0 && wrong.length === 0, `keys and read-outs have the card's text color, and a filled key white ones, or dark on a light fill, that can be read on it (${wrong.join(" | ") || `${checked} compared`})`);
  }
};
