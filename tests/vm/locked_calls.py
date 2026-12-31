"""Calls on the locked phone, with Phone closed: they are in its Recents once it is unlocked."""

from __future__ import annotations

import json
from typing import TYPE_CHECKING

from domicile_fakes import CallState, Modem
from domicile_phone import ANSWER, DECLINE, HANG_UP, Phone

if TYPE_CHECKING:
    from vivarium_runner import Machines

MISSED, TALKED, DECLINED = "+46700000001", "+46700000002", "+46700000003"
LOG = "/home/alice/.local/share/domicile/calls.json"


async def test(vms: Machines) -> None:
    vm = vms.phone
    phone, modem = Phone(vm), Modem(vm)
    # On the host's GPU nothing takes a picture of a locked desk.
    device = vm.controls.screen
    if device is None or device.capture is not None:
        return
    width, height = vm.screen.size

    await phone.close_all()
    await phone.lock()
    call = await modem.rings(MISSED)
    await vm.screen.wait("Incoming call")
    await modem.hangs_up(call)
    await phone.desk.shows_status("the lock stays", lambda s: s["locked"])

    call = await modem.rings(TALKED)
    await vm.screen.wait("Incoming call")
    await vm.touch.tap(width * ANSWER[0], height * ANSWER[1])
    await modem.until(call, CallState.ACTIVE)
    # Hang up is where Decline was: pressed before the card says this, it declines.
    await vm.screen.wait("On a call")
    await vm.touch.tap(width * HANG_UP[0], height * HANG_UP[1])
    await modem.until(call, CallState.OVER)

    call = await modem.rings(DECLINED)
    await vm.screen.wait("Incoming call")
    await vm.touch.tap(width * DECLINE[0], height * DECLINE[1])
    await modem.until(call, CallState.OVER)

    await phone.home()

    async def logged() -> dict[str, str]:
        if not await vm.files.exists(LOG):
            return {}
        return {
            each["number"]: each["outcome"]
            for each in json.loads(await vm.files.read_text(LOG))
        }

    wanted = {MISSED: "missed", TALKED: "answered", DECLINED: "declined"}

    async def all_three() -> bool | None:
        return wanted.items() <= (await logged()).items() or None

    async def evidence() -> str:
        return f"the log says {await logged()}"

    await vm.until("the calls in the log", all_three, 20, 0.5, evidence)

    async def forgotten() -> bool | None:
        return not await modem.calls() or None

    await vm.until("the modem forgot them", forgotten, 20, 0.5)
    app = await phone.open_app("Phone")
    await app.tap("Recents")
    await app.shows("0000001")
    await phone.close_all()
