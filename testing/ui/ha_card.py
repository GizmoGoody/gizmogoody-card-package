"""A card in Home Assistant's real frontend: the card_page test fixture.

Home Assistant runs in the test with its real frontend, and a headless
Chrome (driven by driver.mjs) opens a dashboard in it, loads the card, and
runs the card's page tests (see page.js). The workflow card-ui.yml loads
this file as a pytest plugin. A card's test makes its device, with
add_device or the integration's own test fixtures, and then runs the page:

    async def test_card(hass, card_page):
        add_device(hass, "example", "Desk", {"light.desk": ("on", {})})
        await card_page("page_tests.js")

From the environment: CARD_FILE, the built card; CARD_TYPE, its element's
name; CARD_LEVEL, basic or detailed; CARD_UI_OUT, where the pictures and
the report go; CARD_BASELINE (optional), an earlier build to compare the
gallery with.
"""

from __future__ import annotations

import asyncio
import json
import os
from collections.abc import Awaitable, Callable
from datetime import timedelta
from pathlib import Path
from typing import Any

import pytest
from homeassistant.auth.models import TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN
from homeassistant.core import HomeAssistant
from homeassistant.helpers import device_registry as dr
from homeassistant.helpers import entity_registry as er
from homeassistant.setup import async_setup_component

HERE = Path(__file__).parent
TIMEOUT = 300


def add_device(
    hass: HomeAssistant,
    integration: str,
    name: str,
    entities: dict[str, tuple[str, dict[str, Any]]],
    *,
    keys: dict[str, str] | None = None,
    model: str | None = None,
) -> str:
    """Add a device with entities in fixed states, without its integration.

    entities: {entity_id: (state, attributes)}. keys: the translation key of
    each entity that has one. Returns the device's id.
    """
    # Here, not above: pytest loads this file before that package's own
    # plugin, which has to be the first to load the recorder
    from pytest_homeassistant_custom_component.common import MockConfigEntry  # noqa: PLC0415

    entry = MockConfigEntry(domain=integration, title=name)
    entry.add_to_hass(hass)
    device = dr.async_get(hass).async_get_or_create(
        config_entry_id=entry.entry_id,
        identifiers={(integration, name)},
        name=name,
        model=model,
    )
    registry = er.async_get(hass)
    for entity_id, (state, attributes) in entities.items():
        domain, object_id = entity_id.split(".", 1)
        made = registry.async_get_or_create(
            domain,
            integration,
            object_id,
            suggested_object_id=object_id,
            config_entry=entry,
            device_id=device.id,
            original_device_class=attributes.get("device_class"),
            translation_key=(keys or {}).get(entity_id),
        )
        assert made.entity_id == entity_id, f"{entity_id} was made as {made.entity_id}"
        hass.states.async_set(entity_id, state, {"friendly_name": name, **attributes})
    return device.id


@pytest.fixture
def card_page(
    hass: HomeAssistant,
    hass_storage: dict[str, Any],
    hass_admin_user: Any,
    hass_client: Any,
    request: pytest.FixtureRequest,
) -> Callable[..., Awaitable[None]]:
    """Run page test files, from the test's own folder, in Home Assistant's frontend."""

    async def run(*scripts: str) -> None:
        from homeassistant.components.http import StaticPathConfig  # noqa: PLC0415

        # Past onboarding, so the frontend opens the dashboard
        hass_storage["onboarding"] = {
            "version": 4,
            "minor_version": 1,
            "key": "onboarding",
            "data": {"done": ["user", "core_config", "analytics", "integration"]},
        }
        # A stored dashboard: only a dashboard page provides the card helpers
        # that load the tile card and its editor
        hass_storage["lovelace"] = {
            "version": 1,
            "minor_version": 1,
            "key": "lovelace",
            "data": {"config": {"views": [{"title": "Test", "path": "test", "cards": []}]}},
        }
        assert await async_setup_component(hass, "frontend", {})
        # Serves the integrations' icons (the card's editor shows its own)
        assert await async_setup_component(hass, "brands", {})

        # The card, served as a plain file that the page imports
        card = Path(os.environ["CARD_FILE"]).resolve()
        card_url = f"/card_test/{card.name}"
        paths = [StaticPathConfig(card_url, str(card), cache_headers=False)]
        baseline_url = None
        if baseline := os.environ.get("CARD_BASELINE"):
            baseline_url = f"/card_test/baseline/{card.name}"
            paths.append(
                StaticPathConfig(baseline_url, str(Path(baseline).resolve()), cache_headers=False)
            )
        await hass.http.async_register_static_paths(paths)
        await hass.async_block_till_done()

        client = await hass_client()
        refresh = await hass.auth.async_create_refresh_token(
            hass_admin_user,
            client_name="Card UI tests",
            token_type=TOKEN_TYPE_LONG_LIVED_ACCESS_TOKEN,
            access_token_expiration=timedelta(days=1),
        )
        out = Path(os.environ.get("CARD_UI_OUT", "ui-results")).resolve()
        out.mkdir(parents=True, exist_ok=True)
        folder = request.path.parent
        options = {
            "url": str(client.make_url("/")),
            "token": hass.auth.async_create_access_token(refresh),
            "out": str(out),
            "type": os.environ["CARD_TYPE"],
            "level": os.environ.get("CARD_LEVEL") or "basic",
            "card": card_url,
            "baseline": baseline_url,
            "scripts": [str(HERE / "page.js"), *(str(folder / script) for script in scripts)],
        }
        proc = await asyncio.create_subprocess_exec(
            "node",
            str(HERE / "driver.mjs"),
            stdin=asyncio.subprocess.PIPE,
            stdout=asyncio.subprocess.PIPE,
            stderr=asyncio.subprocess.PIPE,
        )
        try:
            stdout, stderr = await asyncio.wait_for(
                proc.communicate(json.dumps(options).encode()), TIMEOUT
            )
        except TimeoutError:
            proc.kill()
            raise
        print(stdout.decode(), stderr.decode())

        report = json.loads((out / "report.json").read_text(encoding="utf-8"))
        assert report, "The page tested nothing"
        failed = [result for result in report if not result["ok"]]
        assert not failed, "\n\n".join(f"{r['name']}:\n{r.get('detail')}" for r in failed)

    return run
