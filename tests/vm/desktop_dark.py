"""A desk that locks while its screens are off lights up with the lock screen, not with what was open.

The screens light up with the last picture they had, before a page can draw
another. With the pages stopped that picture stays.
"""

from __future__ import annotations

import signal
import time
from pathlib import Path
from typing import TYPE_CHECKING

import anyio
from domicile_desk import Desk
from PIL import Image, ImageChops, ImageStat

if TYPE_CHECKING:
    from vivarium_runner import Machines

PASSWORD = "opensesame"

DIFFERENT = 5
"""Mean difference of two pictures, of 255, from which they are not the same one. The clock alone stays far below."""


def difference(one: Path, other: Path) -> float:
    with Image.open(one) as a, Image.open(other) as b:
        return ImageStat.Stat(
            ImageChops.difference(a.convert("L"), b.convert("L"))
        ).mean[0]


async def test(vms: Machines) -> None:
    pc = vms.pc
    desk = Desk(pc)
    await desk.ready()
    was_open = await pc.screen.screenshot("open")

    await desk.run("sleep-displays")
    # Longer than the second that a page stays awake after a lock.
    await anyio.sleep(2)
    await desk.run("lock")
    await desk.shows_status(
        "locked in the dark", lambda s: s["locked"] and s["screens_off"]
    )
    await anyio.sleep(2)
    pages = [
        process["pid"] for process in await pc.proc.find(command="--type=renderer")
    ]
    assert pages, "no page's process"
    for pid in pages:
        await pc.proc.signal(pid, signal.SIGSTOP)
    try:
        await pc.screen.send_key("shift")
        await desk.shows_status("lit", lambda s: not s["screens_off"])
        until = time.monotonic() + 1.5
        while time.monotonic() < until:
            lit = await pc.screen.screenshot("lit")
            assert difference(was_open, lit) > DIFFERENT, f"{lit} is the unlocked desk"
    finally:
        for pid in pages:
            await pc.proc.signal(pid, signal.SIGCONT)

    # The lock screen has the keyboard, after its night too.
    await pc.screen.send_chars(f"{PASSWORD}\n")
    await desk.shows_status("unlocked", lambda s: not s["locked"])
