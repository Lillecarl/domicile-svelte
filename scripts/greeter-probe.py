#!/usr/bin/env agent-python
"""Type into the phone greeter's passphrase field with the PIN pad.

Usage: greeter-probe.py GREETER_JS [--log FILE]

Starts a headless desk serving the greeter with `pinPad` and `pinLength` 4.
Checks that the passphrase field has the focus and the pad shows, that typed
keys and pad keys reach the field, that Erase and Ctrl+U take text away, and
that the fourth digit submits. No greetd answers on the desk, so that login
fails, and the failure must empty the field and say why.

The headless desk has no touchscreen, so its on-screen keyboard never shows:
that the keyboard gives way to the pad is for a phone to check.

Prints JSON on stdout: each check and what it saw. Exits 1 when one fails.
Needs `domicile`, `dbus-run-session`, `socat` and `foot` on PATH.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import os
import shutil
import signal
import sys
import tempfile
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable

_spec = importlib.util.spec_from_file_location(
    "screens_probe", Path(__file__).with_name("screens-probe.py")
)
if _spec is None or _spec.loader is None:
    raise RuntimeError("screens-probe.py is missing")
screens_probe = importlib.util.module_from_spec(_spec)
sys.modules["screens_probe"] = screens_probe
_spec.loader.exec_module(screens_probe)
Desk = screens_probe.Desk

POLL_S = 0.2
# Once greetd starts a session, the greeter ends the login session it runs
# in. Without these the desk reaches neither greetd nor this session.
UNSAFE_ENV = ("GREETD_SOCK", "XDG_SESSION_ID")
OPTIONS = {"pinPad": True, "pinLength": 4}


@dataclass(frozen=True, slots=True)
class Seen:
    focused: bool
    # The field shows its value masked, one bullet a character.
    length: int
    pad: bool
    message: str


@dataclass(frozen=True, slots=True)
class Check:
    name: str
    ok: bool
    saw: Seen | list[str]


Node = dict[str, Any]  # Any: a CDP accessibility node, as JSON


def text_of(node: Node, field: str) -> str:
    return str(node.get(field, {}).get("value") or "")


def flags_of(node: Node) -> dict[str, object]:
    return {p["name"]: p["value"].get("value") for p in node.get("properties", [])}


def tree(desk: Any) -> list[Node]:  # Any: Desk comes from a module loaded by path
    nodes = desk.cdp("Accessibility.getFullAXTree")["nodes"]
    return [n for n in nodes if not n.get("ignored")]


def seen(desk: Any) -> Seen:  # Any: as above
    nodes = tree(desk)
    by_id = {n["nodeId"]: n for n in nodes}
    field = next(
        (
            n
            for n in nodes
            if text_of(n, "role") == "textbox" and text_of(n, "name") == "Passphrase"
        ),
        None,
    )
    live = next((n for n in nodes if flags_of(n).get("live") == "polite"), None)

    def words(node: Node) -> str:
        if text_of(node, "role") == "StaticText":
            return text_of(node, "name")
        return "".join(words(by_id[c]) for c in node.get("childIds", []) if c in by_id)

    return Seen(
        focused=field is not None and flags_of(field).get("focused") is True,
        length=-1 if field is None else len(text_of(field, "value")),
        pad=any(
            text_of(n, "role") == "group" and text_of(n, "name") == "PIN" for n in nodes
        ),
        message="" if live is None else words(live).strip(),
    )


def wait(
    desk: Any, until: Callable[[Seen], bool], limit: float
) -> Seen:  # Any: as above
    # The page has no event for these; poll, bounded.
    deadline = time.monotonic() + limit
    now = seen(desk)
    while not until(now) and time.monotonic() < deadline:
        time.sleep(POLL_S)
        now = seen(desk)
    return now


def press(desk: Any, label: str) -> None:  # Any: as above
    button = next(
        n
        for n in tree(desk)
        if text_of(n, "role") == "button" and text_of(n, "name") == label
    )
    quad = desk.cdp("DOM.getBoxModel", {"backendNodeId": button["backendDOMNodeId"]})[
        "model"
    ]["content"]
    # Both in CSS pixels: unlike DOMSnapshot, DOM.getBoxModel does not scale
    # by the densest monitor (measured on a desk with a scale-2 monitor).
    x = sum(quad[0::2]) / 4
    y = sum(quad[1::2]) / 4
    for kind in ("mousePressed", "mouseReleased"):
        desk.cdp(
            "Input.dispatchMouseEvent",
            {"type": kind, "x": x, "y": y, "button": "left", "clickCount": 1},
        )


def probe(desk: Any) -> list[Check]:  # Any: as above
    checks: list[Check] = []
    now = wait(desk, lambda s: s.focused and s.pad, screens_probe.WAIT_S)
    checks.append(
        Check("the field has the focus and the pad shows", now.focused and now.pad, now)
    )
    desk.run("type", "ab")
    now = wait(desk, lambda s: s.length == 2, 3.0)
    checks.append(Check("typed keys reach the field", now.length == 2, now))
    press(desk, "Erase")
    now = wait(desk, lambda s: s.length == 1, 3.0)
    checks.append(Check("Erase erases", now.length == 1, now))
    desk.run("key", "ctrl+u")
    now = wait(desk, lambda s: s.length == 0, 3.0)
    checks.append(Check("Ctrl+U clears", now.length == 0, now))
    for digit in "123":
        press(desk, digit)
    now = wait(desk, lambda s: s.length == 3, 3.0)
    checks.append(Check("pad digits type", now.length == 3 and now.focused, now))
    press(desk, "4")
    now = wait(desk, lambda s: s.message.startswith("Error") and s.length == 0, 10.0)
    checks.append(
        Check(
            "the fourth digit submits, and the failure empties the field",
            now.message != "" and now.length == 0,
            now,
        )
    )
    return checks


def main() -> int:
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("greeter", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    options = parser.parse_args()
    if shutil.which("domicile") is None:
        sys.exit("needs domicile on PATH")
    for name in UNSAFE_ENV:
        os.environ.pop(name, None)
    screens_probe.CONFIG["shell_options"] = OPTIONS
    # Short: a Wayland socket path must fit in 108 bytes.
    root = Path(tempfile.mkdtemp(prefix="dgp.", dir="/tmp"))
    try:
        desk = Desk(root, options.greeter.resolve())
        try:
            checks = probe(desk)
        finally:
            desk.stop(root)
        # A runaway effect throws and the checks above still pass:
        # effect_update_depth_exceeded left the keyboard over the PIN pad.
        thrown = [
            line.strip()
            for line in (root / "desk.log").read_text(errors="replace").splitlines()
            if "Uncaught" in line
        ]
        checks.append(Check("the page throws nothing", not thrown, thrown[:5]))
    finally:
        if options.log is not None and (root / "desk.log").exists():
            shutil.copyfile(root / "desk.log", options.log)
        shutil.rmtree(root, ignore_errors=True)
    print(json.dumps([asdict(check) for check in checks], indent=2))
    return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
