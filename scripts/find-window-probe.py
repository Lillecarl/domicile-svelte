#!/usr/bin/env agent-python
"""Find windows with Meta+Tab on a desk of its own, and check each lands in view.

Usage: find-window-probe.py SHELL_JS [--log FILE]

Starts the same headless desk as screens-probe.py and opens six terminals:
alpha and bravo in one stack, charlie, delta, echo parked, and foxtrot on
workspace 2. For each case it focuses delta, presses Meta+Tab, types the
target's title and presses Return, then reads which window has the keyboard
and whether the target's window lies whole on a screen, at once and a second
later. Each case runs under the shell's frame trace, and trace.py's checks
read how things moved. A case fails when the keyboard ends anywhere else,
moves on later, the window is hidden or cut by a screen's edge, or a check
finds a jump, a flap or a spill on the way.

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

_trace_spec = importlib.util.spec_from_file_location(
    "trace_tool", Path(__file__).with_name("trace.py")
)
if _trace_spec is None or _trace_spec.loader is None:
    raise RuntimeError("trace.py is missing")
trace_tool = importlib.util.module_from_spec(_trace_spec)
sys.modules["trace_tool"] = trace_tool
_trace_spec.loader.exec_module(trace_tool)
# A headless desk draws late now and then; the rest is how things moved.
IGNORED_CHECKS = frozenset({"late frames"})

# How long a step has to act: one settle, and the focus echo after it.
ACT_S = 0.7
# How long after that a second change, as focus moving back, would show.
LATER_S = 1.0
TITLES = ("alpha", "bravo", "charlie", "delta", "echo", "foxtrot")
# The shell keys native windows app-1, app-2, ... as they open, and the
# desk's ids are opaque: each title's place in TITLES names its key.
SHELL_KEYS = {title: f"app-{at + 1}" for at, title in enumerate(TITLES)}


@dataclass(frozen=True, slots=True)
class Case:
    name: str
    target: str


CASES = (
    Case("a hidden tab of a stack", "alpha"),
    Case("the other tab, hidden again", "bravo"),
    Case("a column of its own", "charlie"),
    Case("a window on another workspace", "foxtrot"),
    Case("a parked window", "echo"),
    Case("the window that had the keyboard", "delta"),
)


@dataclass(frozen=True, slots=True)
class Found:
    name: str
    ok: bool
    detail: dict[str, Any]


def windows(
    desk: Any,
) -> list[dict[str, Any]]:  # Any: Desk comes from a module loaded by path
    return json.loads(desk.run("list-windows", "--json"))


def focused(desk: Any) -> str | None:
    return next((row.get("title") for row in windows(desk) if row.get("focused")), None)


def ids_by_title(desk: Any) -> dict[str, str]:
    return {row["title"]: row["id"] for row in windows(desk)}


def in_view(desk: Any, key: str) -> bool:
    """Whether the window's place in the shell lies whole on one screen."""
    elements = desk.elements()
    screens = [
        e.rect for e in elements if screens_probe.is_screen(e) and e.rect is not None
    ]
    places = [
        e.rect
        for e in elements
        if e.tag == "app" and e.attrs.get("app-id") == key and e.rect is not None
    ]
    return any(
        place.width > 0
        and place.height > 0
        and any(place.inside(screen) for screen in screens)
        for place in places
    )


def look(desk: Any, target: str, key: str) -> dict[str, Any]:
    return {"focused": focused(desk), "in view": in_view(desk, key), "wanted": target}


def opened(desk: Any, title: str) -> None:
    desk.run("exec", "foot", "-T", title, "sleep", "600")
    deadline = time.monotonic() + screens_probe.WAIT_S
    while focused(desk) != title and time.monotonic() < deadline:
        time.sleep(0.2)


def traced(
    desk: Any, out: Path, label: str, steps: list[tuple[str, ...]]
) -> dict[str, Any]:
    """Run `steps` under the frame trace; what trace.py's checks find."""
    out.mkdir(parents=True, exist_ok=True)
    desk.run("send-shell", "trace", "start", "30", label)
    try:
        for step in steps:
            desk.run(*step)
            time.sleep(ACT_S)
        time.sleep(LATER_S)
    finally:
        desk.run("send-shell", "trace", "stop", str(out / trace_tool.JSONL))
    trace_tool.load(out)
    return {
        name: hits
        for name, hits in trace_tool.checks(out).items()
        if name not in IGNORED_CHECKS
    }


def probe(desk: Any, traces: Path) -> list[Found]:
    for title in TITLES:
        opened(desk, title)
    ids = ids_by_title(desk)
    # bravo joins alpha's stack; echo parks; foxtrot goes to workspace 2.
    desk.run("focus-window", ids["bravo"])
    time.sleep(ACT_S)
    desk.run("send-shell", "stack-or-unstack", "left")
    time.sleep(ACT_S)
    desk.run("focus-window", ids["echo"])
    time.sleep(ACT_S)
    desk.run("send-shell", "park")
    time.sleep(ACT_S)
    desk.run("focus-window", ids["foxtrot"])
    time.sleep(ACT_S)
    desk.run("send-shell", "move-to-workspace", "2")
    time.sleep(ACT_S)
    found: list[Found] = []
    for case in CASES:
        desk.run("focus-window", ids["delta"])
        time.sleep(ACT_S)
        moved = traced(
            desk,
            traces / case.target,
            case.name,
            [("key", "super+Tab"), ("type", case.target), ("key", "Return")],
        )
        first = look(desk, case.target, SHELL_KEYS[case.target])
        time.sleep(LATER_S)
        later = look(desk, case.target, SHELL_KEYS[case.target])
        wanted = {"focused": case.target, "in view": True, "wanted": case.target}
        found.append(
            Found(
                case.name,
                first == wanted and later == wanted and not moved,
                {
                    "at once": first,
                    "later": later,
                    "motion": moved,
                    "trace": str(traces / case.target),
                },
            )
        )
    return found


def main() -> int:
    signal.signal(signal.SIGTERM, lambda *_: sys.exit(143))
    parser = argparse.ArgumentParser(description=(__doc__ or "").splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    parser.add_argument(
        "--traces",
        type=Path,
        help="keep each case's frame trace here, for trace.py sql and sheet",
    )
    options = parser.parse_args()
    for needed in ("domicile", "foot"):
        if shutil.which(needed) is None:
            sys.exit(f"needs {needed} on PATH")
    # Short: a Wayland socket path must fit in 108 bytes.
    root = Path(tempfile.mkdtemp(prefix="dfw.", dir="/tmp"))
    try:
        desk = Desk(root, options.shell.resolve())
        try:
            results = probe(desk, (options.traces or root / "traces").resolve())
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
