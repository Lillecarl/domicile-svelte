#!/usr/bin/env agent-python
"""Drive the phone shell's layers through its shell commands, and check what shows.

Usage: phone-probe.py SHELL_JS [--log FILE]

Starts the same headless desk as screens-probe.py with the phone shell, and
reads `send-shell state` after each step:

- the keypad opens over home, and Back closes it, then does nothing;
- a window that opens while the keypad shows comes to the front and closes
  the keypad with home, so the next Back reaches the app, not a hidden keypad;
- Back closes the extensions sheet before the app behind it;
- Back closes a quick-settings panel before the shade it opened in;
- while the keyboard shows over an app, the Back key says it hides the
  keyboard, and a press hides it;
- the extensions sheet and the shade hold the keys over an app, and give
  them back to it when they close;
- Home closes whatever covers it;
- a drag down on the app drawer pushes it shut, but not from inside its list
  while the list is scrolled away from its top;
- one app shows at a time: a hidden window that asks for the keys gets no
  front place, and closing the shown app shows home.

Prints JSON on stdout: each case, whether it passed, and the states it read.
Exits 1 when one failed. Needs `domicile`, `dbus-run-session` and `foot` on PATH.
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

# How long a step has to show.
SHOWN_S = 1.0


def state(desk: Any) -> dict[str, Any]:  # Any: Desk comes from a module loaded by path
    return json.loads(desk.run("send-shell", "state"))


def send(desk: Any, *words: str) -> dict[str, Any]:
    desk.run("send-shell", *words)
    time.sleep(SHOWN_S)
    return state(desk)


def window_opened(desk: Any, title: str) -> dict[str, Any]:
    before = len(state(desk)["windows"])
    desk.run("exec", "foot", "-T", title, "sleep", "600")
    deadline = time.monotonic() + screens_probe.WAIT_S
    while len(state(desk)["windows"]) <= before and time.monotonic() < deadline:
        time.sleep(0.2)
    time.sleep(SHOWN_S)
    return state(desk)


def focused(desk: Any) -> str | None:  # Any: as above
    """The title of the native window with the keys; None while the shell has them."""
    rows = json.loads(desk.run("list-windows", "--json"))
    return next(
        (
            row.get("title")
            for row in rows
            if row.get("focused") and row.get("kind") == "native"
        ),
        None,
    )


def window_id(desk: Any, title: str) -> str:  # Any: as above
    rows = json.loads(desk.run("list-windows", "--json"))
    return next(row["id"] for row in rows if row.get("title") == title)


def open_quick_panel(desk: Any) -> dict[str, Any]:  # Any: as above
    """Press the first quick-settings tile that opens a panel; the caption it pressed, or none."""
    pressed = desk.cdp(
        "Runtime.evaluate",
        {
            "expression": """(() => {
                const item = document.querySelector('.quick .tile button.item[aria-expanded]');
                item?.click();
                return item?.closest('.tile')?.querySelector('.caption')?.textContent ?? null;
            })()""",
            "returnByValue": True,
        },
    )
    time.sleep(SHOWN_S)
    return {**state(desk), "pressed": pressed["result"].get("value")}


def evaluate(desk: Any, expression: str) -> Any:  # Any: as above
    answer = desk.cdp(
        "Runtime.evaluate", {"expression": expression, "returnByValue": True}
    )
    return answer["result"].get("value")


def drag(
    desk: Any, x: float, y0: float, y1: float, steps: int = 12
) -> None:  # Any: as above
    """A primary-button mouse drag, which the shell's pulls take as a finger's."""

    def mouse(kind: str, y: float, buttons: int) -> None:
        desk.cdp(
            "Input.dispatchMouseEvent",
            {
                "type": kind,
                "x": x,
                "y": y,
                "button": "left",
                "buttons": buttons,
                "clickCount": 1,
            },
        )

    mouse("mousePressed", y0, 1)
    for step in range(1, steps + 1):
        mouse("mouseMoved", y0 + (y1 - y0) * step / steps, 1)
    mouse("mouseReleased", y1, 0)
    time.sleep(SHOWN_S)


LIST_TOP = (
    "document.querySelector('.drawer .list')?.getBoundingClientRect().top ?? null"
)
SCROLL_LIST = """(() => {
    const list = document.querySelector('.drawer .list');
    list.style.maxHeight = '120px';
    list.scrollTop = list.scrollHeight;
    list.dispatchEvent(new Event('scroll'));
    return list.scrollTop;
})()"""

BACK_LABEL = "document.querySelector('.nav button')?.getAttribute('aria-label')"


def shows(read: dict[str, Any], **wanted: Any) -> bool:
    return all(read.get(key) == value for key, value in wanted.items())


def cases(desk: Any) -> list[dict[str, Any]]:
    found: list[dict[str, Any]] = []

    def case(name: str, ok: bool, **detail: Any) -> None:
        found.append({"name": name, "ok": ok, "detail": detail})

    start = state(desk)
    case("home shows at start", shows(start, home=True, t9=False), state=start)

    keypad = send(desk, "keypad", "open")
    closed = send(desk, "back")
    again = send(desk, "back")
    case(
        "Back closes the keypad, then leaves home",
        shows(keypad, t9=True)
        and shows(closed, t9=False, home=True)
        and shows(again, home=True),
        keypad=keypad,
        closed=closed,
        again=again,
    )

    send(desk, "keypad", "open")
    arrived = window_opened(desk, "alpha")
    case(
        "a window that opens over the keypad closes it with home",
        shows(arrived, home=False, t9=False, recents=False),
        state=arrived,
    )

    sheet = send(desk, "extensions", "open")
    keys_on_sheet = focused(desk)
    backed = send(desk, "back")
    keys_after = focused(desk)
    case(
        "Back closes the extensions before the app",
        shows(sheet, extensions=True) and shows(backed, extensions=False, home=False),
        sheet=sheet,
        backed=backed,
    )
    send(desk, "shade", "open")
    panel = open_quick_panel(desk)
    panel_backed = send(desk, "back")
    shade_backed = send(desk, "back")
    case(
        "Back closes a quick-settings panel, then the shade",
        panel["pressed"] is not None
        and shows(panel, shade=1, covers=1, back="popup")
        and shows(panel_backed, shade=1, covers=0, back="shade")
        and shows(shade_backed, shade=0, covers=0),
        panel=panel,
        panel_backed=panel_backed,
        shade_backed=shade_backed,
    )

    shade = send(desk, "shade", "open")
    keys_on_shade = focused(desk)
    send(desk, "shade", "close")
    keys_after_shade = focused(desk)
    keys = {
        "extensions": keys_on_sheet,
        "after extensions": keys_after,
        "shade": keys_on_shade,
        "after shade": keys_after_shade,
    }
    case(
        "a sheet over the app holds the keys and gives them back",
        keys
        == {
            "extensions": None,
            "after extensions": "alpha",
            "shade": None,
            "after shade": "alpha",
        },
        keys=keys,
        shade=shade,
    )

    evaluate(desk, "document.querySelector('.nav .keys')?.click()")
    time.sleep(SHOWN_S)
    typing = {**state(desk), "label": evaluate(desk, BACK_LABEL)}
    send(desk, "back")
    hidden = {**state(desk), "label": evaluate(desk, BACK_LABEL)}
    case(
        "the Back key hides the keyboard over an app, and says so",
        shows(typing, back="keyboard", label="Back: hide the keyboard")
        and shows(hidden, back="app", label="Back", home=False),
        typing=typing,
        hidden=hidden,
    )

    send(desk, "home")
    send(desk, "drawer", "open")
    top = evaluate(desk, LIST_TOP)
    drag(desk, 200, top + 20, top + 340)
    pushed = state(desk)
    send(desk, "drawer", "open")
    scrolled = evaluate(desk, SCROLL_LIST)
    drag(desk, 200, top + 20, top + 340)
    kept = state(desk)
    evaluate(desk, "document.querySelector('.drawer .list').style.maxHeight = ''")
    case(
        "a drag down pushes the drawer shut, unless it starts in a scrolled list",
        top is not None
        and shows(pushed, drawer=0)
        and scrolled > 0
        and shows(kept, drawer=1),
        list_top=top,
        pushed=pushed,
        scrolled=scrolled,
        kept=kept,
    )

    send(desk, "recents")
    send(desk, "drawer", "open")
    homed = send(desk, "home")
    case(
        "Home closes what covers it",
        shows(
            homed,
            home=True,
            recents=False,
            t9=False,
            extensions=False,
            drawer=0,
            shade=0,
        ),
        state=homed,
    )

    opened = window_opened(desk, "bravo")
    alpha = window_id(desk, "alpha")
    # An activation request, as Waydroid's hidden windows send.
    desk.run("focus-window", alpha)
    time.sleep(SHOWN_S)
    asked = state(desk)
    keys_after_ask = focused(desk)
    case(
        "a hidden window that asks for the keys stays hidden",
        shows(opened, home=False)
        and asked["windows"][0] == opened["windows"][0]
        and keys_after_ask == "bravo",
        opened=opened,
        asked=asked,
        keys=keys_after_ask,
    )

    desk.run("close-window", "--window", window_id(desk, "bravo"))
    time.sleep(SHOWN_S)
    left = state(desk)
    case(
        "closing the shown app shows home",
        shows(left, home=True) and len(left["windows"]) == 1,
        state=left,
    )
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
    root = Path(tempfile.mkdtemp(prefix="dpp.", dir="/tmp"))
    try:
        desk = screens_probe.Desk(root, options.shell.resolve())
        try:
            found = cases(desk)
        finally:
            desk.stop(root)
    finally:
        if options.log is not None and (root / "desk.log").exists():
            shutil.copyfile(root / "desk.log", options.log)
        shutil.rmtree(root, ignore_errors=True)
    print(json.dumps(found, indent=2))
    return 0 if all(each["ok"] for each in found) else 1


if __name__ == "__main__":
    sys.exit(main())
