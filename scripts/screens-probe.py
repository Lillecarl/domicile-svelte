#!/usr/bin/env agent-python
"""Open the shell's overlays on a desk of odd screens and check each stays on its screen.

Usage: screens-probe.py SHELL_JS [--log FILE]

Starts a headless domicile of its own, with its own HOME and XDG dirs, and
four virtual monitors a profile places: one left of the origin, one below the
top edge, a tall one past a gap, and one at scale 2. Then, through the desk's
CLI and the shell page's DevTools:

- the shell draws one screen where each monitor is;

- on each screen, a bar item's tooltip and a bar panel lie in that screen;
- a keymap switch shows its label once, on the screen with the pointer;
- the screenshot picker covers the main screen and draws the desk's frame
  from the desk's corner, not the screen's.

Prints JSON on stdout: each check with its rects and verdict. Exits 1 when
one fails. Needs `domicile` and `dbus-run-session` on PATH.
"""

from __future__ import annotations

import argparse
import json
import os
import shutil
import signal
import subprocess
import sys
import tempfile
import time
from dataclasses import asdict, astuple, dataclass
from pathlib import Path
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from collections.abc import Callable


@dataclass(frozen=True, slots=True)
class Display:
    name: str
    x: int
    y: int
    # Logical, as the page lays out.
    width: int
    height: int
    scale: int = 1

    def mode(self) -> str:
        return f"{self.width * self.scale}x{self.height * self.scale}"


# Left of the origin, below the top edge, tall past a gap, and scaled. The
# desk numbers its virtual monitors from 1 in the order they are added.
DISPLAYS = (
    Display("main", 0, 300, 1280, 720),
    Display("left", -700, 500, 600, 400),
    Display("tall", 1400, 0, 800, 1200),
    Display("small", 200, 1100, 512, 384, scale=2),
)
CONFIG = {
    "output": {
        "profiles": [
            {
                "name": "odd screens",
                "displays": [
                    {
                        "display": f"virtual-{number}",
                        "position": [d.x, d.y],
                        "scale": d.scale,
                    }
                    for number, d in enumerate(DISPLAYS, start=1)
                ],
            }
        ]
    },
    "input": {
        "keyboard": {
            "keymaps": [
                {"name": "One", "xkb_layout": "us"},
                {"name": "Two", "xkb_layout": "se"},
            ]
        }
    },
}
# What the keymap item says of the first keymap, `us`.
KEYMAP = "English (US)"
TIP_MS = 600
WAIT_S = 20.0
# A snapshot is the whole page: not too often.
POLL_S = 0.5


@dataclass(frozen=True, slots=True)
class Rect:
    left: float
    top: float
    width: float
    height: float

    def inside(self, outer: Rect) -> bool:
        # Half a pixel for subpixel layout.
        return (
            self.left >= outer.left - 0.5
            and self.top >= outer.top - 0.5
            and self.left + self.width <= outer.left + outer.width + 0.5
            and self.top + self.height <= outer.top + outer.height + 0.5
        )

    def centre(self) -> tuple[float, float]:
        return (self.left + self.width / 2, self.top + self.height / 2)


@dataclass(frozen=True, slots=True)
class Element:
    tag: str
    attrs: dict[str, str]
    rect: Rect | None
    parent: Element | None

    def has(self, name: str, value: str | None = None) -> bool:
        return name in self.attrs and (value is None or self.attrs[name] == value)

    def under(self, match: Callable[[Element], bool]) -> bool:
        parent = self.parent
        while parent is not None:
            if match(parent):
                return True
            parent = parent.parent
        return False


def is_screen(e: Element) -> bool:
    # Elements inside a screen carry its name too.
    return e.has("data-screen") and not e.under(lambda p: p.has("data-screen"))


def is_tipped(e: Element) -> bool:
    return e.attrs.get("aria-description", "") != ""


def is_tooltip(e: Element) -> bool:
    return e.has("role", "tooltip")


def is_opener(e: Element) -> bool:
    return e.has("aria-expanded") and e.under(is_screen)


def is_dialog(e: Element) -> bool:
    return e.has("role", "dialog")


def is_keymap_label(e: Element) -> bool:
    return e.has("role", "status") and "switched" in e.attrs.get("class", "").split()


def is_main_screen(e: Element) -> bool:
    return is_screen(e) and "main" in e.attrs.get("class", "").split()


def is_keymap_item(e: Element) -> bool:
    # The bar item says the active keymap, the first configured one.
    return e.tag == "button" and e.attrs.get("aria-description") == KEYMAP


