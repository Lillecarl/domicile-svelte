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
- `exit` ends the shell and the app says so, and a key starts a new one;
- Ctrl+C stops a foreground job;
- a fullscreen resize reaches the terminal and the foreground job's
  SIGWINCH;
- arrows send CSI, and SS3 in application cursor mode;
- UTF-8 and wide characters draw, and 100000 lines go through;
- closing the window ends the shell and a job it left in the background.

Reads the app page's text from DevTools DOM snapshots. Prints JSON on
stdout: each check with its verdict. Exits 1 when one fails. Needs
`domicile` and `dbus-run-session` on PATH.
"""

from __future__ import annotations

import argparse
import base64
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
            "call-devtools",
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


def probe(desk: Any, module: Path, shot: Path | None) -> list[Check]:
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

    enter(desk, "clear; sleep 100")
    time.sleep(1)
    desk.run("key", "ctrl+c")
    enter(desk, "printf 'after-%s\\n' int")
    ok, seen = wait_text(desk, window, r"^after-int$")
    checks.append(Check("Ctrl+C stops the foreground job", ok, {"rows": seen[-4:]}))

    checks.append(resized(desk, window))

    # `cat -v` prints what each key sends; DECCKM (`ESC [ ? 1 h`) is what
    # vim and less turn on.
    enter(desk, "clear; cat -v")
    # Before cat reads, the shell's line editor would take Up as history.
    time.sleep(1)
    desk.run("key", "Up")
    desk.run("key", "Return")
    ok_normal, seen = wait_text(desk, window, r"^\^\[\[A$")
    desk.run("key", "ctrl+c")
    enter(desk, "clear; printf '\\033[?1h'; cat -v")
    time.sleep(1)
    desk.run("key", "Up")
    desk.run("key", "Return")
    ok_app, seen = wait_text(desk, window, r"^\^\[OA$")
    desk.run("key", "ctrl+c")
    enter(desk, "printf '\\033[?1l'")
    checks.append(
        Check(
            "arrows send CSI, and SS3 in application cursor mode",
            ok_normal and ok_app,
            {"rows": seen[-6:]},
        )
    )

    enter(
        desk,
        "clear; printf 'wide: \\303\\245\\303\\244 \\346\\227\\245\\346\\234\\254\\n'",
    )
    ok, seen = wait_text(desk, window, "^wide: åä 日本$")
    checks.append(Check("UTF-8 and wide characters draw", ok, {"rows": seen[-3:]}))
    if shot is not None:
        enter(desk, "ls --color=always -la /etc | head -20")
        wait_text(desk, window, r"^drwx")
        taken = desk.run(
            "call-devtools", "--window", window, "Page.captureScreenshot", "{}"
        )
        shot.write_bytes(base64.b64decode(json.loads(taken)["data"]))

    started = time.monotonic()
    enter(desk, "clear; seq 1 100000; printf 'seq-%s\\n' done")
    ok, seen = wait_text(desk, window, r"^seq-done$")
    took = round(time.monotonic() - started, 1)
    checks.append(
        Check("100000 lines of output draw", ok, {"seconds": took, "rows": seen[-3:]})
    )

    checks.append(closed(desk, window))
    return checks


def size_of(desk: Any, window: str) -> tuple[str, int]:
    """What `stty size` says, and how many rows xterm draws."""
    # A fresh tag each time, so a row an earlier call left can't answer.
    tag = f"size-{time.monotonic_ns()}"
    enter(desk, f"clear; echo {tag} $(stty size)")
    _, seen = wait_text(desk, window, rf"^{tag} \d+ \d+$")
    found = next((row for row in seen if row.startswith(f"{tag} ")), f"{tag} 0 0")
    return found.removeprefix(f"{tag} "), len(seen)


def resized(desk: Any, window: str) -> Check:
    """Fullscreen the window: the terminal and a foreground job follow."""
    before, _ = size_of(desk, window)
    # A foreground job in its own process group, as the shell runs one,
    # prints the size on each SIGWINCH.
    enter(
        desk,
        "sh -c 'trap \"echo winch \\$(stty size)\" WINCH; while :; do sleep 0.1; done'",
    )
    time.sleep(1)
    desk.run("send-shell", "fullscreen")
    heard, seen = wait_text(desk, window, r"^winch \d+ \d+$")
    winch = next((row for row in seen if row.startswith("winch ")), "")
    desk.run("key", "ctrl+c")
    after, drawn = size_of(desk, window)
    desk.run("send-shell", "fullscreen")
    follows = after != before and int(after.split()[0]) == drawn
    return Check(
        "a resize reaches the terminal and the foreground job",
        heard and follows and winch.removeprefix("winch ") == after,
        {"before": before, "after": after, "rows_drawn": drawn, "job_heard": winch},
    )


def running(marker: bytes) -> bool:
    """Whether any process on this host has `marker` in its argv."""
    for entry in Path("/proc").iterdir():
        if not entry.name.isdigit():
            continue
        try:
            if marker in (entry / "cmdline").read_bytes():
                return True
        except OSError:
            continue  # it ended while we looked
    return False


def closed(desk: Any, window: str) -> Check:
    """Close the window: the shell and the job it left in the background end."""
    # 98765 seconds: a sleep nothing else on this host runs.
    marker = b"sleep\x0098765"
    enter(desk, "sleep 98765 &")
    deadline = time.monotonic() + WAIT_S
    while not running(marker) and time.monotonic() < deadline:
        time.sleep(POLL_S)
    started = running(marker)
    desk.run("send-shell", "close")
    # Nothing tells the probe when the processes are reaped; poll, bounded.
    deadline = time.monotonic() + WAIT_S
    while running(marker) and time.monotonic() < deadline:
        time.sleep(POLL_S)
    left = json.loads(desk.run("list-windows", "--json"))
    return Check(
        "closing the window ends the shell and its background job",
        started and not running(marker) and not left,
        {
            "job_started": started,
            "job_left": running(marker),
            "windows_left": len(left),
        },
    )


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__.splitlines()[0])
    parser.add_argument("shell", type=Path)
    parser.add_argument("terminal", type=Path)
    parser.add_argument("--log", type=Path, help="copy the desk's log here")
    parser.add_argument("--screenshot", type=Path, help="save a PNG of the app here")
    options = parser.parse_args()
    with tempfile.TemporaryDirectory(prefix="terminal-probe-") as scratch:
        root = Path(scratch)
        desk = screens_probe.Desk(root, options.shell.resolve())
        try:
            checks = probe(desk, options.terminal.resolve(), options.screenshot)
        finally:
            desk.stop(root)
            if options.log is not None:
                options.log.write_text((root / "desk.log").read_text())
    json.dump([asdict(check) for check in checks], sys.stdout, indent=2)
    print()
    return 0 if all(check.ok for check in checks) else 1


if __name__ == "__main__":
    sys.exit(main())
