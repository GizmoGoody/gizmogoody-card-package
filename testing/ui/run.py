"""Run a card's page tests in the real Home Assistant.

Starts the installed Home Assistant in a new, temporary configuration, with
the card's devices (added by a stand-in for its integration, in
fake_integration) and the built card. A headless Chrome (driven by
driver.mjs) then opens a dashboard in it and runs the card's page tests.

In the card's folder, tests/ui/ has:
  devices.json   {"integration": "example", "devices": [{"name", "model",
                 "identifier", "via", "entities": {"light.desk": {"state",
                 "key" (its translation key), "category", "attributes"}}}]}
  page_tests.js  the card's page tests (see page.js)

Usage, in the card's folder:
  python node_modules/@gizmogoody/card-package/testing/ui/run.py example-card
Options: --file (the built card), --level basic or detailed, --baseline (an
earlier build, to compare the gallery with), --out (the results' folder).
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.parse
import urllib.request
from pathlib import Path
from typing import Any

HERE = Path(__file__).parent
# Its default address: with another, it opens a dialog to confirm the change, over the page
URL = "http://127.0.0.1:8123"
# The first start installs what the frontend needs
START_SECONDS = 420
PAGE_SECONDS = 420


def call(path: str, data: Any = None, token: str | None = None, form: bool = False) -> Any:
    """Call Home Assistant's API, and return its answer."""
    body = None
    headers = {}
    if data is not None:
        body = (urllib.parse.urlencode(data) if form else json.dumps(data)).encode()
        headers["Content-Type"] = "application/x-www-form-urlencoded" if form else "application/json"
    if token:
        headers["Authorization"] = f"Bearer {token}"
    request = urllib.request.Request(URL + path, data=body, headers=headers)  # noqa: S310
    with urllib.request.urlopen(request, timeout=10) as response:  # noqa: S310
        return json.loads(response.read() or "null")


def wait_for(what: str, check: Any, process: subprocess.Popen, seconds: int) -> Any:
    """Wait until check returns something."""
    end = time.monotonic() + seconds
    while time.monotonic() < end:
        if process.poll() is not None:
            sys.exit(f"Home Assistant stopped with {process.returncode} while waiting for {what}")
        try:
            if value := check():
                return value
        except (urllib.error.URLError, OSError, ValueError):
            pass
        time.sleep(1)
    sys.exit(f"Timed out waiting for {what}")


def make_config(config: Path, devices: dict[str, Any], card: Path, baseline: Path | None) -> None:
    """Write Home Assistant's configuration folder."""
    integration = devices["integration"]
    (config / "configuration.yaml").write_text(
        # assist_pipeline: Home Assistant needs its requirements to describe its actions
        f"frontend:\nbrands:\nassist_pipeline:\n{integration}:\n",
        encoding="utf-8",
    )
    folder = config / "custom_components" / integration
    shutil.copytree(HERE / "fake_integration", folder, ignore=shutil.ignore_patterns("__pycache__"))
    (folder / "devices.json").write_text(json.dumps(devices), encoding="utf-8")
    manifest = {
        "domain": integration,
        "name": integration.replace("_", " ").title(),
        "codeowners": [],
        "config_flow": True,
        "documentation": "https://github.com/GizmoGoody/gizmogoody-card-package",
        "iot_class": "calculated",
        "version": "0.0.0",
    }
    (folder / "manifest.json").write_text(json.dumps(manifest), encoding="utf-8")
    # The card, as an address the page can load (/local)
    (config / "www").mkdir()
    shutil.copy(card, config / "www" / "card.js")
    if baseline:
        shutil.copy(baseline, config / "www" / "baseline.js")
    # Set up but for its first person, and with a stored dashboard: only a
    # dashboard page provides the card helpers that load the tile card
    storage = config / ".storage"
    storage.mkdir()
    for key, version, data in (
        ("onboarding", 4, {"done": ["core_config", "analytics", "integration"]}),
        ("lovelace", 1, {"config": {"views": [{"title": "Test", "path": "test", "cards": []}]}}),
    ):
        (storage / key).write_text(
            json.dumps({"version": version, "minor_version": 1, "key": key, "data": data}),
            encoding="utf-8",
        )


