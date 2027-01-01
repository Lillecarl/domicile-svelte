#!/usr/bin/env agent-python
"""Drive the touchpad with emulated fingers and check what the desk's pointer does.

Usage: touchpad-probe.py [--shell SHELL_JS] [--keep DIR]

Builds nothing: SHELL_JS is shared/touchpad/probe/dist/shell.js, which
`bun x vite build --config shared/touchpad/probe/vite.config.ts` makes. It
draws the touchpad on the left and, on the right, a button and a drag area
that each say what they heard.

Starts a headless domicile of its own with one virtual monitor, then taps
and swipes the pad through the shell page's DevTools
(Input.synthesizeTapGesture and Input.synthesizeScrollGesture, as a
finger): the pad borrows the desk's pointer, so the pointer moves, clicks
and drags on the right half. DevTools makes no two-finger gesture the pad
reads, so its right-click and scroll are left to gestures.test.ts.

Prints JSON on stdout: each check with what it saw. Exits 1 when one fails.
Needs `domicile` and `dbus-run-session` on PATH: the domicile under test.
"""

from __future__ import annotations

import argparse
import json
import os
import subprocess
import sys
import tempfile
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

SHELL = Path(__file__).resolve().parent.parent / "shared/touchpad/probe/dist/shell.js"
WIDTH, HEIGHT = 1280, 720
WAIT_S = 20.0
POLL_S = 0.2
# Longer than the pad's drag gap, so a lone tap has clicked.
TAP_SETTLES_S = 0.6


@dataclass(frozen=True, slots=True)
class Rect:
    left: float
    top: float
    width: float
    height: float

    def centre(self) -> tuple[float, float]:
        return (self.left + self.width / 2, self.top + self.height / 2)


@dataclass(frozen=True, slots=True)
class Element:
    tag: str
    attrs: dict[str, str]
    rect: Rect | None


@dataclass(frozen=True, slots=True)
class Check:
    name: str
    ok: bool
    detail: dict[str, Any]  # what the page said, as it said it


