"""The stand-in's config flow: only its own import."""

from __future__ import annotations

from pathlib import Path
from typing import Any

from homeassistant.config_entries import ConfigFlow, ConfigFlowResult


class FakeConfigFlow(ConfigFlow, domain=Path(__file__).parent.name):
    """Make the one config entry."""

    async def async_step_import(self, data: dict[str, Any]) -> ConfigFlowResult:
        """Add the devices."""
        return self.async_create_entry(title="Test devices", data=data)
