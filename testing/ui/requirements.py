"""Print what Home Assistant's frontend, and integrations, need installed.

Home Assistant installs an integration's requirements when it starts; tests
do not. This lists those of the frontend, of the integrations in the
custom_components folder given, and of everything they depend on.

Usage: python requirements.py [custom_components folder]
"""

from __future__ import annotations

import json
import sys
from pathlib import Path

import homeassistant.components

CORE = Path(homeassistant.components.__file__).parent


def main() -> None:
    """Print the requirements, one on each line."""
    custom = Path(sys.argv[1]) if len(sys.argv) > 1 else None
    waiting = ["frontend", "brands"]
    if custom and custom.is_dir():
        waiting += [path.parent.name for path in custom.glob("*/manifest.json")]
    seen: set[str] = set()
    found: set[str] = set()
    while waiting:
        domain = waiting.pop()
        if domain in seen:
            continue
        seen.add(domain)
        for folder in filter(None, (custom, CORE)):
            manifest = folder / domain / "manifest.json"
            if manifest.is_file():
                data = json.loads(manifest.read_text(encoding="utf-8"))
                found.update(data.get("requirements", []))
                waiting += data.get("dependencies", [])
                break
    print("\n".join(sorted(found)))


if __name__ == "__main__":
    main()
