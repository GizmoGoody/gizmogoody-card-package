"""A stand-in for a card's integration, for tests: devices in fixed states.

run.py copies this into the test's custom_components under the integration's
own name, with a devices.json beside it (the card's tests/ui/devices.json).
"""

from __future__ import annotations

import json
from pathlib import Path
from typing import Any

from homeassistant.config_entries import SOURCE_IMPORT, ConfigEntry
from homeassistant.const import EntityCategory
from homeassistant.core import HomeAssistant
from homeassistant.helpers import config_validation as cv
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er

DOMAIN = Path(__file__).parent.name
CONFIG_SCHEMA = cv.empty_config_schema(DOMAIN)


async def async_setup(hass: HomeAssistant, config: dict[str, Any]) -> bool:
    """Add the devices' config entry."""
    hass.async_create_task(
        hass.config_entries.flow.async_init(DOMAIN, context={"source": SOURCE_IMPORT}, data={})
    )
    return True


async def async_setup_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Register the devices and their entities, and set their states."""
    file = Path(__file__).parent / "devices.json"
    data = json.loads(await hass.async_add_executor_job(file.read_text, "utf-8"))
    devices, entities = dr.async_get(hass), er.async_get(hass)
    for item in data["devices"]:
        name = item["name"]
        via = item.get("via")
        device = devices.async_get_or_create(
            config_entry_id=entry.entry_id,
            identifiers={(DOMAIN, item.get("identifier", name))},
            name=name,
            model=item.get("model"),
            **({"via_device": (DOMAIN, via)} if via else {}),
        )
        for entity_id, entity in item["entities"].items():
            domain, object_id = entity_id.split(".", 1)
            attributes = entity.get("attributes", {})
            category = entity.get("category")
            made = entities.async_get_or_create(
                domain,
                DOMAIN,
                object_id,
                suggested_object_id=object_id,
                config_entry=entry,
                device_id=device.id,
                translation_key=entity.get("key"),
                original_device_class=attributes.get("device_class"),
                entity_category=EntityCategory(category) if category else None,
            )
            if made.entity_id != entity_id:
                made = entities.async_update_entity(made.entity_id, new_entity_id=entity_id)
            hass.states.async_set(
                entity_id, entity["state"], {"friendly_name": name, **attributes}
            )
    return True


async def async_unload_entry(hass: HomeAssistant, entry: ConfigEntry) -> bool:
    """Nothing runs, so there is nothing to stop."""
    return True
