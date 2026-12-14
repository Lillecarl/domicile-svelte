#!/usr/bin/env agent-python
"""Choose windows in the overview by key on a desk of its own, and check each press acts once.

Usage: overview-probe.py SHELL_JS [--log FILE]

Starts the same headless desk as screens-probe.py, opens three terminals A, B
and C in that order, so they stand A, B, C on the strip, and then for each
case: focuses A, opens the overview, presses the case's keys, and reads which
window has the keyboard and whether the overview is still open, at once and a
second later. A grabbed chord, such as Meta+Return or Meta+Right, reaches the
shell as a shortcut and as a keydown; a case fails when either acts twice or
the keyboard ends anywhere but the window the keys chose. A last case reads
the accessibility tree: the overview's key hint, and the live line naming
the chosen window.

Prints JSON on stdout: each case with what it found. Exits 1 when one fails.
Needs `domicile`, `dbus-run-session` and `foot` on PATH.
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
# Its dataclasses look their module up here.
sys.modules["screens_probe"] = screens_probe
_spec.loader.exec_module(screens_probe)
Desk = screens_probe.Desk

# How long a press has to act: one settle, and the focus echo after it.
ACT_S = 0.6
# How long after that a second action, as a reopened overview, would show.
LATER_S = 1.0


@dataclass(frozen=True, slots=True)
class Case:
    name: str
    keys: tuple[str, ...]
    wants: str


CASES = (
    Case("Return chooses", ("Right", "Return"), "B"),
    Case("Meta+Return chooses", ("Right", "super+Return"), "B"),
    Case("Escape closes on the selection", ("Right", "Escape"), "B"),
    Case("Meta+Right moves one window", ("super+Right", "Return"), "B"),
    Case("Meta+Right then Meta+Return", ("super+Right", "super+Return"), "B"),
    Case("Meta+o closes on the selection", ("Right", "super+o"), "B"),
    Case(
        "Return after Meta+Return reaches the window",
        ("Right", "super+Return", "Return"),
        "B",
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


def overview_open(desk: Any) -> bool:
    return any(e.attrs.get("aria-label") == "Overview" for e in desk.elements())


def ids_by_title(desk: Any) -> dict[str, str]:
    return {
        row["title"]: row["id"]
        for row in json.loads(desk.run("list-windows", "--json"))
    }


def probe(desk: Any) -> list[Found]:
    for title in ("A", "B", "C"):
        desk.run("exec", "foot", "-T", title, "sleep", "600")
        deadline = time.monotonic() + screens_probe.WAIT_S
        while focused(desk) != title and time.monotonic() < deadline:
            time.sleep(0.2)
    ids = ids_by_title(desk)
    found: list[Found] = []
    for case in CASES:
        desk.run("focus-window", ids["A"])
        time.sleep(ACT_S)
        desk.run("send-shell", "overview", "open")
        time.sleep(ACT_S)
        for key in case.keys:
            desk.run("key", key)
            time.sleep(ACT_S)
        first = {"focused": focused(desk), "overview": overview_open(desk)}
        time.sleep(LATER_S)
        later = {"focused": focused(desk), "overview": overview_open(desk)}
        wanted = {"focused": case.wants, "overview": False}
        found.append(
            Found(
                case.name,
                first == wanted and later == wanted,
                {"keys": case.keys, "at once": first, "later": later},
            )
        )
        if later["overview"]:
            desk.run("send-shell", "overview", "close")
            time.sleep(ACT_S)
    found.append(spoken(desk, ids["A"]))
    return found


Node = dict[str, Any]  # Any: a CDP accessibility node, as JSON


def text_of(node: Node, field: str) -> str:
    return str(node.get(field, {}).get("value") or "")


def spoken(desk: Any, first: str) -> Found:  # Any: as above
    """What a screen reader finds in the overview after one press of Right."""
    desk.run("focus-window", first)
    time.sleep(ACT_S)
    desk.run("send-shell", "overview", "open")
    time.sleep(ACT_S)
    desk.run("key", "Right")
    time.sleep(ACT_S)
    nodes = [
        n
        for n in desk.cdp("Accessibility.getFullAXTree")["nodes"]
        if not n.get("ignored")
    ]
    by_id = {n["nodeId"]: n for n in nodes}

    def words(node: Node) -> str:
        if text_of(node, "role") == "StaticText":
            return text_of(node, "name")
        return "".join(words(by_id[c]) for c in node.get("childIds", []) if c in by_id)

    def is_live(node: Node) -> bool:
        return any(
            p["name"] == "live" and p["value"].get("value") == "polite"
            for p in node.get("properties", [])
        )

    dialog = next(
        (
            n
            for n in nodes
            if text_of(n, "role") == "dialog" and text_of(n, "name") == "Overview"
        ),
        None,
    )
    live = [words(n) for n in nodes if is_live(n)]
    desk.run("send-shell", "overview", "close")
    time.sleep(ACT_S)
    seen = {
        "description": None if dialog is None else text_of(dialog, "description"),
        "live": live,
    }
    wanted = {
        "description": "Arrow keys choose a window. Enter or Escape opens it.",
        # The strip keeps an empty workspace below the last; Down reaches it.
        "live": ["B, workspace 1 of 2"],
    }
    return Found("the overview speaks its choice", seen == wanted, seen)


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
    root = Path(tempfile.mkdtemp(prefix="dop.", dir="/tmp"))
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
