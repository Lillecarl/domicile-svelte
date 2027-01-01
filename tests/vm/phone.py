"""The phone shell under a finger: apps, Home, Recents, the shade, the keyboard and the lock.

Every step is a touch on the guest's touchscreen. What came of it is read from
the shell's state and, for what an app gets, from the app.
"""

from __future__ import annotations

import re
from typing import TYPE_CHECKING

from domicile_phone import Phone

if TYPE_CHECKING:
    from domicile_phone import Box
    from vivarium_runner import Machine, Machines

NOTES = "/home/alice/notes"
TAPS = "/home/alice/taps"


async def written(vm: Machine, path: str) -> str:
    async def text() -> str | None:
        return await vm.files.read_text(path) or None

    return await vm.until(f"text in {path}", text, 20)


async def spot(name: str) -> Box:
    """Taps has no elements; this is a place in its window."""
    return {"here": (600.0, 900.0, 700.0, 1000.0)}[name]


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    await phone.open_shade()
    await phone.close_shade()

    # What other apps read of the phone's look.
    tokens = await phone.desk.tokens()
    assert tokens["scheme"]["slug"] == "catppuccin-mocha", tokens
    assert tokens["colors"]["ui-accent-normal"].startswith("#"), tokens
    gnome = "org.gnome.desktop.interface"
    mono = await phone.desk.setting(gnome, "monospace-font-name")
    assert mono == "Hack Nerd Font Mono 10", repr(mono)

    notes = await phone.open_app("Notes")
    await phone.type_text("håj\n")
    assert (text := await written(vm, NOTES)) == "håj\n", repr(text)

    clock = await phone.open_app("Clock")
    await clock.close()
    await notes.show()

    # On the host's GPU nothing takes a picture of a locked desk, so nothing finds the PIN pad.
    screen = vm.controls.screen
    if screen is not None and screen.capture is None:
        await phone.lock()

    taps = await phone.open_app("Taps", find=spot)
    await taps.tap("here")
    report = await written(vm, TAPS)
    press = re.match(r"\x1b\[<0;(\d+);(\d+)M", report)
    # The middle of the spot, in xterm's count from 1.
    assert press is not None and press.groups() == ("651", "951"), repr(report)
    await vm.screen.screenshot("phone")
