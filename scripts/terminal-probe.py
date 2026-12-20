#!/usr/bin/env agent-python
"""Open the Terminal app on a desk of its own and check its shell answers.

Usage: terminal-probe.py SHELL_JS TERMINAL_JS [--log FILE]

Starts the headless desk screens-probe.py starts (its own HOME and XDG dirs,
its own PID namespace), opens TERMINAL_JS as an app, and types through the
desk's keyboard into the app's window:

- the shell prints a prompt;
- a typed command runs: `printf` prints its own line;
- its stdin is a terminal, the controlling one, and `stty size` matches
  the xterm's own rows and columns;
- `exit` ends the shell and the app says so, and a key starts a new one.

Reads the app page's text from DevTools DOM snapshots. Prints JSON on
stdout: each check with its verdict. Exits 1 when one fails. Needs
`domicile` and `dbus-run-session` on PATH.
"""

from __future__ import annotations

import argparse
import importlib.util
import json
import re
import sys
import tempfile
import time
from dataclasses import asdict, dataclass
from pathlib import Path
from typing import Any

WAIT_S = 20.0
POLL_S = 0.5

_spec = importlib.util.spec_from_file_location(
    "screens_probe", Path(__file__).with_name("screens-probe.py")
)
if _spec is None or _spec.loader is None:
    raise RuntimeError("screens-probe.py is missing")
screens_probe = importlib.util.module_from_spec(_spec)
# Its dataclasses look their module up in sys.modules while it loads.
sys.modules["screens_probe"] = screens_probe
_spec.loader.exec_module(screens_probe)


@dataclass(frozen=True, slots=True)
class Check:
    name: str
    ok: bool
    detail: dict[str, Any]  # what the screen showed, as it is


def window_of(desk: Any, module: Path) -> str:
    """The list-windows id of the app module's window, the desk's only one.

    Its title is the shell's, which sets it through the terminal, and its
    address names no module: `domicile://app-<hash>/`.
    """
    deadline = time.monotonic() + WAIT_S
    while time.monotonic() < deadline:
        for window in json.loads(desk.run("list-windows", "--json")):
            if str(window.get("url", "")).startswith("domicile://app-"):
                return str(window["id"])
        time.sleep(POLL_S)
    raise RuntimeError(f"no window for {module}")


def rows(desk: Any, window: str) -> list[str]:
    """The xterm's rows, top to bottom, as text."""
    snap = json.loads(
        desk.run(
            "devtools",
            "--window",
            window,
            "DOMSnapshot.captureSnapshot",
            json.dumps({"computedStyles": []}),
        )
    )
    strings: list[str] = snap["strings"]
    nodes = snap["documents"][0]["nodes"]
    parents: list[int] = nodes["parentIndex"]
    names = [strings[i] for i in nodes["nodeName"]]
    classes = {}
    for index, attributes in enumerate(nodes["attributes"]):
        pairs = [strings[i] for i in attributes]
        classes[index] = dict(zip(pairs[0::2], pairs[1::2], strict=True)).get(
            "class", ""
        )
    values = [strings[i] if i >= 0 else "" for i in nodes["nodeValue"]]
    container = next((i for i, c in classes.items() if "xterm-rows" in c.split()), None)
    if container is None:
        return []
    # Every row, an empty one too, which holds no text node.
    texts: dict[int, list[str]] = {
        index: [] for index, parent in enumerate(parents) if parent == container
    }
    for index, name in enumerate(names):
        if name != "#text":
            continue
        node, row = parents[index], None
        while node >= 0:
            if parents[node] == container:
                row = node
                break
            node = parents[node]
        if row is not None:
            texts.setdefault(row, []).append(values[index])
    return ["".join(texts[row]).replace("\xa0", " ").rstrip() for row in sorted(texts)]


def wait_text(desk: Any, window: str, pattern: str) -> tuple[bool, list[str]]:
    """Whether a row matches `pattern` within the wait, and the rows last seen."""
    # The app page has no event for "xterm drew this"; poll, bounded.
    deadline = time.monotonic() + WAIT_S
    seen: list[str] = []
    while time.monotonic() < deadline:
        seen = rows(desk, window)
        if any(re.search(pattern, row) for row in seen):
            return True, seen
        time.sleep(POLL_S)
    return False, seen


def enter(desk: Any, line: str) -> None:
    # The keyboard is in the app's window, which `--window` cannot name: it
    # takes native windows only.
    desk.run("type", line)
    desk.run("key", "Return")


def probe(desk: Any, module: Path) -> list[Check]:
    desk.run("open", "--app", str(module))
    window = window_of(desk, module)
    checks: list[Check] = []

    ok, seen = wait_text(desk, window, r"\S")
    checks.append(Check("the shell prints a prompt", ok, {"rows": seen[-5:]}))

    # The login shell may be fish: every line here reads the same in sh.
    enter(desk, "printf 'pty-%s\\n' 42")
    ok, seen = wait_text(desk, window, r"^pty-42$")
    checks.append(Check("a typed command runs", ok, {"rows": seen[-5:]}))

    enter(desk, "tty; sh -c 'test -t 0 && exec 3</dev/tty && echo controlling'")
    ok, seen = wait_text(desk, window, r"^controlling$")
    pts = any(row.startswith("/dev/pts/") for row in seen)
    checks.append(
        Check("stdin is the controlling terminal", ok and pts, {"rows": seen[-5:]})
    )

    enter(desk, "stty size")
    ok, seen = wait_text(desk, window, r"^\d+ \d+$")
    size = next((row for row in seen if re.match(r"^\d+ \d+$", row)), "0 0")
    shown = len(seen)
    sane = ok and int(size.split()[0]) == shown and int(size.split()[1]) > 20
    checks.append(
        Check(
            "stty size is the xterm's rows and columns",
            sane,
            {"size": size, "rows_drawn": shown},
        )
    )

    enter(desk, "exit")
    ok, seen = wait_text(desk, window, r"exited 0; press a key")
    checks.append(Check("exit says the shell ended", ok, {"rows": seen[-3:]}))

    desk.run("type", "x")
    enter(desk, "printf 'again-%s\\n' 5")
    ok, seen = wait_text(desk, window, r"^again-5$")
    checks.append(Check("a key starts a new shell", ok, {"rows": seen[-5:]}))
    return checks


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("terminal", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="terminal-probe-") as scratch:
        root = Path(scratch)
        desk = screens_probe.Desk(root, options.shell.resolve())
        try:
            checks = probe(desk, options.terminal.resolve())
        finally:
            desk.stop(root)
            if options.log is not None:
                options.log.write_text((root / "desk.log").read_text())
    json.dump([asdict(check) for check in checks], sys.stdout, indent=2)
    print()
    return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