class Desk:
    def __init__(self, root: Path, shell: Path) -> None:
        self.env = {
            key: value
            for key, value in os.environ.items()
            if key
            not in {
                "WAYLAND_DISPLAY",
                "DISPLAY",
                "DOMICILE_SOCK",
                "LD_LIBRARY_PATH",
                "RUST_LOG",
            }
        }
        for name in ("home", "config/domicile", "state", "cache", "data", "run", "tmp"):
            (root / name).mkdir(parents=True, exist_ok=True)
        (root / "run").chmod(0o700)
        self.env |= {
            "HOME": str(root / "home"),
            "OZONE": "headless",
            "XDG_RUNTIME_DIR": str(root / "run"),
            "XDG_CONFIG_HOME": str(root / "config"),
            "XDG_STATE_HOME": str(root / "state"),
            "XDG_CACHE_HOME": str(root / "cache"),
            "XDG_DATA_HOME": str(root / "data"),
            "TMPDIR": str(root / "tmp"),
        }
        self.root = root
        self.log = (root / "desk.log").open("w")
        self.monitor: subprocess.Popen[str] | None = None
        self.process = subprocess.Popen(
            # Its own PID namespace: the kernel ends every process of the desk
            # with the probe, however the probe ends.
            [
                "unshare",
                "--user",
                "--map-current-user",
                "--pid",
                "--fork",
                "--kill-child",
                "--mount",
                "--mount-proc",
                "--",
                "dbus-run-session",
                "--",
                "domicile",
                str(shell),
            ],
            env=self.env,
            stdout=subprocess.PIPE,
            stderr=subprocess.STDOUT,
            text=True,
        )
        try:
            self.env["DOMICILE_SOCK"] = self._socket()
            self._ready()
            self._add_monitor()
        except BaseException:
            self.stop()
            raise

    def _socket(self) -> str:
        output = self.process.stdout
        if output is None:
            raise RuntimeError("no desk output")
        for line in output:
            self.log.write(line)
            for word in line.split():
                if word.startswith("DOMICILE_SOCK="):
                    self.log.flush()
                    # The rest goes to the log, so the pipe never fills.
                    self.drain = subprocess.Popen(
                        ["cat"], stdin=output, stdout=self.log
                    )
                    return word.removeprefix("DOMICILE_SOCK=")
        raise RuntimeError("the desk ended before it served a socket")

    def _ready(self) -> None:
        # Nothing says when the engine and then the shell answer.
        deadline = time.monotonic() + WAIT_S
        while self.run("status", check=False) == "" or not self._answers():
            if time.monotonic() > deadline:
                raise RuntimeError("the desk's engine or shell never answered")
            time.sleep(0.5)

    def _answers(self) -> bool:
        try:
            self.cdp("Page.getLayoutMetrics")
        except RuntimeError:
            return False
        return True

    def _add_monitor(self) -> None:
        # It lives while its stdin is open.
        self.monitor = subprocess.Popen(
            ["domicile", "monitor", "main", f"{WIDTH}x{HEIGHT}", "1"],
            env=self.env,
            stdin=subprocess.PIPE,
            stdout=subprocess.PIPE,
            stderr=self.log,
            text=True,
        )
        line = self.monitor.stdout.readline().strip() if self.monitor.stdout else ""
        if not line.startswith("virtual-"):
            raise RuntimeError(f"the monitor came up as {line!r}")

    def run(self, *args: str, check: bool = True) -> str:
        done = subprocess.run(
            ["domicile", *args],
            env=self.env,
            capture_output=True,
            text=True,
            check=False,
        )
        if check and done.returncode != 0:
            raise RuntimeError(f"domicile {' '.join(args)}: {done.stderr.strip()}")
        return done.stdout

    def cdp(self, method: str, params: dict[str, Any] | None = None) -> Any:
        return json.loads(
            self.run(
                "call-devtools", "--window", "shell", method, json.dumps(params or {})
            )
        )

    def tap(self, x: float, y: float) -> None:
        self.cdp(
            "Input.synthesizeTapGesture",
            {"x": x, "y": y, "gestureSourceType": "touch"},
        )

    def swipe(self, x: float, y: float, dx: float, dy: float) -> None:
        """A finger from x, y moved by dx, dy; the call returns once it lifts."""
        self.cdp(
            "Input.synthesizeScrollGesture",
            # A scroll's distance is the content's way: the finger moves the
            # same way, so a positive xDistance moves it right.
            {
                "x": x,
                "y": y,
                "xDistance": dx,
                "yDistance": dy,
                "gestureSourceType": "touch",
                "preventFling": True,
            },
        )

    def elements(self) -> list[Element]:
        # The desk's DevTools refuses DOM.getDocument and DOM.querySelectorAll.
        snap = self.cdp("DOMSnapshot.captureSnapshot", {"computedStyles": []})
        metrics = self.cdp("Page.getLayoutMetrics")
        ratio = (
            metrics["layoutViewport"]["clientWidth"]
            / metrics["cssLayoutViewport"]["clientWidth"]
        )
        strings: list[str] = snap["strings"]
        nodes = snap["documents"][0]["nodes"]
        layout = snap["documents"][0]["layout"]
        drawn = {
            node: Rect(*(b / ratio for b in bounds))
            for node, bounds in zip(layout["nodeIndex"], layout["bounds"], strict=True)
        }
        found = []
        for index, (name, attributes) in enumerate(
            zip(nodes["nodeName"], nodes["attributes"], strict=True)
        ):
            pairs = [strings[i] for i in attributes]
            found.append(
                Element(
                    tag=strings[name].lower(),
                    attrs=dict(zip(pairs[0::2], pairs[1::2], strict=True)),
                    rect=drawn.get(index),
                )
            )
        return found

    def attr(self, name: str) -> str | None:
        return next((e.attrs[name] for e in self.elements() if name in e.attrs), None)

    def rect(self, name: str, value: str | None = None) -> Rect:
        for e in self.elements():
            if (
                name in e.attrs
                and (value is None or e.attrs[name] == value)
                and e.rect is not None
            ):
                return e.rect
        raise RuntimeError(f"nothing has {name}={value}")

    def until(self, name: str, accept: Any) -> str | None:
        """The attribute once `accept` takes it, or its last value at the deadline."""
        # The page has no event the probe can wait on; poll, bounded.
        deadline = time.monotonic() + WAIT_S
        value = self.attr(name)
        while not accept(value) and time.monotonic() < deadline:
            time.sleep(POLL_S)
            value = self.attr(name)
        return value

    def stop(self) -> None:
        if self.monitor is not None and self.monitor.stdin is not None:
            self.monitor.stdin.close()
            self.monitor.wait(timeout=10)
        self.process.terminate()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.log.close()
        # The session bus starts the document portal, which mounts here and outlives it.
        subprocess.run(
            ["fusermount3", "-u", str(self.root / "run/doc")],
            capture_output=True,
            check=False,
        )


