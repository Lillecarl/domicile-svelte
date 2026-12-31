"""A locked phone that lights up shows nothing of what was open.

The screen lights up with the last picture it drew, some 40 ms before a page
can draw another. With the pages stopped that picture stays.
"""

from __future__ import annotations

import signal
import time
from typing import TYPE_CHECKING

import anyio
from domicile_phone import SLEEP_GRACE, Phone
from PIL import Image

if TYPE_CHECKING:
    from collections.abc import Awaitable, Callable

    from vivarium_runner import Machines


async def test(vms: Machines) -> None:
    vm = vms.phone
    device = vm.controls.screen
    if device is None or device.capture is not None:
        # On the host's GPU nothing takes a picture of a locked desk.
        return
    phone = Phone(vm)
    width, height = vm.screen.size

    async def lights_up_black(way: str) -> None:
        pages = [
            process["pid"] for process in await vm.proc.find(command="--type=renderer")
        ]
        assert pages, "no page's process"
        await anyio.sleep(SLEEP_GRACE)
        for pid in pages:
            await vm.proc.signal(pid, signal.SIGSTOP)
        try:
            await vm.touch.tap(width / 2, height - 40)
            await phone.desk.shows_status("lit", lambda s: not s["screens_off"])
            until = time.monotonic() + 1.5
            while time.monotonic() < until:
                shot = await vm.screen.screenshot(f"lit-{way}")
                with Image.open(shot) as picture:
                    brightest = picture.convert("L").getextrema()[1]
                assert brightest == 0, f"{shot} is not black, lit after {way}"
        finally:
            for pid in pages:
                await vm.proc.signal(pid, signal.SIGCONT)

    async def by_the_menu() -> None:
        await phone.lock()

    async def by_the_key() -> None:
        await vm.screen.send_key("power")
        await phone.desk.shows_status(
            "dark by the power key, then locked",
            lambda s: s["locked"] and s["screens_off"],
        )

    # Within the lock delay the key brings back what was open, and the black goes.
    await phone.close_all()
    await phone.open_app("Notes")
    await phone.type_text("back\n")
    await vm.screen.send_key("power")
    await phone.desk.shows_status("dark by the key", lambda s: s["screens_off"])
    await anyio.sleep(SLEEP_GRACE)
    await vm.screen.send_key("power")
    await phone.desk.shows_status("lit by the key", lambda s: not s["screens_off"])
    assert not (await phone.desk.status())["locked"], "locked within the delay"
    await vm.screen.wait("back")

    ways: dict[str, Callable[[], Awaitable[None]]] = {
        "menu": by_the_menu,
        "power-key": by_the_key,
    }
    await phone.close_all()
    for way, darken in ways.items():
        await phone.open_app("Phone")
        await darken()
        await lights_up_black(way)
        await phone.home()
    await phone.close_all()