def is_picker(e: Element) -> bool:
    return e.has("aria-label", "Take a screenshot")


def is_picker_frame(e: Element) -> bool:
    return e.tag == "img" and e.under(is_picker)


@dataclass(frozen=True, slots=True)
class Check:
    name: str
    ok: bool
    detail: dict[str, Any]  # rects and counts, shown as they are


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
        (root / "config/domicile/domicile.json").write_text(json.dumps(CONFIG))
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
        self.log = (root / "desk.log").open("w")
        self.monitors: list[subprocess.Popen[str]] = []
        self.process = subprocess.Popen(
            # A PID namespace of its own: when the probe ends, however it ends,
            # the kernel takes every process of the desk with it. A mount
            # namespace too, so the document portal's mount goes with it.
            [
                "unshare",
                "--user",
                "--map-current-user",
                "--pid",
                "--fork",
                "--kill-child",
                # The compositor reads its threads in /proc: the namespace's own.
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
            self.add_monitors()
            # New screens can reload the shell: on the FP4 its commands are gone for a moment.
            self._ready()
        except BaseException:
            self.stop(root)
            raise

    def _ready(self) -> None:
        # The socket comes before the engine answers, and the engine before the
        # shell serves its commands; nothing says when either does.
        deadline = time.monotonic() + WAIT_S
        while (
            self.run("status", check=False) == ""
            or not self._answers()
            or self.run("list-shell-commands", check=False) == ""
        ):
            if time.monotonic() > deadline:
                raise RuntimeError("the desk's engine or shell never answered")
            time.sleep(0.5)

    def _answers(self) -> bool:
        try:
            self.cdp("Page.getLayoutMetrics")
        except RuntimeError:
            return False
        return True

    def _socket(self) -> str:
        output = self.process.stdout
        if output is None:
            raise RuntimeError("no desk output")
        for line in output:
            self.log.write(line)
            for word in line.split():
                if word.startswith("DOMICILE_SOCK="):
                    # The rest goes to the log, so the pipe never fills.
                    self.log.flush()
                    self.drain = subprocess.Popen(
                        ["cat"], stdin=output, stdout=self.log
                    )
                    return word.removeprefix("DOMICILE_SOCK=")
        raise RuntimeError("the desk ended before it served a socket")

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
            self.run("call-devtools", "--window", "shell", method, json.dumps(params or {}))
        )

    def elements(self) -> list[Element]:
        """Every laid-out element of the shell page, from one DOM snapshot."""
        # The desk's DevTools refuses DOM.getDocument and DOM.querySelectorAll.
        snap = self.cdp("DOMSnapshot.captureSnapshot", {"computedStyles": []})
        ratio = self.device_pixels()
        strings: list[str] = snap["strings"]
        nodes = snap["documents"][0]["nodes"]
        layout = snap["documents"][0]["layout"]
        drawn = {
            node: Rect(*(b / ratio for b in bounds))
            for node, bounds in zip(layout["nodeIndex"], layout["bounds"], strict=True)
        }
        found: dict[int, Element] = {}
        for index, (name, attributes, parent) in enumerate(
            zip(
                nodes["nodeName"],
                nodes["attributes"],
                nodes["parentIndex"],
                strict=True,
            )
        ):
            pairs = [strings[i] for i in attributes]
            found[index] = Element(
                tag=strings[name].lower(),
                attrs=dict(zip(pairs[0::2], pairs[1::2], strict=True)),
                rect=drawn.get(index),
                parent=found.get(parent),
            )
        return [
            e
            for e in found.values()
            if e.rect is not None and e.rect.width > 0 and e.rect.height > 0
        ]

    def device_pixels(self) -> float:
        """Device pixels per CSS pixel: the densest monitor's scale.

        DOMSnapshot and DOM.getBoxModel answer in device pixels; the pointer
        and the page lay out in CSS pixels.
        """
        metrics = self.cdp("Page.getLayoutMetrics")
        return (
            metrics["layoutViewport"]["clientWidth"]
            / metrics["cssLayoutViewport"]["clientWidth"]
        )

    def rects(self, match: Callable[[Element], bool]) -> list[Rect]:
        return [e.rect for e in self.elements() if e.rect is not None and match(e)]

    def wait_for(self, match: Callable[[Element], bool], count: int = 1) -> list[Rect]:
        # The shell page has no event for "this element drew"; poll, bounded.
        deadline = time.monotonic() + WAIT_S
        while time.monotonic() < deadline:
            found = self.rects(match)
            if len(found) >= count:
                return found
            time.sleep(POLL_S)
        return self.rects(match)

    def wait_gone(self, match: Callable[[Element], bool]) -> None:
        deadline = time.monotonic() + WAIT_S
        while time.monotonic() < deadline and self.rects(match):
            time.sleep(POLL_S)

    def wait_still(self, match: Callable[[Element], bool]) -> list[Rect]:
        """The matching rects once three snapshots in a row agree.

        The bar lays out as its items load: an item measured too early has
        moved by the time the pointer gets there.
        """
        deadline = time.monotonic() + WAIT_S
        seen = [self.rects(match)]
        while time.monotonic() < deadline:
            time.sleep(POLL_S)
            seen = [*seen[-2:], self.rects(match)]
            if len(seen) == 3 and seen[0] == seen[1] == seen[2]:
                break
        return seen[-1]

    def add_monitors(self) -> None:
        # Each lives while its stdin is open, which `self.monitors` holds.
        for number, display in enumerate(DISPLAYS, start=1):
            monitor = subprocess.Popen(
                [
                    "domicile",
                    "monitor",
                    display.name,
                    display.mode(),
                    str(display.scale),
                ],
                env=self.env,
                stdin=subprocess.PIPE,
                stdout=subprocess.PIPE,
                stderr=self.log,
                text=True,
            )
            self.monitors.append(monitor)
            output = monitor.stdout.readline().strip() if monitor.stdout else ""
            if output != f"virtual-{number}":
                raise RuntimeError(f"monitor {display.name} came up as {output!r}")

    def stop(self, root: Path) -> None:
        for monitor in self.monitors:
            if monitor.stdin is not None:
                monitor.stdin.close()
            monitor.wait(timeout=10)
        self.process.terminate()
        try:
            self.process.wait(timeout=10)
        except subprocess.TimeoutExpired:
            self.process.kill()
        self.log.close()
        # The session bus starts the document portal, which mounts here and outlives it.
        subprocess.run(
            ["fusermount3", "-u", str(root / "run/doc")],
            capture_output=True,
            check=False,
        )


# The compositor moves the desk's top-left to 0,0: page coordinates.
ORIGIN = (min(d.x for d in DISPLAYS), min(d.y for d in DISPLAYS))
PAGE = (
    max(d.x + d.width for d in DISPLAYS) - ORIGIN[0],
    max(d.y + d.height for d in DISPLAYS) - ORIGIN[1],
)
PLACES = {
    d.name: Rect(d.x - ORIGIN[0], d.y - ORIGIN[1], d.width, d.height) for d in DISPLAYS
}


def probe(desk: Desk) -> list[Check]:
    places, page = PLACES, PAGE
    checks: list[Check] = []

    def point(x: float, y: float) -> str:
        return f"{round(x)},{round(y)}"

    shown = desk.wait_for(is_screen, len(DISPLAYS))
    viewport = desk.cdp("Page.getLayoutMetrics")["cssLayoutViewport"]
    checks.append(
        Check(
            "one screen where each monitor is",
            sorted(map(astuple, shown)) == sorted(map(astuple, places.values())),
            {
                "page": page,
                "viewport": viewport,
                "screens": [asdict(r) for r in shown],
                "places": {name: asdict(r) for name, r in places.items()},
            },
        )
    )

    for name, place in places.items():
        # A bar item with a tip: the right-most on this screen, nearest its edge.
        items = [r for r in desk.wait_still(is_tipped) if r.inside(place)]
        if not items:
            checks.append(
                Check(
                    f"tip on {name}",
                    False,
                    {"why": "no bar item with a tip on this screen"},
                )
            )
        else:
            item = max(items, key=lambda r: r.left + r.width)
            desk.run("pointer", point(*item.centre()))
            time.sleep(TIP_MS / 1000 + 0.4)
            tips = desk.wait_for(is_tooltip)
            ok = len(tips) == 1 and tips[0].inside(place)
            detail: dict[str, Any] = {
                "item": asdict(item),
                "tips": [asdict(t) for t in tips],
                "screen": asdict(place),
            }
            if not ok:
                # What stands under the pointer, for a tip that never shows.
                x, y = item.centre()
                detail["under"] = [
                    {"tag": e.tag, **e.attrs}
                    for e in desk.elements()
                    if e.rect is not None
                    and e.rect.left <= x <= e.rect.left + e.rect.width
                    and e.rect.top <= y <= e.rect.top + e.rect.height
                ]
            checks.append(Check(f"tip on {name}", ok, detail))
            desk.run("pointer", point(*place.centre()))
            desk.wait_gone(is_tooltip)

        # A bar panel from the right-most item that opens one.
        openers = [r for r in desk.rects(is_opener) if r.inside(place)]
        if not openers:
            checks.append(
                Check(
                    f"panel on {name}",
                    False,
                    {"why": "no bar item opens a panel on this screen"},
                )
            )
        else:
            opener = max(openers, key=lambda r: r.left + r.width)
            desk.run("pointer", point(*opener.centre()), "click")
            panels = desk.wait_for(is_dialog)
            checks.append(
                Check(
                    f"panel on {name}",
                    len(panels) == 1 and panels[0].inside(place),
                    {
                        "item": asdict(opener),
                        "panels": [asdict(p) for p in panels],
                        "screen": asdict(place),
                    },
                )
            )
            desk.run("key", "Escape")
            desk.wait_gone(is_dialog)

    # Every bar panel on the main screen: one, inside it, gone on Escape.
    main_place = places["main"]
    for opener in sorted(
        (r for r in desk.rects(is_opener) if r.inside(main_place)),
        key=lambda r: r.left,
    ):
        desk.run("pointer", point(*opener.centre()), "click")
        panels = desk.wait_for(is_dialog)
        named = [
            e.attrs.get("aria-label", "?") for e in desk.elements() if is_dialog(e)
        ]
        desk.run("key", "Escape")
        desk.wait_gone(is_dialog)
        left = desk.rects(is_dialog)
        checks.append(
            Check(
                f"panel {', '.join(named) or f'at x={round(opener.left)}'} on main",
                len(panels) == 1 and panels[0].inside(main_place) and not left,
                {
                    "item": asdict(opener),
                    "panels": [asdict(p) for p in panels],
                    "after escape": [asdict(p) for p in left],
                },
            )
        )

    # A keymap switch, clicked on the tall screen: one label, there.
    tall = places["tall"]
    labels: list[Rect] = []
    item = next(
        (rect for rect in desk.rects(is_keymap_item) if rect.inside(tall)), None
    )
    if item is not None:
        desk.run("pointer", point(*item.centre()), "click")
        desk.wait_for(is_keymap_label)
        time.sleep(0.3)  # time for another screen's label to draw, if one would
        labels = desk.rects(is_keymap_label)
    checks.append(
        Check(
            "keymap label on the pointer's screen",
            len(labels) == 1 and labels[0].inside(tall),
            {
                "item": None if item is None else asdict(item),
                "labels": [asdict(r) for r in labels],
                "screen": asdict(tall),
            },
        )
    )

    # The screenshot picker: over the main screen, the frame from the desk's corner.
    picker = subprocess.Popen(
        ["domicile", "screenshot"],
        env=desk.env,
        stdout=subprocess.DEVNULL,
        stderr=subprocess.DEVNULL,
    )
    main = desk.rects(is_main_screen)
    covers = desk.wait_for(is_picker)
    frames = desk.rects(is_picker_frame)
    checks.append(
        Check(
            "picker covers the main screen",
            len(covers) == 1 and len(main) == 1 and covers[0] == main[0],
            {
                "covers": [asdict(c) for c in covers],
                "main": [asdict(m) for m in main],
            },
        )
    )
    checks.append(
        Check(
            "picker frame starts at the desk's corner",
            len(frames) == 1 and abs(frames[0].left) < 1 and abs(frames[0].top) < 1,
            {"frames": [asdict(f) for f in frames], "page": page},
        )
    )
    desk.run("key", "Escape")
    try:
        picker.wait(timeout=10)
    except subprocess.TimeoutExpired:
        picker.kill()
    return checks


def main() -> int:
    # A stop from outside runs the cleanup too.
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    parser.add_argument(
        "--hold",
        type=float,
        help="probe nothing: print the socket and keep the desk this many seconds",
    )
    options = parser.parse_args()
    if shutil.which("domicile") is None:
        sys.exit("needs domicile on PATH")
    # Short: a Wayland socket path must fit in 108 bytes.
    root = Path(tempfile.mkdtemp(prefix="dsp.", dir="/tmp"))
    try:
        desk = Desk(root, options.shell.resolve())
        try:
            if options.hold is not None:
                print(desk.env["DOMICILE_SOCK"], flush=True)
                time.sleep(options.hold)
                return 0
            checks = probe(desk)
        finally:
            desk.stop(root)
    finally:
        if options.log is not None and (root / "desk.log").exists():
            shutil.copyfile(root / "desk.log", options.log)
        shutil.rmtree(root, ignore_errors=True)
    print(json.dumps([asdict(check) for check in checks], indent=2))
    return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
