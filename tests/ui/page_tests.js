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
    expect(deep(card, ".icon-badge ha-icon")[0].getBoundingClientRect().width === 16, "the icon is not 16 px");
  });

  gallery(() => [
    { name: "theme", config: { ...config, name: "Theme" } },
    { name: "night", config: { ...config, name: "Night", style: { finish: "night" } } },
    { name: "snow, not connected", config: { ...config, entity: "light.shelf", name: "Snow", style: { finish: "snow" } } },
    { name: "a title left out", config: { ...config, name: "Left out" }, unmeasured: { selector: "ha-tile-info", reason: "to test leaving a text out" } },
    { name: "every text left out", config: { ...config, name: "All left out", features: [] }, unmeasured: { selector: "ha-tile-info", reason: "to test leaving a text out" } },
  ]);
})();
