#!/usr/bin/env agent-python
"""Reload the shell on a desk of several screens, and check each window stays where it was.

Usage: reload-probe.py SHELL_JS [--log FILE]

Starts the same headless desk as screens-probe.py and opens four terminals:
alpha on the main screen, bravo and delta on the tall one, delta on its
workspace below, and charlie on the left one. Once the shell has saved its
session, it loads the shell again and reads, before and after, which screen
draws each window whole. A window that moves to another screen, or that shows
where it did not or hides where it showed, fails.

Prints JSON on stdout: each window, where it was and where it is, and the
session the shell saved. Exits 1 when one moved. Needs `domicile`, `dbus-run-session` and `foot` on PATH.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import shutil
import signal
import sys
import tempfile
import time
from dataclasses import asdict
from pathlib import Path
from typing import Any

_spec = importlib.util.spec_from_file_location(
    "screens_probe", Path(__file__).with_name("screens-probe.py")
)
if _spec is None or _spec.loader is None:
    raise RuntimeError("screens-probe.py is missing")
screens_probe = importlib.util.module_from_spec(_spec)
# Its dataclasses look their module up here.
sys.modules["screens_probe"] = screens_probe
_spec.loader.exec_module(screens_probe)
Desk = screens_probe.Desk

TITLES = ("alpha", "bravo", "charlie", "delta")
# The shell keys native windows app-1, app-2, ... as they open; a reload keeps them.
SHELL_KEYS = {title: f"app-{at + 1}" for at, title in enumerate(TITLES)}
# The shell names each screen by its monitor, numbered as the desk added them.
SCREENS = {d.name: f"virtual-{at + 1}" for at, d in enumerate(screens_probe.DISPLAYS)}
# Longer than the shell waits to write its session.
SAVED_S = 2.5
# How long the reloaded shell has to draw every window and settle.
SETTLED_S = 6.0


def focused(desk: Any) -> str | None:  # Any: Desk comes from a module loaded by path
    rows = json.loads(desk.run("list-windows", "--json"))
    return next((row.get("title") for row in rows if row.get("focused")), None)


def opened(desk: Any, title: str) -> None:
    desk.run("exec", "foot", "-T", title, "sleep", "600")
    deadline = time.monotonic() + screens_probe.WAIT_S
    while focused(desk) != title and time.monotonic() < deadline:
        time.sleep(0.2)


def places(desk: Any) -> dict[str, dict[str, Any]]:
    """Each window's screen, where the shell draws it whole on one, else None, and its drawn rects."""
    elements = desk.elements()
    found: dict[str, dict[str, Any]] = {}
    for title, key in SHELL_KEYS.items():
        rects = [
            e.rect
            for e in elements
            if e.tag == "app" and e.attrs.get("app-id") == key and e.rect is not None
        ]
        screen = next(
            (
                name
                for name, place in screens_probe.PLACES.items()
                for rect in rects
                if rect.inside(place)
            ),
            None,
        )
        found[title] = {"screen": screen, "rects": [asdict(rect) for rect in rects]}
    return found


def session(desk: Any) -> Any:
    """The session the shell saved: which workspaces, on which screens, it reloads."""
    path = Path(desk.env["HOME"]) / ".local/state/domicile-svelte/session.json"
    return json.loads(path.read_text()) if path.exists() else None


def probe(desk: Any, shell: Path) -> dict[str, Any]:
    steps: list[tuple[str, tuple[str, ...]]] = [
        ("alpha", ()),
        ("bravo", ("move-to-screen", SCREENS["tall"])),
        ("charlie", ("move-to-screen", SCREENS["left"])),
        ("delta", ("move-to-screen", SCREENS["tall"])),
    ]
    for title, command in steps:
        opened(desk, title)
        if command:
            desk.run("send-shell", *command)
            time.sleep(0.7)
    desk.run("send-shell", "move-to-workspace", "down")
    time.sleep(SAVED_S)
    before = places(desk)
    saved = session(desk)
    desk.run("load-shell", str(shell))
    # The reloaded page has no event for "every window is back": wait, bounded.
    time.sleep(SETTLED_S)
    after = places(desk)
    windows = [
        {
            "window": title,
            "ok": before[title]["screen"] == after[title]["screen"],
            "before": before[title],
            "after": after[title],
        }
        for title in TITLES
    ]
    return {"windows": windows, "session": saved}


def main() -> int:
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    options = parser.parse_args()
    if shutil.which("domicile") is None:
        sys.exit("needs domicile on PATH")
    shell = options.shell.resolve()
    # Short: a Wayland socket path must fit in 108 bytes.
    root = Path(tempfile.mkdtemp(prefix="drp.", dir="/tmp"))
    try:
        desk = Desk(root, shell)
        try:
            found = probe(desk, shell)
        finally:
            desk.stop(root)
    finally:
        if options.log is not None and (root / "desk.log").exists():
            shutil.copyfile(root / "desk.log", options.log)
        shutil.rmtree(root, ignore_errors=True)
    print(json.dumps(found, indent=2))
    windows = found["windows"]
    # Bravo is behind delta's workspace; any other window not drawn before is a setup that failed.
    set_up = all(
        each["before"]["screen"] is not None
        for each in windows
        if each["window"] != "bravo"
    )
    return 0 if set_up and all(each["ok"] for each in windows) else 1


if __name__ == "__main__":
    sys.exit(main())
