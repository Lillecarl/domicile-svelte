"""An app in front that raises another of its own windows shows it; an app behind another raises nothing."""

from __future__ import annotations

import signal
from typing import TYPE_CHECKING, Final

import anyio
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

QUIET_SECONDS: Final = 2
"""A raise shows within a few tenths of a second."""


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone = Phone(vm)
    await phone.close_all()

    pair = await phone.open_app("Pair")
    rows = {row["title"]: row for row in await phone.desk.windows()}
    pid = rows["Pair"]["pid"]
    assert rows["Other half"]["pid"] == pid, rows

    async def in_front() -> str | None:
        return next(
            (row["title"] for row in await phone.desk.windows() if row["focused"]), None
        )

    await vm.proc.signal(pid, signal.SIGUSR1)
    await phone.opened("Other half")
    await vm.proc.signal(pid, signal.SIGUSR1)
    assert (await phone.opened("Pair")).window == pair.window

    clock = await phone.open_app("Clock")
    await vm.proc.signal(pid, signal.SIGUSR1)
    await anyio.sleep(QUIET_SECONDS)
    assert await in_front() == "Clock", "an app behind came to the front by itself"

    await clock.close()
    await pair.show()
    await phone.home()
    await vm.proc.signal(pid, signal.SIGUSR1)
    await anyio.sleep(QUIET_SECONDS)
    assert (await phone.desk.state())["home"], "an app came over Home by itself"
    await phone.close_all()
