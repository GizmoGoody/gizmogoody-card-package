"""The example card in Home Assistant's real frontend."""

from ha_card import add_device


async def test_example_card(hass, card_page):
    """The card, its editor and its looks work with the package's shared parts."""
    for name, state in (("desk", "on"), ("shelf", "off")):
        add_device(
            hass,
            "demo",
            name.title(),
            {
                f"light.{name}": (state, {"supported_color_modes": ["onoff"], "color_mode": "onoff"}),
                f"binary_sensor.{name}_connected": (state, {"device_class": "connectivity"}),
            },
        )
    await card_page("page_tests.js")
