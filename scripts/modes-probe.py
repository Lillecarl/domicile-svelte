#!/usr/bin/env agent-python
"""Open the desktop's modes over one another on a desk of its own, and read what holds the keys.

Usage: modes-probe.py SHELL_JS [--log FILE]

Starts the same headless desk as screens-probe.py and opens terminals A and
B. Each case starts on A with nothing open, presses its keys, and after each
key reads which of the shell's modes is open (the overview, the launcher,
the window finder, the keybinding explorer) and which window has the
keyboard. A case fails when any step differs from what it wants. Each case
ends by closing whatever it left open.

Prints JSON on stdout: each case with what it found. Exits 1 when one fails.
Needs `domicile` and `foot` on PATH.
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
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

_spec = importlib.util.spec_from_file_location(
    "screens_probe", Path(__file__).with_name("screens-probe.py")
)
if _spec is None or _spec.loader is None:
    raise RuntimeError("screens-probe.py is missing")
screens_probe = importlib.util.module_from_spec(_spec)
sys.modules["screens_probe"] = screens_probe
_spec.loader.exec_module(screens_probe)
Desk = screens_probe.Desk

ACT_S = 0.6

# The dialogs' accessible names, as the shell gives them.
LAUNCHER = "Run an app, or open a file or an address"
FINDER = "Windows"
EXPLORER = "Keybindings"
OVERVIEW = "Overview"
MODES = (OVERVIEW, LAUNCHER, FINDER, EXPLORER)


@dataclass(frozen=True, slots=True)
class Step:
    key: str
    open: frozenset[str]
    # The native window with the keyboard; None while the shell has it.
    focused: str | None


def step(key: str, focused: str | None, *open_: str) -> Step:
    return Step(key, frozenset(open_), focused)


@dataclass(frozen=True, slots=True)
class Case:
    name: str
    steps: tuple[Step, ...]


CASES = (
    Case(
        "Meta+d twice opens and closes the launcher",
        (step("super+d", None, LAUNCHER), step("super+d", "A")),
    ),
    Case(
        "Meta+o over the launcher shows the overview alone",
        (
            step("super+d", None, LAUNCHER),
            step("super+o", None, OVERVIEW),
            step("Escape", "A"),
        ),
    ),
    Case(
        "Meta+Tab in the overview, then Escape, is back in the overview",
        (
            step("super+o", None, OVERVIEW),
            step("super+Tab", None, OVERVIEW, FINDER),
            step("Escape", None, OVERVIEW),
            step("Escape", "A"),
        ),
    ),
    Case(
        "Meta+Tab in the overview chooses a window and closes both",
        (
            step("super+o", None, OVERVIEW),
            step("super+Tab", None, OVERVIEW, FINDER),
            step("B", None, OVERVIEW, FINDER),
            step("Return", "B"),
        ),
    ),
    Case(
        "The explorer over the launcher closes back to the window",
        (
            step("super+d", None, LAUNCHER),
            step("super+shift+space", None, EXPLORER),
            step("super+shift+space", "A"),
        ),
    ),
    Case(
        "The explorer hears Meta+o and leaves the overview shut",
        (
            step("super+shift+space", None, EXPLORER),
            step("super+o", None, EXPLORER),
            step("Escape", "A"),
        ),
    ),
    Case(
        "The overview over the explorer",
        (
            step("super+o", None, OVERVIEW),
            step("super+shift+space", None, OVERVIEW, EXPLORER),
            step("Escape", None, OVERVIEW),
            step("Escape", "A"),
        ),
    ),
)


@dataclass(frozen=True, slots=True)
class Found:
    name: str
    ok: bool
    detail: dict[str, Any]


def focused(desk: Any) -> str | None:  # Any: Desk comes from a module loaded by path
    rows = json.loads(desk.run("list-windows", "--json"))
    return next((row.get("title") for row in rows if row.get("focused")), None)


def ids_by_title(desk: Any) -> dict[str, str]:
    return {
        row["title"]: row["id"]
        for row in json.loads(desk.run("list-windows", "--json"))
    }


def modes(desk: Any) -> frozenset[str]:
    labels = {e.attrs.get("aria-label") for e in desk.elements()}
    return frozenset(mode for mode in MODES if mode in labels)


def reset(desk: Any, a: str) -> None:
    for _ in range(4):
        if not modes(desk):
            break
        desk.run("key", "Escape")
        time.sleep(ACT_S)
    desk.run("send-shell", "overview", "close")
    desk.run("focus-window", a)
    time.sleep(ACT_S)


def probe(desk: Any) -> list[Found]:
    for title in ("A", "B"):
        desk.run("exec", "foot", "-T", title, "sleep", "600")
        deadline = time.monotonic() + screens_probe.WAIT_S
        while focused(desk) != title and time.monotonic() < deadline:
            time.sleep(0.2)
    a = ids_by_title(desk)["A"]
    found: list[Found] = []
    for case in CASES:
        reset(desk, a)
        seen: list[dict[str, Any]] = []
        ok = True
        for each in case.steps:
            if len(each.key) == 1:
                desk.run("type", each.key)
            else:
                desk.run("key", each.key)
            time.sleep(ACT_S)
            got = {"open": sorted(modes(desk)), "focused": focused(desk)}
            want = {"open": sorted(each.open), "focused": each.focused}
            seen.append({"key": each.key, "got": got, "want": want})
            ok = ok and got == want
        found.append(Found(case.name, ok, {"steps": seen}))
    return found


def main() -> int:
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    options = parser.parse_args()
    for needed in ("domicile", "foot"):
        if shutil.which(needed) is None:
            sys.exit(f"needs {needed} on PATH")
    # Short: a Wayland socket path must fit in 108 bytes.
    root = Path(tempfile.mkdtemp(prefix="dmp.", dir="/tmp"))
    try:
        desk = Desk(root, options.shell.resolve())
        try:
            results = probe(desk)
        finally:
            desk.stop(root)
    finally:
        if options.log is not None and (root / "desk.log").exists():
            shutil.copyfile(root / "desk.log", options.log)
        shutil.rmtree(root, ignore_errors=True)
    print(json.dumps([asdict(each) for each in results], indent=2))
    return 0 if all(each.ok for each in results) else 1


if __name__ == "__main__":
    sys.exit(main())
