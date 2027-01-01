// The example card's page tests, with Home Assistant's real frontend
(() => {
  const { deep, expect, gallery, show, standard, test, tileOf, until } = window.cardUi;
  const keys = { type: "custom:example-keys" };
  const config = { entity: "light.desk", features: [{ ...keys, views: { compact: true } }, { ...keys, show: "icons" }] };

  standard({ config });

  test("IB-1 badges: at the icon's corners", async () => {
    const card = await show(config);
    const badge = (kind) => deep(card, `.icon-badge[data-badge=${kind}][data-placed]`)[0];
    await until(() => badge("connection") && badge("mode"), "the badges");
    const middle = (el) => { const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: r.top + r.height / 2 }; };
    const icon = middle(deep(tileOf(card), "ha-tile-icon")[0]);
    const [connection, mode] = [middle(badge("connection")), middle(badge("mode"))];
    expect(connection.x > icon.x + 8 && connection.y > icon.y + 8, "the connection is not at the bottom right");
    expect(mode.x < icon.x - 8 && mode.y > icon.y + 8, "the mode is not at the bottom left");
    expect(deep(card, ".icon-badge ha-state-icon")[0].getBoundingClientRect().width === 16, "the icon is not 16 px");
  });

  test("LAY-3 corners: the same in every view with a theme of very round corners", async () => {
    const found = [];
    for (const card_load of ["collapsed", "expanded"]) {
      localStorage.clear();
      const views = { ...config, type: "custom:example-card", views: { card_load } };
      const card = await show(views);
      card.style.setProperty("--ha-card-border-radius", "60px");
      card.setConfig(views);
      await until(() => window.cardUi.featuresShown(card).length === (card_load === "expanded" ? 2 : 0), "the features");
      const corner = () => parseFloat(getComputedStyle(deep(tileOf(card), "ha-card")[0]).borderTopLeftRadius);
      await until(() => corner() < 60, "the limit");
      found.push(corner());
    }
    localStorage.clear();
    expect(found[0] === found[1] && Math.abs(found[0] - 28) <= 1, `the corners differ (${found.join(", ")})`);
  });

  test("LAY-4 columns: no line, the theme's gap, and the feature beside the title over the second column, 36 px high", async () => {
    localStorage.clear();
    const four = { ...config, type: "custom:example-card", features_position: "inline", features: [...config.features, ...config.features], views: { card_load: "expanded" } };
    for (const layout of [undefined, "grid"]) {
      const card = await show(four);
      if (layout) card.layout = layout;
      card.setConfig(four);
      await until(() => window.cardUi.featuresShown(card).length === 4, "the features");
      const measure = () => {
        const [beside, left, right] = window.cardUi.featuresShown(card).map((el) => el.getBoundingClientRect());
        return { gap: right.left - left.right, apart: beside.left - right.left, ends: beside.right - right.right, tall: beside.height };
      };
      const good = ({ gap, apart, ends, tall }) => Math.abs(tall - 36) < 0.6 && Math.abs(gap - 12) < 0.6 && Math.abs(apart) < 0.6 && Math.abs(ends) < 0.6;
      await until(() => good(measure()), `12 px and one edge (${layout ?? "no layout"}: ${JSON.stringify(measure())})`);
      const lines = window.cardUi.featuresShown(card).filter((el) => parseFloat(getComputedStyle(el).borderInlineStartWidth) > 0).length;
      expect(lines === 0, `${lines} lines between the columns`);
    }
    localStorage.clear();
  });

  gallery(() => [
    { name: "theme", config: { ...config, name: "Theme" } },
    { name: "night", config: { ...config, name: "Night", style: { finish: "night" } } },
    { name: "snow, not connected", config: { ...config, entity: "light.shelf", name: "Snow", style: { finish: "snow" } } },
    { name: "a title left out", config: { ...config, name: "Left out" }, unmeasured: { selector: "ha-tile-info", reason: "to test leaving a text out" } },
    { name: "every text left out", config: { ...config, name: "All left out", features: [] }, unmeasured: { selector: "ha-tile-info", reason: "to test leaving a text out" } },
  ]);
})();
