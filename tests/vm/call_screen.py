"""The screen goes dark in a call, and the phone stays unlocked until the call is over."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

import anyio
from domicile_fakes import CallState, Modem
from domicile_phone import Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

CONFIG = "/etc/domicile/vm.json"
FRIEND = "+46701234567"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    await phone.close_all()

    kept = await vm.files.resolve(CONFIG)
    config = json.loads(await vm.files.read_text(CONFIG))
    config["shell_options"] |= {"screenOffAfterSeconds": 8, "lockDelaySeconds": 1}

    call = await modem.rings(FRIEND)
    dialer = await phone.opened("Phone")
    await dialer.tap("Answer")
    await modem.until(call, CallState.ACTIVE)

    await vm.files.remove(CONFIG)
    try:
        await vm.files.write_text(CONFIG, json.dumps(config))
        await phone.desk.shows_status("the screen off", lambda s: s["screens_off"])
        # Longer than the lock delay.
        await anyio.sleep(3)
        assert not (await phone.desk.status())["locked"], "locked in a call"

        # A touch shows the call again, with no PIN before it.
        width, height = vm.screen.size
        await vm.touch.tap(width / 2, height / 4)
        await phone.desk.shows_status("the screen on", lambda s: not s["screens_off"])
        await dialer.shows("Speaker")

        await phone.desk.shows_status(
            "the screen off again", lambda s: s["screens_off"]
        )
        await modem.hangs_up(call)
        await phone.desk.shows_status("locked after the call", lambda s: s["locked"])
    finally:
        await vm.files.link(CONFIG, kept)
    await phone.close_all()
