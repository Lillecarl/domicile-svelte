"""The icon of an open Android app shows its window and starts nothing: a late start raises its task over the next app."""

from __future__ import annotations

from typing import TYPE_CHECKING

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

STARTS = "/home/alice/droid.starts"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    await phone.close_all()

    async def starts() -> int:
        return len((await vm.files.read_text(STARTS)).splitlines())

    droid = await phone.open_app("Droid", android=True)
    before = await starts()
    await phone.open_app("Clock")
    again = await phone.open_app("Droid", android=True)
    assert again.window == droid.window, "a second window"
    await anyio.sleep(1)
    assert await starts() == before, "the open app was started again"
    await phone.close_all()