def log_in() -> str:
    """Make the test's person, and return an access token."""
    client = {"client_id": f"{URL}/"}
    person = {"name": "Test", "username": "test", "password": "test-only", "language": "en"}
    code = call("/api/onboarding/users", {**client, **person})["auth_code"]
    grant = {**client, "grant_type": "authorization_code", "code": code}
    return call("/auth/token", grant, form=True)["access_token"]


def main() -> int:
    """Run the tests and print the results."""
    parser = argparse.ArgumentParser()
    parser.add_argument("card")
    parser.add_argument("--file")
    parser.add_argument("--level", choices=("basic", "detailed"), default="basic")
    parser.add_argument("--baseline")
    parser.add_argument("--out", default="ui-results")
    args = parser.parse_args()
    root = Path.cwd()
    card = Path(args.file or f"dist/{args.card}.js").resolve()
    if not card.is_file():
        sys.exit(f"No card at {card}: build it first")
    tests = root / "tests" / "ui"
    devices = json.loads((tests / "devices.json").read_text(encoding="utf-8"))
    out = Path(args.out).resolve()
    out.mkdir(parents=True, exist_ok=True)

    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as folder:
        config = Path(folder)
        make_config(config, devices, card, Path(args.baseline).resolve() if args.baseline else None)
        with (out / "home-assistant.log").open("w", encoding="utf-8") as log:
            process = subprocess.Popen(
                [sys.executable, "-m", "homeassistant", "--config", str(config)],
                stdout=log,
                stderr=subprocess.STDOUT,
                # Home Assistant installs what it needs in its virtual environment
                env={**os.environ, "PYTHONUNBUFFERED": "1", "VIRTUAL_ENV": sys.prefix},
            )
            try:
                wait_for("Home Assistant", lambda: call("/api/onboarding"), process, START_SECONDS)
                token = log_in()
                # It answers before it is ready, and pages opened before that load again
                wait_for(
                    "Home Assistant to finish starting",
                    lambda: call("/api/config", token=token)["state"] == "RUNNING",
                    process,
                    START_SECONDS,
                )
                wanted = {entity for d in devices["devices"] for entity in d["entities"]}
                wait_for(
                    "the devices",
                    lambda: wanted <= {s["entity_id"] for s in call("/api/states", token=token)},
                    process,
                    60,
                )
                print(f"Home Assistant {call('/api/config', token=token)['version']}, {args.level} test")
                options = {
                    "url": f"{URL}/",
                    "token": token,
                    "out": str(out),
                    "type": args.card,
                    "level": args.level,
                    "card": "/local/card.js",
                    "baseline": "/local/baseline.js" if args.baseline else None,
                    "scripts": [str(HERE / "page.js"), str(tests / "page_tests.js")],
                }
                subprocess.run(
                    ["node", str(HERE / "driver.mjs")],
                    input=json.dumps(options).encode(),
                    stdout=subprocess.DEVNULL,
                    timeout=PAGE_SECONDS,
                    check=False,
                )
            finally:
                process.terminate()
                try:
                    process.wait(30)
                except subprocess.TimeoutExpired:
                    process.kill()

    file = out / "report.json"
    report = json.loads(file.read_text(encoding="utf-8")) if file.is_file() else []
    for result in report:
        print(f"{'ok  ' if result['ok'] else 'FAIL'} {result['name']}")
        if result.get("detail"):
            print("     " + result["detail"].replace("\n", "\n     "))
    if not report:
        print("The page tested nothing")
    return 0 if report and all(result["ok"] for result in report) else 1


if __name__ == "__main__":
    try:
        code = main()
    except SystemExit as err:
        code = err.code
        if isinstance(code, str):
            print(code)
            code = 1
    if code:
        for name in ("console.log", "home-assistant.log"):
            for path in Path.cwd().glob(f"*/{name}"):
                print(f"--- {path}")
                print(path.read_text(encoding="utf-8")[-6000:])
    sys.exit(code)