def at(value: str | None) -> tuple[int, int] | None:
    if value is None or value == "off":
        return None
    x, y = value.split(",")
    return int(x), int(y)


def put_pointer(desk: Desk, x: float, y: float) -> tuple[int, int] | None:
    desk.run("pointer", f"{round(x)},{round(y)}")
    return at(desk.until("data-at", lambda v: at(v) == (round(x), round(y))))


def probe(desk: Desk) -> list[Check]:
    checks: list[Check] = []
    lent = desk.until("aria-disabled", lambda v: v == "false")
    checks.append(
        Check("the pad borrows the pointer", lent == "false", {"aria-disabled": lent})
    )
    if lent != "false":
        return checks

    pad = desk.rect("aria-roledescription", "touchpad")
    px, py = pad.centre()
    button = desk.rect("data-clicks")
    drag = desk.rect("data-drag")

    start = put_pointer(desk, button.left + 40, button.top + button.height / 2)
    desk.swipe(px, py, 80, 0)
    moved = at(desk.until("data-at", lambda v: at(v) != start))
    ok = (
        start is not None
        and moved is not None
        and moved[0] - start[0] > 40
        and abs(moved[1] - start[1]) <= 2
    )
    checks.append(
        Check(
            "a finger dragged right moves the pointer right",
            ok,
            {"from": start, "to": moved},
        )
    )

    desk.tap(px, py)
    time.sleep(TAP_SETTLES_S)
    clicks = desk.until("data-clicks", lambda v: v == "1")
    checks.append(
        Check("a tap clicks where the pointer is", clicks == "1", {"clicks": clicks})
    )

    put_pointer(desk, drag.left + 40, drag.top + drag.height / 2)
    desk.tap(px, py)
    desk.swipe(px, py, 80, 0)
    dragged = desk.until("data-drag", lambda v: v == "down,move,up")
    checks.append(
        Check(
            "tap then drag holds the button while it moves",
            dragged == "down,move,up",
            {"drag": dragged},
        )
    )
    return checks


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("--shell", type=Path, default=SHELL)
    parser.add_argument(
        "--keep", type=Path, help="keep the desk's files, its log among them, here"
    )
    args = parser.parse_args()
    if not args.shell.exists():
        print(f"no probe shell at {args.shell}: build it first", file=sys.stderr)
        return 2
    with tempfile.TemporaryDirectory(
        prefix="touchpad-", dir=args.keep, delete=args.keep is None
    ) as directory:
        desk = Desk(Path(directory), args.shell)
        try:
            checks = probe(desk)
        finally:
            desk.stop()
        print(json.dumps([asdict(check) for check in checks], indent=2))
        if args.keep is not None:
            print(f"desk log: {directory}/desk.log", file=sys.stderr)
        return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
