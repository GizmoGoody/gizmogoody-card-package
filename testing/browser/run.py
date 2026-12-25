"""Run a card's test pages in a headless browser.

Each page in the card's tests/browser folder loads the card with stand-ins
for Home Assistant's frontend (stand-ins.js), checks it, and writes the
results into <pre id="report" data-result="pass|fail">. This opens every
page in headless Chrome (or Chromium or Edge), a few at a time, prints the
results and exits with 1 on any failure.

Usage, in the card's folder:
  python node_modules/@gizmogoody/card-package/testing/browser/run.py [card.js]
The card is the built one (dist/<package name>.js) unless another file is
given. Set CHROME to the browser's path if it is not found.
"""
from __future__ import annotations

import html
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
from concurrent.futures import ThreadPoolExecutor
from pathlib import Path

# How many pages are open at a time
WORKERS = 4
BROWSERS = (
    "google-chrome",
    "google-chrome-stable",
    "chromium",
    "chromium-browser",
    r"C:\Program Files (x86)\Microsoft\Edge\Application\msedge.exe",
    r"C:\Program Files\Google\Chrome\Application\chrome.exe",
)


def find_browser() -> str:
    """Return the path of a Chromium-based browser."""
    for name in (os.environ.get("CHROME"), *BROWSERS):
        if name and (path := shutil.which(name) or (name if Path(name).is_file() else None)):
            return path
    sys.exit("No Chrome, Chromium or Edge found; set CHROME to its path")


def run_page(browser: str, page: Path, bundle: Path) -> tuple[str, str]:
    """Open a page and return its result and report."""
    # A profile of its own: a second browser with the same one would only call the first
    with tempfile.TemporaryDirectory(ignore_cleanup_errors=True) as profile:
        out = subprocess.run(
            [
                browser,
                "--headless",
                "--disable-gpu",
                "--no-sandbox",
                "--no-first-run",
                "--allow-file-access-from-files",
                "--virtual-time-budget=20000",
                f"--user-data-dir={profile}",
                "--dump-dom",
                f"{page.resolve().as_uri()}?bundle={bundle.resolve().as_uri()}",
            ],
            capture_output=True,
            text=True,
            encoding="utf-8",
            timeout=180,
            check=False,
        ).stdout
    match = re.search(r'<pre id="report" data-result="(\w+)">(.*?)</pre>', out, re.S)
    if not match:
        return "fail", "The page did not produce a report"
    return match.group(1), html.unescape(match.group(2))


def main() -> int:
    """Run every page and print the results."""
    # A Windows console's own encoding has no emoji, and a check's text can
    sys.stdout.reconfigure(encoding="utf-8")
    root = Path.cwd()
    if len(sys.argv) > 1:
        bundle = Path(sys.argv[1])
    else:
        name = json.loads((root / "package.json").read_text(encoding="utf-8"))["name"]
        bundle = root / "dist" / f"{name.split('/')[-1]}.js"
    if not bundle.is_file():
        sys.exit(f"No card at {bundle}: build it first (npm run build)")
    pages = sorted((root / "tests" / "browser").glob("*.html"))
    if not pages:
        sys.exit(f"No test pages in {root / 'tests' / 'browser'}")
    browser = find_browser()
    print(f"Testing {bundle}")
    with ThreadPoolExecutor(WORKERS) as pool:
        results = list(pool.map(lambda page: run_page(browser, page, bundle), pages))
    for page, (result, report) in zip(pages, results, strict=True):
        lines = report.splitlines()
        print(f"== {page.name}: {result} ({sum(line.startswith('ok') for line in lines)} checks passed)")
        for line in lines:
            if line.startswith("FAIL") or (result != "pass" and not line.startswith("ok")):
                print(f"   {line}")
    return 1 if any(result != "pass" for result, _ in results) else 0


if __name__ == "__main__":
    sys.exit(main())
